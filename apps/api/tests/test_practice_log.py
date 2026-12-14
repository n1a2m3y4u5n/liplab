"""Practice-log sync (decision 0006): validation edges, idempotency, conflict, paging, isolation, limits, CSRF,
encryption at rest, export, deletion, audit and server-derived mastery == web mastery."""
from __future__ import annotations

import json
import re
import time
import uuid
from copy import deepcopy
from pathlib import Path
from typing import Any

import pytest

from conftest import ORIGIN, PASSWORD, Harness, User
from liplab_api.config import MAX_BODY_BYTES, REPO_ROOT
from liplab_api.modules.practice import derive

MIN = 60_000
HOUR = 60 * MIN
DAY = 24 * HOUR
TITLE_MARK = "제목마커7731"
VECTORS = json.loads((Path(__file__).parent / "fixtures" / "practice_mastery_vectors.json").read_text(encoding="utf-8"))


def now_ms() -> int:
    return int(time.time() * 1000)


def trial(at: int, **over: Any) -> dict[str, Any]:
    t: dict[str, Any] = {"at": at, "contrast": "ㅅ·ㅈ·ㅊ", "options": ["사", "자", "차"], "answer": "사", "picked": "사",
                         "correct": True, "retest": False, "hinted": False, "ms": 900, "voice": "f1"}
    t.update(over)
    return t


def session(sid: str = "s1", start: int | None = None, n: int = 3, **over: Any) -> dict[str, Any]:
    start = start if start is not None else now_ms() - HOUR
    s: dict[str, Any] = {
        "id": sid, "unit": "s-j-ch", "title": TITLE_MARK, "focus": "ㅅ·ㅈ·ㅊ", "startedAt": start, "endedAt": start + 10 * MIN,
        "effort": 3,
        "trials": [trial(start + (k + 1) * 5_000, voice="f1" if k % 2 else "m1") for k in range(n)],
    }
    s.update(over)
    return s


def path(lid: str) -> str:
    return f"/learners/{lid}/practice-log"


def push(u: User, lid: str, *sessions: dict[str, Any], **kw: Any):
    return u.post(path(lid), {"sessions": list(sessions)}, **kw)


def pull_all(u: User, lid: str, limit: int = 100) -> list[dict[str, Any]]:
    out, after = [], None
    while True:
        q = f"?limit={limit}" + (f"&after={after}" if after else "")
        r = u.get(path(lid) + q)
        assert r.status_code == 200, r.text
        body = r.json()
        out += body["items"]
        after = body["nextCursor"]
        if not body["hasMore"]:
            return out


def as_stored(s: dict[str, Any]) -> dict[str, Any]:
    """What restore returns for an uploaded session: quiet trials carry snr null."""
    s = deepcopy(s)
    for t in s["trials"]:
        t.setdefault("snr", None)
    return s


# ---- happy path, idempotency, conflict ---------------------------------------------------------------------------------
def test_upload_restore_round_trip(user: User) -> None:
    lid = user.learner_id()
    a = session("sA", n=4)
    a["trials"][1].update(answer="자", picked="차", correct=False, snr=4.5)
    a["trials"][2].update(retest=True, hinted=True, voice="m3", options=["사", "자"], ms=0)
    a["trials"][0]["at"] = a["startedAt"] - 59_000  # inside the 1-minute slack
    b = session("sB", start=now_ms() - 3 * HOUR, n=1, effort=None, focus="")
    r = push(user, lid, a, b)
    assert r.status_code == 200, r.text
    assert r.json() == {"results": [{"id": "sA", "status": "created"}, {"id": "sB", "status": "created"}],
                        "created": 2, "duplicate": 0, "conflict": 0}
    assert pull_all(user, lid) == [as_stored(a), as_stored(b)]  # exact to the millisecond, newest (received) last


