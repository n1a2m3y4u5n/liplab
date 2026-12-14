"""Regression tests for the 2026-12-09 security review (docs/security/review-2026-12-09.md) not covered next to their
feature: L1 viewer export, L3 quotas under concurrency, L4 comm_mode sealed, L6 limiter keys and size, M3 audit chain
with two writers. H2/M1/M2/L5 live in test_ratelimit.py, test_privacy.py and test_headers.py; H3 in
test_practice_digest.py; L2 in test_homework.py."""
from __future__ import annotations

import asyncio
import os
import threading
import time
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from conftest import IS_PG, Harness, User, create_schema, pg_new_database
from liplab_api.config import DEFAULT_RATE_RULES
from liplab_api.modules.homework.service import today_kst
from liplab_api.modules.speaking.schemas import ScorerOut
from liplab_api.security import ratelimit
from liplab_api.security.ratelimit import TokenBucketLimiter, ip_subject
from test_sharing import new_code, redeem, signup
from test_speaking import wav
from test_speaking_scorer import SCORED, SENTENCE


# ---- L1: a viewer's export shows what the API shows them, no more ---------------------------------------------------------
def test_viewer_export_hides_a_pending_learner_and_private_homework_flags(h: Harness) -> None:
    learner = signup(h)
    lid = learner.learner_id()
    viewer = signup(h, "therapist")
    link_id = redeem(viewer, new_code(learner, lid)).json()["id"]
    (pending,) = viewer.post("/me/export").json()["shared_with_me"]
    assert pending["status"] == "pending" and pending["learner_id"] is None and pending["scopes"] == []
    assert "guardian_consent" not in pending and "viewer_user_id" not in pending

    assert learner.post(f"/learners/{lid}/links/{link_id}/approve", {"scopes": ["summary"]}).status_code == 200
    due = (today_kst() + timedelta(days=7)).isoformat()
    hw = viewer.post(f"/shared/{lid}/homework", {"target": "L3", "perWeek": 1, "dueOn": due}).json()
    assert learner.patch(f"/learners/{lid}/homework/{hw['id']}", {"hidden": True}).status_code == 200
    (active,) = viewer.post("/me/export").json()["shared_with_me"]
    assert active["learner_id"] == lid and active["scopes"] == ["summary"]
    (given,) = active["homework_given"]
    assert given["target"] == "L3" and "hidden" not in given
    mine = learner.post("/me/export").json()["learners"][0]["homework"][0]
    assert mine["hidden"] is True  # the learner's own export keeps it


# ---- L3: quotas hold when requests arrive together ------------------------------------------------------------------------
class SlowScorer:
    def __init__(self, status: str = "scored") -> None:
        self.status = status

    async def score(self, data: bytes, text: str) -> ScorerOut:
        await asyncio.sleep(0.3)
        if self.status == "scored":
            return ScorerOut.model_validate(SCORED)
        return ScorerOut.model_validate({"status": "abstain", "abstain": "mismatch"})


def _together(n: int, fn: Any) -> list[Any]:
    out: list[Any] = []
    threads = [threading.Thread(target=lambda: out.append(fn())) for _ in range(n)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    return out


def test_daily_speaking_scores_hold_under_concurrency(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False, rules={"speaking.score": (100, 100), "api.write": (100, 100)})
    u = User(h, client_kind="ios")  # Bearer: no shared cookie jar between threads
    assert u.signup().status_code == 201
    lid = u.learner_id()
    data = wav(1.0)

    def one() -> tuple[int, str | None]:
        r = u.request("POST", f"/learners/{lid}/speaking/check", content=data, params={"text": SENTENCE},
                      headers={"Content-Type": "audio/wav"})
        return r.status_code, (r.json().get("scorer") or {}).get("status") if r.status_code == 200 else r.json()["code"]

    h.client.app.state.speaking_scorer = SlowScorer("abstain")
    assert all(s == 200 for s, _ in _together(4, one))  # abstentions give their reservation back
    assert h.sql("SELECT n FROM usage_counts") == [(0,)]
    h.client.app.state.speaking_scorer = SlowScorer()
    out = _together(10, one)
    assert sum(1 for s, st in out if s == 200 and st == "scored") == 5  # basic plan: 5 a day, never more
    assert sorted(st for s, st in out if s == 403) == ["QUOTA_EXCEEDED"] * 5
    assert h.sql("SELECT n FROM usage_counts") == [(5,)]


def test_learner_profiles_hold_under_concurrency(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False, rules={"api.write": (100, 100)})
    g = User(h, client_kind="ios")
    assert g.signup(kind="guardian").status_code == 201
    before = len(g.get("/learners").json())
    out = _together(6, lambda: g.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True}).status_code)
    assert len(g.get("/learners").json()) <= max(before, 1)  # basic: one profile
    assert out.count(201) == max(0, 1 - before)
    self_out = _together(4, lambda: g.post("/learners", {"kind": "self", "displayName": "나"}).status_code)
    assert set(self_out) <= {201, 403, 409}
    selves = h.sql("SELECT count(*) FROM learner_profiles WHERE kind = 'self'")[0][0]
    assert selves <= 1


