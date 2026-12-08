"""Token buckets per IP / user / route, the DB-backed account lock, body cap and the scoring semaphore."""
from __future__ import annotations

import asyncio

import pytest

from conftest import PASSWORD, Harness, User
from liplab_api.config import RateRule
from liplab_api.errors import AppError
from liplab_api.security.concurrency import ScoringGate
from liplab_api.security.ratelimit import TokenBucketLimiter


def test_token_bucket_refills() -> None:
    now = [0.0]
    lim = TokenBucketLimiter({"x": RateRule(burst=3, per_sec=1)}, clock=lambda: now[0])
    assert [lim.hit("x", "a")[0] for _ in range(4)] == [True, True, True, False]
    allowed, retry = lim.hit("x", "a")
    assert not allowed and retry == 1
    assert lim.hit("x", "b")[0]  # buckets are per subject
    now[0] = 1.0
    assert lim.hit("x", "a")[0] and not lim.hit("x", "a")[0]
    with pytest.raises(AppError) as exc:
        lim.check("x", "a")
    assert exc.value.status == 429 and exc.value.headers["Retry-After"] == "1"


def test_login_ip_limit(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"auth.login": (3, 0.001)})
    u = User(h)
    u.signup()
    codes = [User(h, email=f"x{i}@example.com").login().status_code for i in range(4)]
    assert codes == [401, 401, 401, 429]
    r = User(h, email=u.email).login()
    assert r.status_code == 429 and r.json()["code"] == "RATE_LIMITED" and int(r.headers["Retry-After"]) > 0


def test_signup_ip_limit(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"auth.signup": (2, 0.0001)})
    codes = [User(h).signup().status_code for _ in range(3)]
    assert codes == [201, 201, 429]


def test_account_lock_after_five_failures(h: Harness, user: User) -> None:
    other = User(h, email=user.email)
    codes = [other.login(password="wrong-password-xyz").status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]
    r = other.login()  # even the right password waits out the window
    assert r.status_code == 429 and r.json()["code"] == "ACCOUNT_LOCKED" and int(r.headers["Retry-After"]) > 800
    assert h.exec("DELETE FROM login_attempts") == 1
    assert other.login().status_code == 200
    rows = h.sql("SELECT action, outcome FROM audit_log")
    assert ("auth.lock", "denied") in rows and rows.count(("auth.login", "fail")) == 5


def test_successful_login_clears_counter(h: Harness, user: User) -> None:
    other = User(h, email=user.email)
    for _ in range(4):
        other.login(password="wrong-password-xyz")
    assert other.login().status_code == 200
    assert h.sql("SELECT count(*) FROM login_attempts")[0][0] == 0


def test_per_user_write_limit(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"api.write": (2, 0.001)})
    u = User(h)
    u.signup()
    lid = u.learner_id()
    codes = [u.patch(f"/learners/{lid}", {"displayName": f"이름{i}"}).status_code for i in range(3)]
    assert codes == [200, 200, 429]
    other = User(h)
    other.signup()
    assert other.patch(f"/learners/{other.learner_id()}", {"displayName": "다른"}).status_code == 200


def test_anonymous_ip_limit_at_the_edge(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"anon.default": (3, 0.001)})
    codes = [h.client.get("/api/v1/health").status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_body_cap(h: Harness, user: User) -> None:
    big = b"x" * (h.settings.max_body_bytes + 1)
    r = user.request("POST", "/learners", content=big, headers={"Content-Type": "application/json"})
    assert r.status_code == 413 and r.json()["code"] == "PAYLOAD_TOO_LARGE"


def test_scoring_gate_sheds_load() -> None:
    async def run() -> list[str]:
        gate = ScoringGate(workers=1, queue=1)
        release = asyncio.Event()
        out: list[str] = []

        async def job(name: str) -> None:
            try:
                async with gate.slot():
                    out.append(f"{name}:in")
                    await release.wait()
            except AppError as exc:
                out.append(f"{name}:{exc.code}")

        tasks = [asyncio.create_task(job(n)) for n in ("a", "b", "c")]
        await asyncio.sleep(0.01)
        release.set()
        await asyncio.gather(*tasks)
        return out

    out = asyncio.run(run())
    assert "c:SCORER_BUSY" in out and out.count("a:in") == 1 and "b:in" in out


def test_password_is_never_logged(h: Harness, user: User, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level("DEBUG")
    User(h, email=user.email).login(password="wrong-password-xyz")
    User(h, email=user.email).login()
    assert PASSWORD not in caplog.text and "wrong-password-xyz" not in caplog.text and user.email not in caplog.text