def test_same_payload_is_duplicate_and_different_is_conflict(h: Harness, user: User) -> None:
    lid = user.learner_id()
    a = session("same-1")
    assert push(user, lid, a).json()["created"] == 1
    r = push(user, lid, a)
    assert r.status_code == 200 and r.json()["results"] == [{"id": "same-1", "status": "duplicate"}]
    changed = deepcopy(a)
    changed["effort"] = 5  # e.g. effort rated after an earlier upload
    fresh = session("new-2")
    r = push(user, lid, changed, fresh)
    assert r.status_code == 200
    assert r.json()["results"] == [{"id": "same-1", "status": "conflict"}, {"id": "new-2", "status": "created"}]
    assert pull_all(user, lid)[0]["effort"] == 3  # the stored copy is kept
    assert h.sql("SELECT count(*) FROM practice_log_sessions")[0][0] == 2


def test_repeated_id_inside_one_batch(user: User) -> None:
    lid = user.learner_id()
    a = session("dup")
    other = deepcopy(a)
    other["title"] = "다른 제목"
    r = push(user, lid, a, a, other)
    assert [x["status"] for x in r.json()["results"]] == ["created", "duplicate", "conflict"]


def test_payload_whitespace_and_numbers_are_canonical(user: User) -> None:
    lid = user.learner_id()
    a = session("canon")
    a["trials"][0]["snr"] = 4
    assert push(user, lid, a).json()["created"] == 1
    b = deepcopy(a)
    b["trials"][0]["snr"] = 4.0
    b["title"] = f"  {TITLE_MARK} "
    assert push(user, lid, b).json()["duplicate"] == 1


# ---- validation ------------------------------------------------------------------------------------------------------------
def _bad(mutate) -> dict[str, Any]:
    s = session("v1")
    mutate(s)
    return s


