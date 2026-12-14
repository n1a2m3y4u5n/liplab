"""작업 SEC(2026-12-14): slow bodies (408), the in-flight cap (503), IP nets on expensive routes, and attack strings
(SQL injection, script) that must come back as plain data or a clean 4xx — never a 500 or a changed database."""
from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

import pytest

from conftest import Harness, User, make_settings
from liplab_api.main import create_app


def _scope(method: str, path: str, body_len: int | None = None) -> dict[str, Any]:
    headers = [(b"host", b"testserver"), (b"content-type", b"application/json")]
    if body_len is not None:
        headers.append((b"content-length", str(body_len).encode()))
    return {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "scheme": "https",
        "path": path, "raw_path": path.encode(), "query_string": b"", "root_path": "", "headers": headers,
        "client": ("203.0.113.7", 50000), "server": ("testserver", 443),
    }


async def _call(app: Any, scope: dict[str, Any], receive: Any) -> tuple[int, dict[str, Any]]:
    out: dict[str, Any] = {"status": 0, "body": b""}

    async def send(message: dict[str, Any]) -> None:
        if message["type"] == "http.response.start":
            out["status"] = message["status"]
            out["headers"] = {k.decode(): v.decode() for k, v in message["headers"]}
        elif message["type"] == "http.response.body":
            out["body"] += message.get("body", b"")

    await app(scope, receive, send)
    body = json.loads(out["body"]) if out["body"] else {}
    return out["status"], {**body, "_headers": out.get("headers", {})}


def test_a_body_that_stalls_gets_408(tmp_path: Path) -> None:
    app = create_app(make_settings(tmp_path / "x.db", body_idle_s=0.2, body_total_s=5))
    payload = json.dumps({"email": "a@example.com", "password": "x" * 12, "client": "web"}).encode()

    async def slowloris() -> dict[str, Any]:  # first byte, then nothing
        if not hasattr(slowloris, "sent"):
            slowloris.sent = True  # type: ignore[attr-defined]
            return {"type": "http.request", "body": payload[:1], "more_body": True}
        await asyncio.sleep(10)
        return {"type": "http.request", "body": payload[1:], "more_body": False}

    status, body = asyncio.run(_call(app, _scope("POST", "/api/v1/auth/login", len(payload)), slowloris))
    assert status == 408 and body["code"] == "REQUEST_TIMEOUT"


def test_a_body_dribbled_in_under_the_idle_limit_still_hits_the_total_limit(tmp_path: Path) -> None:
    app = create_app(make_settings(tmp_path / "x.db", body_idle_s=0.3, body_total_s=0.6))
    payload = b'{"email": "a@example.com", "password": "xxxxxxxxxxxx", "client": "web"}'
    chunks = [payload[i:i + 1] for i in range(len(payload))]

    async def dribble() -> dict[str, Any]:
        await asyncio.sleep(0.1)
        c = chunks.pop(0)
        return {"type": "http.request", "body": c, "more_body": bool(chunks)}

    status, body = asyncio.run(_call(app, _scope("POST", "/api/v1/auth/login", len(payload)), dribble))
    assert status == 408 and body["code"] == "REQUEST_TIMEOUT"


def test_past_the_in_flight_cap_the_answer_is_503_at_once(tmp_path: Path) -> None:
    app = create_app(make_settings(tmp_path / "x.db", max_inflight=1, body_idle_s=5, body_total_s=5))

    async def run() -> tuple[int, dict[str, Any], int]:
        hold = asyncio.Event()

        async def stuck() -> dict[str, Any]:  # keeps one request in flight
            await hold.wait()
            return {"type": "http.request", "body": b"{}", "more_body": False}

        first = asyncio.create_task(_call(app, _scope("POST", "/api/v1/auth/login", 2), stuck))
        await asyncio.sleep(0.05)

        async def empty() -> dict[str, Any]:
            return {"type": "http.request", "body": b"", "more_body": False}

        status, body = await _call(app, _scope("GET", "/api/v1/app/version"), empty)
        health, _ = await _call(app, _scope("GET", "/api/v1/health"), empty)
        hold.set()
        await first
        return status, body, health

    status, body, health = asyncio.run(run())
    assert status == 503 and body["code"] == "SERVER_BUSY" and int(body["_headers"]["retry-after"]) >= 1
    assert health != 503  # the watchdog's health check is never turned away


