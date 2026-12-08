"""JSON export, account deletion with grace + restore, purge job (crypto-shredding), hash-chained audit log."""
from __future__ import annotations

import json
import time
import uuid
from datetime import timedelta

from conftest import PASSWORD, Harness, User
from liplab_api.ids import utcnow
from liplab_api.jobs.runner import run_due_jobs
from liplab_api.security.audit import verify_chain


def _seed(u: User) -> str:
    lid = u.learner_id()
    u.grant("health_data", lid)
    u.put(f"/learners/{lid}/hearing-profile", {"comm": "speech", "device": "ha-one", "label": "내 보청기"})
    u.post(f"/learners/{lid}/sound-checks", {"kind": "ling6", "detected": 5})
    s = u.post(f"/learners/{lid}/sessions", {}).json()
    cur = u.get(f"/learners/{lid}/sessions/{s['id']}/next").json()
    u.post(f"/learners/{lid}/sessions/{s['id']}/attempts",
           {"clientAttemptId": "export-0001", "itemKey": cur["itemKey"], "response": cur["options"][0]})
    start = int(time.time() * 1000) - 3_600_000
    trial = {"at": start + 5_000, "contrast": "ㅅ·ㅈ", "options": ["사", "자"], "answer": "자", "picked": "사", "correct": False,
             "retest": False, "hinted": False, "ms": 1200, "voice": "m1", "snr": 6.5}
    r = u.post(f"/learners/{lid}/practice-log", {"sessions": [
        {"id": "dev-1", "unit": "s-j-ch", "title": "첫소리 ㅅ · ㅈ 구별", "focus": "ㅅ·ㅈ", "startedAt": start,
         "endedAt": start + 60_000, "effort": 2, "trials": [trial]}]})
    assert r.status_code == 200 and r.json()["created"] == 1, r.text
    return lid


def test_export_contains_everything_decrypted(h: Harness, user: User) -> None:
    lid = _seed(user)
    r = user.post("/me/export")
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    data = json.loads(r.content)
    assert data["account"]["email"] == user.email and "password_hash" not in data["account"]
    learner = data["learners"][0]
    assert learner["id"] == lid and learner["display_name"] == "나"
    assert learner["hearing_profiles"][-1]["profile"]["label"] == "내 보청기"
    assert learner["sound_checks"][0]["result"]["detected"] == 5
    assert len(learner["attempts"]) == 1 and learner["training_sessions"]
    (log,) = learner["practice_log"]  # the on-device log backed up by sync, decrypted
    assert log["client_id"] == "dev-1" and log["session"]["effort"] == 2
    assert log["session"]["trials"][0]["picked"] == "사" and log["session"]["trials"][0]["snr"] == 6.5
    assert {c["kind"] for c in data["consents"]} >= {"terms", "privacy", "health_data"}
    for s in data["auth_sessions"]:
        assert "token_hash" not in s and "csrf_secret" not in s
    text = r.text
    assert "v1." not in text.replace("\"v1.", "")  # no ciphertext leaks into the export
    assert ("privacy.export",) in h.sql("SELECT action FROM audit_log")


def test_export_rate_limited(user: User) -> None:
    codes = [user.post("/me/export").status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_delete_requires_reauth_then_grace_and_restore(h: Harness, user: User) -> None:
    _seed(user)
    r = user.delete("/me", {"password": "wrong-password-xyz"})
    assert r.status_code == 403 and r.json()["code"] == "REAUTH_FAILED"
    r = user.delete("/me", {"password": PASSWORD})
    assert r.status_code == 202 and r.json()["status"] == "deleting"
    assert user.get("/auth/session").status_code == 401  # every session revoked
    r = User(h, email=user.email).login()
    assert r.status_code == 403 and r.json()["code"] == "ACCOUNT_PENDING_DELETION"
    assert h.sql("SELECT kind, status FROM jobs") == [("account.purge", "queued")]

    restore = User(h, email=user.email)
    r = restore.request("POST", "/auth/restore", json={"email": user.email, "password": PASSWORD})
    assert r.status_code == 200
    assert restore.login().status_code == 200
    assert restore.get("/learners").status_code == 200
    assert h.sql("SELECT status FROM jobs") == [("cancelled",)]


def test_delete_reauth_counts_toward_the_login_lock(h: Harness, user: User) -> None:
    """Security review M1: a stolen session can't guess the password through DELETE /me without limit."""
    codes = [user.delete("/me", {"password": f"wrong-password-{k}"}).status_code for k in range(6)]
    assert codes == [403] * 5 + [429]
    r = user.delete("/me", {"password": PASSWORD})
    assert r.status_code == 429 and r.json()["code"] == "ACCOUNT_LOCKED"
    assert user.get("/auth/session").status_code == 200  # still signed in, nothing deleted
    assert h.sql("SELECT count(*) FROM jobs")[0][0] == 0


def test_purge_job_shreds_keys(h: Harness, user: User) -> None:
    _seed(user)
    keep = User(h)
    keep.signup()
    assert user.delete("/me", {"password": PASSWORD}).status_code == 202
    app = h.client.app

    async def run(days: int):
        return await run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=days))

    assert h.call(run, 1) == []  # not due inside the grace period
    results = h.call(run, 8)
    assert [o for _, o in results] == ["purged"]
    uid = uuid.UUID(user.user_id).hex
    for table, col in (("users", "id"), ("learner_profiles", "owner_user_id"), ("auth_sessions", "user_id"), ("consents", "user_id")):
        assert h.sql(f"SELECT count(*) FROM {table} WHERE {col} = ?", (uid,))[0][0] == 0, table
    for table in ("hearing_profiles", "sound_checks", "attempts", "training_sessions", "skill_estimates", "staircases",
                  "practice_log_sessions"):
        assert h.sql(f"SELECT count(*) FROM {table}")[0][0] == 0, table
    live = h.sql("SELECT owner_type FROM key_ring WHERE dek_wrapped IS NOT NULL")
    assert sorted(live) == [("learner",), ("user",)]  # only the other account's keys remain
    assert h.sql("SELECT count(*) FROM key_ring WHERE destroyed_at IS NOT NULL")[0][0] == 2
    assert ("privacy.purge",) in h.sql("SELECT action FROM audit_log")
    assert keep.get("/auth/session").status_code == 200
    assert h.call(run, 9) == []


def test_audit_chain_detects_tampering(h: Harness, user: User) -> None:
    _seed(user)
    user.post("/me/export")
    app = h.client.app

    async def check():
        async with app.state.sessionmaker() as db:
            return await verify_chain(db)

    ok, n = h.call(check)
    assert ok and n >= 3  # signup, consent.change, privacy.export
    rows = h.sql("SELECT action, ip_hmac FROM audit_log")
    assert all(ip is None or (len(ip) == 64 and "testclient" not in ip) for _, ip in rows)  # IPs only as HMAC
    h.exec("UPDATE audit_log SET outcome = 'denied' WHERE action = 'privacy.export'")
    ok, _ = h.call(check)
    assert not ok