NOW = now_ms()
INVALID = [
    ("id-chars", lambda s: s.update(id="s/1"), ["sessions", 0, "id"], "string_pattern_mismatch"),
    ("id-long", lambda s: s.update(id="x" * 65), ["sessions", 0, "id"], "string_pattern_mismatch"),
    ("id-empty", lambda s: s.update(id=""), ["sessions", 0, "id"], "string_pattern_mismatch"),
    ("unit-long", lambda s: s.update(unit="u" * 33), ["sessions", 0, "unit"], "string_pattern_mismatch"),
    ("unit-chars", lambda s: s.update(unit="S-J-CH"), ["sessions", 0, "unit"], "string_pattern_mismatch"),
    ("unit-empty", lambda s: s.update(unit=""), ["sessions", 0, "unit"], "string_pattern_mismatch"),
    ("title-long", lambda s: s.update(title="t" * 121), ["sessions", 0, "title"], "string_too_long"),
    ("title-empty", lambda s: s.update(title=""), ["sessions", 0, "title"], "string_too_short"),
    ("focus-long", lambda s: s.update(focus="f" * 41), ["sessions", 0, "focus"], "string_too_long"),
    ("extra-field", lambda s: s.update(mastery=1), ["sessions", 0, "mastery"], "extra_forbidden"),
    ("ended-first", lambda s: s.update(endedAt=s["startedAt"] - 1), ["sessions", 0, "endedAt"], "ended_before_started"),
    ("too-long", lambda s: s.update(endedAt=s["startedAt"] + 3 * HOUR + 1, startedAt=s["startedAt"] - 3 * HOUR),
     ["sessions", 0, "endedAt"], "too_long"),
    # the clock is read when the case runs: a suite that takes minutes must not let this "future" drift into the present
    ("future", lambda s: (s.update(startedAt=now_ms() + 6 * MIN, endedAt=now_ms() + 7 * MIN),
                          [t.update(at=now_ms() + 6 * MIN + 1) for t in s["trials"]]), ["sessions", 0, "endedAt"], "in_future"),
    ("too-old", lambda s: (s.update(startedAt=NOW - 401 * DAY, endedAt=NOW - 401 * DAY + MIN),
                           [t.update(at=NOW - 401 * DAY + 1) for t in s["trials"]]), ["sessions", 0, "startedAt"], "too_old"),
    ("float-time", lambda s: s.update(startedAt=float(s["startedAt"])), ["sessions", 0, "startedAt"], "int_type"),
    ("no-trials", lambda s: s.update(trials=[]), ["sessions", 0, "trials"], "too_short"),
    ("201-trials", lambda s: s.update(trials=[trial(s["startedAt"] + 1)] * 201), ["sessions", 0, "trials"], "too_long"),
    ("one-option", lambda s: s["trials"][0].update(options=["사"]), ["sessions", 0, "trials", 0, "options"], "too_short"),
    ("five-options", lambda s: s["trials"][0].update(options=["사", "자", "차", "하", "카"]),
     ["sessions", 0, "trials", 0, "options"], "too_long"),
    ("latin-option", lambda s: s["trials"][0].update(options=["사", "sa"]), ["sessions", 0, "trials", 0, "options", 1],
     "string_pattern_mismatch"),
    ("jamo-option", lambda s: s["trials"][0].update(options=["사", "ㅅ"]), ["sessions", 0, "trials", 0, "options", 1],
     "string_pattern_mismatch"),
    ("five-syllables", lambda s: s["trials"][0].update(options=["사", "가나다라마"]),
     ["sessions", 0, "trials", 0, "options", 1], "string_pattern_mismatch"),
    ("dup-options", lambda s: s["trials"][0].update(options=["사", "사"]), ["sessions", 0, "trials", 0, "options"],
     "options_not_distinct"),
    ("answer-outside", lambda s: s["trials"][0].update(answer="하", picked="사", correct=False),
     ["sessions", 0, "trials", 0, "answer"], "not_in_options"),
    ("picked-outside", lambda s: s["trials"][0].update(picked="하", correct=False), ["sessions", 0, "trials", 0, "picked"],
     "not_in_options"),
    ("correct-lies", lambda s: s["trials"][0].update(picked="자", correct=True), ["sessions", 0, "trials", 0, "correct"],
     "correct_mismatch"),
    ("correct-lies-2", lambda s: s["trials"][0].update(correct=False), ["sessions", 0, "trials", 0, "correct"],
     "correct_mismatch"),
    ("ms-neg", lambda s: s["trials"][0].update(ms=-1), ["sessions", 0, "trials", 0, "ms"], "greater_than_equal"),
    ("ms-big", lambda s: s["trials"][0].update(ms=600_001), ["sessions", 0, "trials", 0, "ms"], "less_than_equal"),
    ("voice", lambda s: s["trials"][0].update(voice="x1"), ["sessions", 0, "trials", 0, "voice"], "literal_error"),
    ("snr-low", lambda s: s["trials"][0].update(snr=-10.01), ["sessions", 0, "trials", 0, "snr"], "greater_than_equal"),
    ("snr-high", lambda s: s["trials"][0].update(snr=25.5), ["sessions", 0, "trials", 0, "snr"], "less_than_equal"),
    ("snr-bool", lambda s: s["trials"][0].update(snr=True), ["sessions", 0, "trials", 0, "snr"], "value_error"),
    ("bool-flag", lambda s: s["trials"][0].update(retest=1), ["sessions", 0, "trials", 0, "retest"], "bool_type"),
    ("at-early", lambda s: s["trials"][0].update(at=s["startedAt"] - MIN - 1), ["sessions", 0, "trials", 0, "at"],
     "outside_session"),
    ("at-late", lambda s: s["trials"][0].update(at=s["endedAt"] + MIN + 1), ["sessions", 0, "trials", 0, "at"],
     "outside_session"),
    ("effort-0", lambda s: s.update(effort=0), ["sessions", 0, "effort"], "greater_than_equal"),
    ("effort-6", lambda s: s.update(effort=6), ["sessions", 0, "effort"], "less_than_equal"),
    ("effort-bool", lambda s: s.update(effort=True), ["sessions", 0, "effort"], "int_type"),
]


@pytest.mark.parametrize("name,mutate,loc,kind", INVALID, ids=[x[0] for x in INVALID])
def test_validation_rejects_with_field_path(user: User, name: str, mutate, loc: list[Any], kind: str) -> None:
    lid = user.learner_id()
    r = push(user, lid, _bad(mutate))
    assert r.status_code == 422, (name, r.text)
    body = r.json()
    assert body["code"] == "VALIDATION_FAILED"
    found = [e for e in body["errors"] if e["loc"][1:len(loc) + 1] == loc and e["loc"][0] == "body"]
    assert found, (name, body["errors"])
    assert any(e["type"].startswith(kind) or kind in e["type"] for e in found), (name, body["errors"])
    assert TITLE_MARK not in r.text and "사" not in r.text  # values are never echoed
    assert user.get(path(lid)).json()["items"] == []  # nothing from a rejected batch is stored