def test_one_self_profile_per_account_in_the_database(h: Harness, user: User) -> None:
    import sqlite3

    from sqlalchemy.exc import IntegrityError

    owner, lid = h.sql("SELECT owner_user_id, id FROM learner_profiles WHERE kind = 'self'")[0]
    with pytest.raises((sqlite3.IntegrityError, IntegrityError)):
        h.exec("INSERT INTO learner_profiles (id, owner_user_id, kind, display_name_enc, settings, created_at, updated_at) "
               "SELECT ?, owner_user_id, 'self', display_name_enc, settings, created_at, updated_at FROM learner_profiles "
               "WHERE id = ?", ("0" * 32, lid))


# ---- L4: the communication mode is sealed like the hearing profile it comes from ------------------------------------------
def test_comm_mode_is_sealed(h: Harness, user: User) -> None:
    lid = user.learner_id()
    assert user.patch(f"/learners/{lid}", {"commMode": "sign"}).status_code == 403  # health-data consent first
    user.grant("health_data", lid)
    r = user.put(f"/learners/{lid}/hearing-profile", {"comm": "sign", "onboarded": True})
    assert r.status_code == 200, r.text
    (blob,) = h.sql("SELECT comm_mode_enc FROM learner_profiles")[0]
    assert blob.startswith("v1.") and "sign" not in blob
    cols_sql = (
        "SELECT column_name FROM information_schema.columns WHERE table_name = 'learner_profiles'"
        if IS_PG
        else "SELECT name FROM pragma_table_info('learner_profiles')"
    )
    assert "comm_mode" not in {r[0] for r in h.sql(cols_sql)}
    assert user.get(f"/learners/{lid}").json()["commMode"] == "sign"
    assert user.patch(f"/learners/{lid}", {"commMode": "both"}).json()["commMode"] == "both"
    assert user.patch(f"/learners/{lid}", {"commMode": None}).json()["commMode"] is None
    assert h.sql("SELECT comm_mode_enc FROM learner_profiles") == [(None,)]
    assert user.patch(f"/learners/{lid}", {"commMode": "sign"}).status_code == 200
    user.grant("health_data", lid, granted=False)  # withdrawing the consent takes the communication mode with it
    assert h.sql("SELECT comm_mode_enc FROM learner_profiles") == [(None,)]
    assert user.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True, "commMode": "sign"}).status_code == 403
    assert user.post("/me/export").json()["learners"][0]["comm_mode"] is None


# ---- L6: IPv6 per /64; the bucket map is bounded and O(1) per hit ---------------------------------------------------------
def test_ip_subjects() -> None:
    assert ip_subject("2001:db8:1:2:aaaa::1") == ip_subject("2001:db8:1:2:ffff:ffff:ffff:fffe") == "2001:db8:1:2::/64"
    assert ip_subject("2001:db8:1:3::1") != ip_subject("2001:db8:1:2::1")
    assert ip_subject("::ffff:198.51.100.7") == "198.51.100.7" == ip_subject("198.51.100.7")
    assert ip_subject("fe80::1%eth0") == "fe80::/64"
    assert ip_subject("unknown") == "unknown"


def test_rotating_inside_one_v6_64_shares_one_bucket(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(trusted_ip_header="X-Real-IP", rules={"auth.signup": (2, 0.0001)})
    codes = [User(h).request("POST", "/auth/signup", json={"email": f"v6-{k}@example.com", "password": "quiet-river-42-lamp",
                                                           "acceptTerms": True, "client": "web"},
                             headers={"X-Real-IP": f"2001:db8:9:9::{k + 1:x}"}).status_code for k in range(3)]
    assert codes == [201, 201, 429]


def test_limiter_map_is_bounded_and_cheap(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ratelimit, "MAX_KEYS", 2_000)
    lim = TokenBucketLimiter(DEFAULT_RATE_RULES, clock=lambda: 1000.0)
    for i in range(5_000):  # sign-up buckets refill only after 12 minutes: none is "full"
        lim.hit("auth.signup", f"198.51.{i // 256}.{i % 256}")
    assert len(lim._buckets) == 2_000
    t0 = time.perf_counter()
    for i in range(2_000):
        lim.hit("anon.default", f"203.0.{i // 256}.{i % 256}")
    assert (time.perf_counter() - t0) / 2_000 < 0.0005  # no sweep over the whole map per hit
    assert len(lim._buckets) == 2_000
    # A recently used bucket keeps its state (only the least recently used ones are dropped).
    assert [lim.hit("auth.signup", "192.0.2.1")[0] for _ in range(6)] == [True] * 5 + [False]
    for i in range(100):
        lim.hit("anon.default", f"203.0.113.{i}")
    assert lim.hit("auth.signup", "192.0.2.1")[0] is False


# ---- M3: two writers (processes) can't fork the audit chain ----------------------------------------------------------------
def test_audit_chain_with_two_writers(tmp_path: Path) -> None:
    from liplab_api.db import make_engine, make_sessionmaker
    from liplab_api.security.audit import AuditWriter, verify_chain

    db = tmp_path / "audit.db"
    create_schema(db)
    url = pg_new_database() if IS_PG else f"sqlite+aiosqlite:///{db.as_posix()}"

    async def run() -> tuple[bool, int]:
        engines = [make_engine(url) for _ in range(2)]  # = two processes
        key = os.urandom(32)
        w1, w2 = (AuditWriter(make_sessionmaker(e), key) for e in engines)
        await asyncio.gather(*(w.write("auth.login", target=f"user:{i}") for i in range(15) for w in (w1, w2)))
        async with make_sessionmaker(engines[0])() as s:
            out = await verify_chain(s)
        for e in engines:
            await e.dispose()
        return out

    assert asyncio.run(run()) == (True, 30)