def test_speaking_has_an_ip_net_across_accounts(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"speaking.score.ip": (2, 0.0001)}, ip_shares={})  # the fixed net (growth: test_institution_limits)
    for i in range(3):
        u = User(h)
        assert u.signup().status_code == 201
        r = u.post(f"/learners/{u.learner_id()}/speaking/check", content=b"RIFF", headers={"Content-Type": "audio/wav"})
        if i < 2:
            assert r.status_code != 429, r.text  # bad audio or no consent, but not the limit
        else:
            assert r.status_code == 429 and r.json()["code"] == "RATE_LIMITED"


def test_gen_counts_by_ip_too(harness_factory: Harness, monkeypatch: pytest.MonkeyPatch) -> None:
    from liplab_api.modules.gen import router as gen_router
    from liplab_api.modules.gen.schemas import SituationOut

    h = harness_factory
    h.start(rules={"gen.ip": (2, 0.0001)}, ip_shares={})
    monkeypatch.setattr(gen_router, "get_client", lambda app, settings: object())

    async def fake_generate(client: Any, settings: Any, norm: Any) -> Any:  # never calls the real model (cost)
        raise RuntimeError("stop after the limits")

    monkeypatch.setattr(gen_router, "generate", fake_generate)
    seen = []
    for i in range(3):
        u = User(h)
        assert u.signup().status_code == 201
        body = {"situation": f"카페에서 커피를 주문하는 상황 {i}"}
        try:
            r = u.post("/gen/situation", body)
            seen.append(r.status_code)
        except RuntimeError:
            seen.append("generated")
    assert SituationOut  # schema import stays valid
    assert seen[-1] == 429 and 429 not in seen[:2], seen


ATTACKS = [
    "' OR '1'='1' --",
    "'; DROP TABLE users; --",
    "\" OR 1=1 --",
    "1; SELECT pg_sleep(5)",
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "../../../../etc/passwd",
    "%00\x00null",
    "${jndi:ldap://x/a}",
]


@pytest.mark.parametrize("attack", ATTACKS)
def test_attack_strings_are_data_not_code(h: Harness, user: User, attack: str) -> None:
    before = h.sql("SELECT count(*) FROM users")[0][0]
    # login with the string as email and as password: 4xx, never 500
    for body in ({"email": attack, "password": attack, "client": "web"}, {"email": user.email, "password": attack, "client": "web"}):
        r = User(h).request("POST", "/auth/login", json=body)
        assert r.status_code in (400, 401, 422, 429), (attack, r.status_code, r.text)
    # a learner's display name stores the exact text and gives it back unchanged (escaping is the screen's job)
    lid = user.learner_id()
    r = user.patch(f"/learners/{lid}", {"displayName": attack[:40]})
    if r.status_code == 200:
        assert user.get(f"/learners/{lid}").json()["displayName"] == attack[:40]
    else:
        assert r.status_code == 422, r.text  # refused by validation (e.g. NUL), not a crash
    # ids in the path: 404/422, never 500
    for path in (f"/learners/{attack}", f"/learners/{lid}/sessions/{attack}"):
        r = user.get(path.replace("\x00", ""))
        assert r.status_code in (404, 422), (path, r.status_code)
    assert h.sql("SELECT count(*) FROM users")[0][0] == before  # nothing dropped, nothing added
    for row in h.sql("SELECT name FROM sqlite_master WHERE type='table' AND name='users'") if not _is_pg() else [("users",)]:
        assert row[0] == "users"


def _is_pg() -> bool:
    from conftest import IS_PG

    return IS_PG