def test_batch_size_and_boundaries(user: User) -> None:
    lid = user.learner_id()
    assert push(user, lid).status_code == 422  # no sessions
    many = [session(f"b{i}") for i in range(21)]
    r = push(user, lid, *many)
    assert r.status_code == 422 and r.json()["errors"][0]["loc"] == ["body", "sessions"]
    # exactly at the limits is fine: 20 sessions, 200 trials, 3 h, ±1 min, 5 min ahead, 4 options of 4 syllables, snr ends
    now = now_ms()
    edge = session("edge", start=now - 3 * HOUR + 4 * MIN, n=0)
    edge["endedAt"] = edge["startedAt"] + 3 * HOUR
    opts = ["가나다라", "마바사아", "자차카타", "파하가나"]
    edge["trials"] = [trial(edge["startedAt"] - MIN, options=opts, answer=opts[0], picked=opts[3], correct=False, snr=-10.0),
                      *[trial(edge["startedAt"] + k, ms=600_000, snr=25) for k in range(198)],
                      trial(edge["endedAt"] + MIN, voice="m2")]
    r = push(user, lid, edge, *[session(f"e{i}") for i in range(19)])
    assert r.status_code == 200, r.text
    assert r.json()["created"] == 20


def test_unauthenticated_and_bad_cursor(h: Harness, user: User) -> None:
    lid = user.learner_id()
    anon = User(h)
    assert anon.post(path(lid), {"sessions": [session()]}).status_code == 401
    assert anon.get(path(lid)).status_code == 401
    r = user.get(path(lid) + "?after=not-a-uuid")
    assert r.status_code == 422
    assert user.get(path(lid) + "?limit=0").status_code == 422 and user.get(path(lid) + "?limit=101").status_code == 422


# ---- isolation -------------------------------------------------------------------------------------------------------------
def test_someone_elses_learner_is_404(h: Harness, user: User) -> None:
    lid = user.learner_id()
    assert push(user, lid, session("mine")).status_code == 200
    other = User(h)
    other.signup()
    assert push(other, lid, session("theirs")).status_code == 404
    assert other.get(path(lid)).status_code == 404
    assert push(other, str(uuid.uuid4()), session("ghost")).status_code == 404
    assert [s["id"] for s in pull_all(user, lid)] == ["mine"]
    # the same client id under another learner is a different session
    assert push(other, other.learner_id(), session("mine")).json()["created"] == 1


def test_guardian_syncs_each_child_separately(h: Harness) -> None:
    g = User(h)
    assert g.signup(kind="guardian").status_code == 201
    kids = [g.post("/learners", {"kind": "child", "displayName": f"아이{i}", "guardianConsent": True}).json()["id"] for i in (1, 2)]
    assert push(g, kids[0], session("k1")).json()["created"] == 1
    assert push(g, kids[1], session("k1")).json()["created"] == 1
    assert [s["id"] for s in pull_all(g, kids[0])] == ["k1"]


# ---- paging --------------------------------------------------------------------------------------------------------------
def test_cursor_paging_is_stable_and_incremental(user: User) -> None:
    lid = user.learner_id()
    base = now_ms() - 30 * DAY
    # upload out of chronological order: restore follows receipt order (newest last), not startedAt
    for i in (3, 1, 4, 0, 2):
        assert push(user, lid, session(f"p{i}", start=base + i * DAY)).json()["created"] == 1
    p1 = user.get(path(lid) + "?limit=2").json()
    assert [s["id"] for s in p1["items"]] == ["p3", "p1"] and p1["hasMore"]
    p2 = user.get(path(lid) + f"?limit=2&after={p1['nextCursor']}").json()
    p3 = user.get(path(lid) + f"?limit=2&after={p2['nextCursor']}").json()
    assert [s["id"] for s in p2["items"] + p3["items"]] == ["p4", "p0", "p2"] and not p3["hasMore"]
    end = p3["nextCursor"]
    idle = user.get(path(lid) + f"?after={end}").json()
    assert idle == {"items": [], "nextCursor": end, "hasMore": False}  # resume point survives an empty page
    push(user, lid, session("p5", start=base - DAY))  # older practice, received later
    assert [s["id"] for s in user.get(path(lid) + f"?after={end}").json()["items"]] == ["p5"]


# ---- limits, body cap, CSRF ------------------------------------------------------------------------------------------------
def test_request_rate_limit(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"practice.sync": (2, 0.001)})
    u = User(h)
    u.signup()
    lid = u.learner_id()
    codes = [push(u, lid, session(f"r{i}")).status_code for i in range(3)]
    assert codes == [200, 200, 429]
    r = push(u, lid, session("r9"))
    assert r.json()["code"] == "RATE_LIMITED" and int(r.headers["Retry-After"]) > 0
    assert u.get(path(lid)).status_code == 200  # restore is on the read budget
    other = User(h)
    other.signup()
    assert push(other, other.learner_id(), session("x")).status_code == 200  # per user


def test_session_volume_limit_costs_batch_size(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"practice.sync.sessions": (25, 0.001)})
    u = User(h)
    u.signup()
    lid = u.learner_id()
    assert push(u, lid, *[session(f"a{i}") for i in range(20)]).status_code == 200
    r = push(u, lid, *[session(f"b{i}") for i in range(6)])
    assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0
    assert push(u, lid, *[session(f"c{i}") for i in range(5)]).status_code == 200
    assert h.sql("SELECT count(*) FROM practice_log_sessions")[0][0] == 25


def test_body_cap_declared_and_streamed(user: User) -> None:
    lid = user.learner_id()
    big = json.dumps({"sessions": [session("big", title="t" * 2_200_000)]}).encode()
    assert len(big) > MAX_BODY_BYTES
    r = user.request("POST", path(lid), content=big, headers={"Content-Type": "application/json"})
    assert r.status_code == 413 and r.json()["code"] == "PAYLOAD_TOO_LARGE"  # declared length, at the edge

    def chunks():
        for k in range(0, len(big), 64 * 1024):
            yield big[k:k + 64 * 1024]

    r = user.request("POST", path(lid), content=chunks(), headers={"Content-Type": "application/json"})
    assert r.status_code == 413 and r.json()["code"] == "PAYLOAD_TOO_LARGE"  # chunked, no length: counted on the wire
    assert "content-length" not in r.request.headers


def test_csrf_rules(h: Harness, user: User) -> None:
    lid = user.learner_id()
    body = {"sessions": [session("c1")]}
    r = user.post(path(lid), body, csrf=False)
    assert r.status_code == 403 and r.json()["reason"] == "token"
    r = user.post(path(lid), body, origin="https://evil.example")
    assert r.status_code == 403 and r.json()["reason"] == "origin"
    r = user.request("POST", path(lid), content=json.dumps(body).encode(), headers={"Content-Type": "text/plain"})
    assert r.status_code == 403 and r.json()["reason"] == "content-type"
    assert user.get(path(lid), origin="https://evil.example").status_code == 200  # reads are not state-changing
    assert h.sql("SELECT count(*) FROM practice_log_sessions")[0][0] == 0
    phone = User(h, email=user.email, client_kind="android")
    phone.login()
    assert phone.post(path(lid), body, origin="https://evil.example").json()["created"] == 1  # Bearer is exempt
    assert user.post(path(lid), body, origin=ORIGIN).json()["duplicate"] == 1


# ---- storage, audit, export, deletion ----------------------------------------------------------------------------------
def test_payload_is_encrypted_at_rest_and_audit_has_counts_only(h: Harness, user: User) -> None:
    lid = user.learner_id()
    s = session("enc", n=5, unit="lips:marker-55", focus="ㄴ·ㄹ")
    for t in s["trials"]:
        t.update(contrast="대조마커", options=["삼", "상"], answer="삼", picked="삼")
    assert push(user, lid, s).json()["created"] == 1
    raw = h.raw_bytes()
    for marker in (TITLE_MARK, "lips:marker-55", "대조마커", "삼", "ㄴ·ㄹ"):
        assert marker.encode("utf-8") not in raw, marker
    (enc, mac, count) = h.sql("SELECT payload_enc, payload_mac, trial_count FROM practice_log_sessions")[0]
    assert enc.startswith("v1.") and len(mac) == 64 and count == 5
    rows = h.sql("SELECT detail, learner_id FROM audit_log WHERE action = 'practice.sync'")
    assert len(rows) == 1
    detail = json.loads(rows[0][0])
    assert detail == {"sessions": 1, "trials": 5, "created": 1, "duplicate": 0, "conflict": 0}
    assert push(user, lid, _bad(lambda x: x.update(endedAt=0))).status_code == 422
    assert len(h.sql("SELECT 1 FROM audit_log WHERE action = 'practice.sync'")) == 1  # rejected batches are not logged


def test_export_includes_the_practice_log(user: User) -> None:
    lid = user.learner_id()
    s = session("ex", n=2)
    push(user, lid, s)
    data = json.loads(user.post("/me/export").content)
    log = data["learners"][0]["practice_log"]
    assert len(log) == 1 and log[0]["client_id"] == "ex" and log[0]["trial_count"] == 2
    assert log[0]["session"] == as_stored(s)
    assert "payload_mac" not in log[0] and "payload_enc" not in log[0]


def test_learner_delete_and_account_purge_remove_it(h: Harness, user: User) -> None:
    g = User(h)
    g.signup(kind="guardian")
    kid = g.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True}).json()["id"]
    push(g, kid, session("k"))
    push(user, user.learner_id(), session("u"))
    assert g.delete(f"/learners/{kid}").status_code == 204
    assert h.sql("SELECT count(*) FROM practice_log_sessions WHERE learner_id = ?", (uuid.UUID(kid).hex,))[0][0] == 0
    destroyed = h.sql("SELECT destroyed_at FROM key_ring WHERE owner_id = ?", (uuid.UUID(kid).hex,))
    assert destroyed and destroyed[0][0] is not None

    from datetime import timedelta

    from liplab_api.ids import utcnow
    from liplab_api.jobs.runner import run_due_jobs

    assert user.delete("/me", {"password": PASSWORD}).status_code == 202
    app = h.client.app

    async def run():
        return await run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=8))

    assert [o for _, o in h.call(run)] == ["purged"]
    assert h.sql("SELECT count(*) FROM practice_log_sessions")[0][0] == 0


# ---- mastery: server == web ------------------------------------------------------------------------------------------------
def _close(actual: dict[str, Any], expected: dict[str, Any], tol: float) -> None:
    assert set(actual) == set(expected)
    for pid, e in expected.items():
        a = actual[pid]
        assert a["state"] == e["state"] and a["trials"] == e["trials"], pid
        assert a.get("shaky", False) == e.get("shaky", False), pid
        assert abs(a["acc"] - e["acc"]) <= tol, (pid, a["acc"], e["acc"])


@pytest.mark.parametrize("case", VECTORS["cases"], ids=[c["name"] for c in VECTORS["cases"]])
def test_derive_matches_web_vectors(case: dict[str, Any]) -> None:
    _close(derive.phoneme_mastery(case["sessions"]), case["expected"], VECTORS["tolerance"])


@pytest.mark.parametrize("case", VECTORS["cases"], ids=[c["name"] for c in VECTORS["cases"]])
def test_progress_recomputes_web_mastery_from_synced_trials(user: User, case: dict[str, Any]) -> None:
    lid = user.learner_id()
    assert user.get(f"/learners/{lid}/progress").json()["phonemes"] == {}
    sessions = deepcopy(case["sessions"])
    shift = now_ms() - HOUR - max(s["endedAt"] for s in sessions)  # mastery depends on order, not on the date
    for s in sessions:
        s["startedAt"] += shift
        s["endedAt"] += shift
        for t in s["trials"]:
            t["at"] += shift
    for k in range(0, len(sessions), 20):
        assert push(user, lid, *sessions[k:k + 20]).status_code == 200
    body = user.get(f"/learners/{lid}/progress").json()
    _close(body["phonemes"], case["expected"], VECTORS["tolerance"])
    assert body["practiceLog"] == {"sessions": len(sessions), "trials": sum(len(s["trials"]) for s in sessions),
                                   "listeningSessions": sum(1 for s in sessions if not s["unit"].startswith("lips"))}
    assert "skills" in body and "stages" in body  # the server-graded fields are still there


def test_track_of_matches_web_rule() -> None:
    # apps/web/src/state/practice.ts trackOf: lips first, then the listening units (l4: … l7:), else the ladder
    cases = {"lips:3": "lips", "lips": "lips", "l4:w1": "unit", "l7:n2": "unit", "s-j-ch": "listen", "low-vowels": "listen",
             "l4": "listen", "L4:w1": "listen"}
    assert {u: derive.track_of({"unit": u}) for u in cases} == cases


def test_unit_sessions_stay_out_of_sound_mastery() -> None:
    case = VECTORS["cases"][0]
    as_unit = deepcopy(case["sessions"])
    for k, s in enumerate(as_unit):
        s["id"] = f"u{k}"
        s["unit"] = "l4:w1"
    _close(derive.phoneme_mastery(case["sessions"] + as_unit), case["expected"], VECTORS["tolerance"])
    assert derive.phoneme_mastery(as_unit) == {}


def test_phoneme_ids_match_the_web_sound_map() -> None:
    src = (REPO_ROOT / "apps" / "web" / "src" / "data" / "phonemes.ts").read_text(encoding="utf-8")
    web = {label: pid for pid, label in re.findall(r"\{ id: '([a-z]+)', label: '(.)'", src)}
    assert web == derive.PHONEME_IDS


def test_synth_voice_is_accepted_and_packs(user: User) -> None:
    # L0 생활 소리 / L1 Ling-6 trials are sounds made on the device: voice 'synth' (appended last, so old packs keep
    # their indices), accepted by the upload and restored unchanged
    s = session("sy", n=2, unit="l0:detect")
    for t in s["trials"]:
        t["voice"] = "synth"
    stored = as_stored(s)
    assert derive.unpack("sy", stored["startedAt"], stored["endedAt"], json.loads(json.dumps(derive.pack(stored)))) == stored
    assert derive.VOICES.index("m3") == 4 and derive.VOICES[-1] == "synth"
    lid = user.learner_id()
    assert push(user, lid, s).status_code == 200


def test_pack_round_trip_and_target_phoneme() -> None:
    s = as_stored(session("pk", n=3))
    s["trials"][0]["at"] = s["startedAt"] - 30_000
    s["trials"][1].update(snr=-3.25, retest=True, hinted=True, picked="차", correct=False, voice="m3")
    packed = derive.pack(s)
    assert len(json.dumps(packed, ensure_ascii=False)) < len(json.dumps(s, ensure_ascii=False)) * 0.6
    assert derive.unpack("pk", s["startedAt"], s["endedAt"], json.loads(json.dumps(packed))) == s
    assert derive.target_phoneme("사", ["사", "자", "차"]) == "s"
    assert derive.target_phoneme("싸", ["사", "싸"]) == "s"
    assert derive.target_phoneme("상", ["산", "살", "삼", "상"]) == "ng"
    assert derive.target_phoneme("어", ["아", "어"]) == "eo"
    assert derive.target_phoneme("배추", ["배", "배추"]) is None
    assert derive.track_of({"unit": "lips:closed"}) == "lips" and derive.track_of({"unit": "s-j-ch"}) == "listen"


def test_lipreading_sessions_sync_but_never_count_as_listening(user: User) -> None:
    lid = user.learner_id()
    lips = session("lip1", n=12, unit="lips:closed", title="입모양 ㅂ·ㅁ", focus="ㅂ·ㅁ")
    for k, t in enumerate(lips["trials"]):
        t.update(options=["바다", "마루"], answer="바다", picked="바다", voice="f1" if k % 2 else "m2", contrast="ㅂ·ㅁ")
    assert push(user, lid, lips).json()["created"] == 1
    assert pull_all(user, lid) == [as_stored(lips)]
    body = user.get(f"/learners/{lid}/progress").json()
    assert body["phonemes"] == {} and body["practiceLog"] == {"sessions": 1, "trials": 12, "listeningSessions": 0}
