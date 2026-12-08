"""Therapist / guardian sharing (decision 0010): codes (hashed, 24 h, single use, rate-limited), pending → approved with
scopes, scope enforcement on a server-derived view, cutting, isolation, child consent, plan limits, CSRF, export,
deletion and audit."""
from __future__ import annotations

import json
import re
import uuid
from copy import deepcopy
from datetime import timedelta
from typing import Any

import pytest

from conftest import ORIGIN, PASSWORD, Harness, User
from liplab_api.ids import utcnow
from liplab_api.modules.sharing import derive as share_derive
from liplab_api.modules.sharing.service import ALPHABET, CODE_LEN, normalize_code
from test_practice_log import HOUR, MIN, VECTORS, _close, now_ms, push, session

ALL = ["summary", "sounds", "sessions", "effort"]


# ---- helpers ---------------------------------------------------------------------------------------------------------
def signup(h: Harness, kind: str = "self") -> User:
    u = User(h)
    r = u.signup(kind=kind)
    assert r.status_code == 201, r.text
    return u


def new_code(u: User, lid: str) -> str:
    r = u.post(f"/learners/{lid}/link-codes")
    assert r.status_code == 201, r.text
    return r.json()["code"]


def redeem(v: User, code: str, name: str = "박선영 · 언어재활사") -> Any:
    return v.post("/shared/redeem", {"code": code, "name": name})


def link_up(learner: User, lid: str, viewer: User, scopes: list[str], **approve: Any) -> str:
    """Code → redeem → approve; returns the link id."""
    r = redeem(viewer, new_code(learner, lid))
    assert r.status_code == 201, r.text
    link_id = r.json()["id"]
    r = learner.post(f"/learners/{lid}/links/{link_id}/approve", {"scopes": scopes, **approve})
    assert r.status_code == 200, r.text
    return link_id


def view(v: User, lid: str) -> Any:
    return v.get(f"/shared/{lid}")


def walk_keys(obj: Any) -> set[str]:
    if isinstance(obj, dict):
        return set(obj) | {k for v in obj.values() for k in walk_keys(v)}
    if isinstance(obj, list):
        return {k for v in obj for k in walk_keys(v)}
    return set()


@pytest.fixture
def pair(h: Harness) -> tuple[User, str, User]:
    """A learner (self account) with two synced sessions, and a therapist account."""
    learner = signup(h)
    lid = learner.learner_id()
    start = now_ms() - 3 * HOUR
    assert push(learner, lid, session("a", start=start), session("b", start=start + HOUR, effort=None)).status_code == 200
    return learner, lid, signup(h, "therapist")


# ---- the whole flow ------------------------------------------------------------------------------------------------------
def test_code_redeem_approve_view_cut(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    r = learner.post(f"/learners/{lid}/link-codes")
    assert r.status_code == 201
    code, code_id = r.json()["code"], r.json()["id"]
    assert len(code) == CODE_LEN and set(code) <= set(ALPHABET)
    assert r.json()["expiresAt"]

    over = learner.get(f"/learners/{lid}/sharing").json()
    assert over["learnerKind"] == "self"
    assert over["code"]["id"] == code_id and "code" not in over["code"]  # the code itself is shown once only
    assert over["links"] == []

    # Redeem (lower case and a dash are fine) → pending, and the viewer learns nothing about the learner yet.
    r = redeem(therapist, f"{code[:4].lower()}-{code[4:]}")
    assert r.status_code == 201, r.text
    pending = r.json()
    assert pending["status"] == "pending" and pending["role"] == "therapist"
    assert pending["learnerId"] is None and pending["learnerName"] is None and pending["scopes"] == []
    assert therapist.get("/shared").json() == [pending]
    assert view(therapist, lid).status_code == 404  # nothing is visible before the learner approves
    assert learner.get(f"/learners/{lid}/sharing").json()["code"] is None  # used

    link = learner.get(f"/learners/{lid}/sharing").json()["links"][0]
    assert link["status"] == "pending" and link["viewerName"] == "박선영 · 언어재활사"
    assert re.fullmatch(r"u•••@example\.com", link["viewerEmailHint"])

    # Approve with two scopes, in any order; stored in screen order.
    r = learner.post(f"/learners/{lid}/links/{link['id']}/approve", {"scopes": ["sessions", "summary"]})
    assert r.status_code == 200 and r.json()["status"] == "active" and r.json()["scopes"] == ["summary", "sessions"]
    assert learner.post(f"/learners/{lid}/links/{link['id']}/approve", {"scopes": ["summary"]}).status_code == 409

    mine = therapist.get("/shared").json()[0]
    assert mine["status"] == "active" and mine["learnerId"] == lid and mine["learnerName"] == "학습자"  # the self default "나" is never shown to a viewer
    # The learner can choose the name this viewer sees (sealed with the learner's key).
    r = learner.patch(f"/learners/{lid}/links/{link['id']}", {"scopes": ["summary", "sessions"], "shownName": "김민수"})
    assert r.status_code == 200 and r.json()["shownName"] == "김민수"
    assert therapist.get("/shared").json()[0]["learnerName"] == "김민수"
    assert "김민수".encode() not in h.raw_bytes()

    r = view(therapist, lid)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["learner"] == {"id": lid, "displayName": "김민수"} and body["role"] == "therapist"
    assert body["scopes"] == ["summary", "sessions"] and body["locked"] == []
    assert body["sounds"] is None and body["effort"] is None
    assert body["summary"]["sessions"] == 2 and body["summary"]["minutes"] >= 20 and body["summary"]["days"] >= 1
    assert body["summary"]["weeks"][-1]["dayMinutes"] and len(body["summary"]["weeks"][-1]["dayMinutes"]) == 7
    rows = body["sessions"]
    assert [s["id"] for s in rows] == ["b", "a"]  # newest first
    assert rows[0]["items"] == 3 and rows[0]["firstCorrect"] == 3 and rows[0]["track"] == "listen"
    # Counts and labels only: never a trial list, an answer, a voice or audio.
    assert not walk_keys(body) & {"trials", "options", "answer", "picked", "voice", "snr", "audio"}

    # Cut: the very next request is refused, the viewer's list is empty, and it is audited.
    assert learner.delete(f"/learners/{lid}/links/{link['id']}").status_code == 204
    assert view(therapist, lid).status_code == 404
    assert therapist.get("/shared").json() == []
    assert h.sql("SELECT count(*) FROM care_links")[0][0] == 0
    actions = [a for (a,) in h.sql("SELECT action FROM audit_log ORDER BY ts")]
    for a in ("share.code_create", "share.redeem", "share.approve", "share.view", "share.cut"):
        assert a in actions, a


def test_code_is_stored_as_hmac_only(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, _ = pair
    code = new_code(learner, lid)
    stored = h.sql("SELECT code_hash FROM link_codes")
    assert len(stored) == 1 and re.fullmatch(r"[0-9a-f]{64}", stored[0][0])
    assert code.encode() not in h.raw_bytes()
    import hashlib
    assert stored[0][0] != hashlib.sha256(code.encode()).hexdigest()  # keyed, not a bare hash


def test_expired_and_reused_and_replaced_codes(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    other = signup(h, "guardian")

    code = new_code(learner, lid)
    h.exec("UPDATE link_codes SET expires_at = ?", ((utcnow() - timedelta(seconds=1)).strftime("%Y-%m-%d %H:%M:%S.%f"),))
    r = redeem(therapist, code)
    assert r.status_code == 400 and r.json()["code"] == "LINK_CODE_INVALID"

    code = new_code(learner, lid)
    assert redeem(therapist, code).status_code == 201
    r = redeem(other, code)  # single use
    assert r.status_code == 400 and r.json()["code"] == "LINK_CODE_INVALID"

    old = new_code(learner, lid)
    fresh = new_code(learner, lid)  # a new code replaces the old one
    assert redeem(other, old).json()["code"] == "LINK_CODE_INVALID"
    assert redeem(other, fresh).status_code == 201

    for junk in ("", "ABC", "O0O0O0O0", "ABCDEFGHJ", "가나다라마바사아"):
        r = redeem(signup(h), junk) if junk else other.post("/shared/redeem", {"code": "", "name": "x"})
        assert r.status_code in (400, 422)
    assert normalize_code(" abcd efgh ") == "ABCDEFGH" and normalize_code("ABCDEFGI") is None

    # Revoking the live code.
    code = new_code(learner, lid)
    assert learner.delete(f"/learners/{lid}/link-codes").status_code == 204
    assert learner.get(f"/learners/{lid}/sharing").json()["code"] is None
    assert redeem(signup(h), code).json()["code"] == "LINK_CODE_INVALID"
    denied = h.sql("SELECT count(*) FROM audit_log WHERE action = 'share.redeem' AND outcome = 'denied'")[0][0]
    assert denied >= 4


def test_self_and_duplicate_redemption(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    r = redeem(learner, new_code(learner, lid))
    assert r.status_code == 409 and r.json()["code"] == "LINK_SELF"
    code = new_code(learner, lid)
    assert redeem(therapist, code).status_code == 201
    r = redeem(therapist, new_code(learner, lid))
    assert r.status_code == 409 and r.json()["code"] == "LINK_EXISTS"


def test_brute_force_is_rate_limited_per_user_and_per_ip(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"share.redeem": (3, 0.0001), "share.redeem.ip": (7, 0.0001)})
    guesser = signup(h, "therapist")
    codes = [redeem(guesser, "ABCDEFGH").status_code for _ in range(4)]
    assert codes == [400, 400, 400, 429]
    r = redeem(guesser, "ABCDEFGH")
    assert r.json()["code"] == "RATE_LIMITED" and int(r.headers["Retry-After"]) > 0
    # Another account from the same IP has its own user bucket, but every attempt also spent the IP bucket (7).
    second = signup(h, "therapist")
    assert [redeem(second, "ABCDEFGH").status_code for _ in range(3)] == [400, 400, 429]
    # A right code doesn't get through once the bucket is empty either.
    learner = signup(h)
    lid = learner.learner_id()
    assert redeem(second, new_code(learner, lid)).status_code == 429


def test_scope_enforcement_and_changes(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    link_id = link_up(learner, lid, therapist, ["summary"])
    body = view(therapist, lid).json()
    assert body["scopes"] == ["summary"] and body["sessions"] is None and body["sounds"] is None and body["effort"] is None

    r = learner.patch(f"/learners/{lid}/links/{link_id}", {"scopes": ["summary", "sessions", "effort"]})
    assert r.status_code == 200 and r.json()["scopes"] == ["summary", "sessions", "effort"]
    body = view(therapist, lid).json()
    assert len(body["sessions"]) == 2 and body["effort"] == [{"at": body["sessions"][1]["startedAt"], "effort": 3}]

    r = learner.patch(f"/learners/{lid}/links/{link_id}", {"scopes": ["sounds"]})
    assert r.status_code == 200
    body = view(therapist, lid).json()  # the narrowing applies on the very next request
    assert body["sessions"] is None and body["summary"] is None and body["effort"] is None and body["sounds"] is not None
    assert "phonemes" in body["sounds"] and "confusions" in body["sounds"]

    for bad in ({"scopes": []}, {"scopes": ["notes"]}, {"scopes": ["summary", "summary"]}, {"scopes": ["trials"]}):
        assert learner.patch(f"/learners/{lid}/links/{link_id}", bad).status_code == 422, bad
    assert ("share.scopes",) in h.sql("SELECT action FROM audit_log")


def test_viewer_cannot_reach_other_learners_or_owner_routes(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    stranger = signup(h)
    slid = stranger.learner_id()
    push(stranger, slid, session("z"))
    link_id = link_up(learner, lid, therapist, ALL)

    assert view(therapist, slid).status_code == 404  # another learner
    assert view(therapist, str(uuid.uuid4())).status_code == 404
    assert view(stranger, lid).status_code == 404  # not linked at all
    # The link gives the scoped view only: none of the owner's routes, and no say over the link itself.
    assert therapist.get(f"/learners/{lid}/practice-log").status_code == 404
    assert therapist.get(f"/learners/{lid}/progress").status_code == 404
    assert therapist.get(f"/learners/{lid}/sharing").status_code == 404
    assert therapist.patch(f"/learners/{lid}/links/{link_id}", {"scopes": ALL}).status_code == 404
    assert therapist.post(f"/learners/{lid}/link-codes").status_code == 404
    # Another learner's owner can't touch this link through their own learner either.
    assert stranger.delete(f"/learners/{slid}/links/{link_id}").status_code == 404
    assert stranger.delete(f"/shared/links/{link_id}").status_code == 404
    assert view(therapist, lid).status_code == 200


def test_viewer_can_leave(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    link_id = link_up(learner, lid, therapist, ["summary"])
    assert therapist.delete(f"/shared/links/{link_id}").status_code == 204
    assert view(therapist, lid).status_code == 404
    assert learner.get(f"/learners/{lid}/sharing").json()["links"] == []
    assert ("share.leave",) in h.sql("SELECT action FROM audit_log")


def test_child_profile_needs_guardian_consent(h: Harness) -> None:
    guardian = signup(h, "guardian")
    kid = guardian.post("/learners", {"kind": "child", "displayName": "하늘", "guardianConsent": True}).json()["id"]
    teacher = signup(h, "therapist")
    r = redeem(teacher, new_code(guardian, kid))
    link_id = r.json()["id"]
    r = guardian.post(f"/learners/{kid}/links/{link_id}/approve", {"scopes": ["summary"]})
    assert r.status_code == 403 and r.json()["code"] == "CONSENT_REQUIRED" and r.json()["consent"] == "guardian_child"
    assert view(teacher, kid).status_code == 404
    assert guardian.get(f"/learners/{kid}/sharing").json()["learnerKind"] == "child"
    r = guardian.post(f"/learners/{kid}/links/{link_id}/approve", {"scopes": ["summary"], "guardianConsent": True})
    assert r.status_code == 200
    assert h.sql("SELECT guardian_consent FROM care_links")[0][0] == 1
    assert view(teacher, kid).json()["learner"]["displayName"] == "하늘"
    # Widening a child's scopes asks again; narrowing doesn't.
    r = guardian.patch(f"/learners/{kid}/links/{link_id}", {"scopes": ["summary", "sounds"]})
    assert r.status_code == 403 and r.json()["code"] == "CONSENT_REQUIRED"
    assert guardian.patch(f"/learners/{kid}/links/{link_id}", {"scopes": ["summary", "sounds"], "guardianConsent": True}).status_code == 200
    assert guardian.patch(f"/learners/{kid}/links/{link_id}", {"scopes": ["sounds"]}).status_code == 200
    detail = h.sql("SELECT detail FROM audit_log WHERE action = 'share.approve'")[0][0]
    assert json.loads(detail)["guardian_consent"] is True


def test_therapist_seats_follow_the_plan(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False)
    therapist = signup(h, "therapist")
    for _ in range(3):  # basic: 3 learners; a pending request holds a seat too
        learner = signup(h)
        assert redeem(therapist, new_code(learner, learner.learner_id())).status_code == 201
    fourth = signup(h)
    r = redeem(therapist, new_code(fourth, fourth.learner_id()))
    assert r.status_code == 403 and r.json()["code"] == "QUOTA_EXCEEDED" and r.json()["feature"] == "therapist.max_learners"
    assert r.json()["limit"] == 3
    # Leaving frees a seat; the fourth learner's code was not used up by the refusal.
    first = therapist.get("/shared").json()[0]["id"]
    assert therapist.delete(f"/shared/links/{first}").status_code == 204
    assert h.sql("SELECT count(*) FROM link_codes WHERE used_at IS NULL")[0][0] == 1
    # Guardians are not counted against therapist seats.
    family = signup(h, "guardian")
    for _ in range(4):
        learner = signup(h)
        assert redeem(family, new_code(learner, learner.learner_id())).status_code == 201


def test_beta_opens_seats_and_counts_would_block(h: Harness) -> None:
    therapist = signup(h, "therapist")
    for _ in range(4):
        learner = signup(h)
        assert redeem(therapist, new_code(learner, learner.learner_id())).status_code == 201
    rows = dict(h.sql("SELECT feature, n FROM entitlement_would_block"))
    assert rows == {"therapist.max_learners": 1}


def test_guardian_detail_is_locked_after_beta_summary_is_not(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False)
    learner = signup(h)
    lid = learner.learner_id()
    push(learner, lid, session("a"))
    family = signup(h, "guardian")
    link_up(learner, lid, family, ALL)
    body = view(family, lid).json()
    assert body["scopes"] == ["summary", "effort"] and body["locked"] == ["sounds", "sessions"]
    assert body["sounds"] is None and body["sessions"] is None and body["summary"]["sessions"] == 1
    # A therapist with the same grant is not gated per scope (only by seats).
    therapist = signup(h, "therapist")
    link_up(learner, lid, therapist, ALL)
    assert view(therapist, lid).json()["locked"] == []


@pytest.mark.parametrize("case", VECTORS["cases"], ids=[c["name"] for c in VECTORS["cases"]])
def test_shared_sounds_use_the_web_mastery_rule(h: Harness, case: dict[str, Any]) -> None:
    learner = signup(h)
    lid = learner.learner_id()
    sessions = deepcopy(case["sessions"])
    shift = now_ms() - HOUR - max(s["endedAt"] for s in sessions)
    for s in sessions:
        s["startedAt"] += shift
        s["endedAt"] += shift
        for t in s["trials"]:
            t["at"] += shift
    for k in range(0, len(sessions), 20):
        assert push(learner, lid, *sessions[k:k + 20]).status_code == 200
    therapist = signup(h, "therapist")
    link_up(learner, lid, therapist, ["sounds"])
    sounds = view(therapist, lid).json()["sounds"]
    expected = {pid: {**e, "shaky": e.get("shaky", False)} for pid, e in case["expected"].items()}
    _close(sounds["phonemes"], expected, VECTORS["tolerance"])
    assert sounds["listeningSessions"] == sum(1 for s in sessions if not s["unit"].startswith("lips"))


def test_derive_summary_and_confusions() -> None:
    base = 1_765_000_000_000  # 2025-12-06 (Sat) KST
    spans = [(base, base + 10 * MIN), (base + 2 * HOUR, base + 2 * HOUR + 50_000), (base + 2 * 86_400_000, base + 2 * 86_400_000 + 5 * MIN)]
    s = share_derive.summary(spans, base + 3 * 86_400_000)
    assert s["sessions"] == 3 and s["days"] == 2 and s["minutes"] == 11 + 5
    assert len(s["weeks"]) == 2 and sum(w["minutes"] for w in s["weeks"]) == s["minutes"]
    assert share_derive.summary([], base)["weeks"][0]["minutes"] == 0
    t = {"at": 0, "contrast": "x", "retest": False, "hinted": False, "ms": 1, "voice": "f1", "snr": None}
    sessions = [{"id": "c", "unit": "s-j-ch", "title": "t", "focus": "", "startedAt": 0, "endedAt": 1, "effort": None, "trials": [
        {**t, "options": ["사", "자"], "answer": "사", "picked": "자", "correct": False},
        {**t, "options": ["사", "자"], "answer": "자", "picked": "사", "correct": False},
        {**t, "options": ["사", "자"], "answer": "사", "picked": "자", "correct": False},
        {**t, "options": ["사", "자"], "answer": "사", "picked": "자", "correct": False, "retest": True},
    ]}]
    assert share_derive.confusions(sessions) == [{"pos": "첫소리", "a": "ㅅ", "b": "ㅈ", "ab": 2, "ba": 1, "n": 3}]
    assert share_derive.confusions([{**sessions[0], "unit": "lips:1"}]) == []  # seeing is not hearing
    assert share_derive.js_round(2.5) == 3


# ---- CSRF ------------------------------------------------------------------------------------------------------------------
def test_csrf_rules_for_cookie_sessions(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    r = learner.post(f"/learners/{lid}/link-codes", csrf=False)
    assert r.status_code == 403 and r.json()["code"] == "CSRF_FAILED"
    code = new_code(learner, lid)
    r = therapist.post("/shared/redeem", {"code": code, "name": "x"}, csrf=False)
    assert r.status_code == 403 and r.json()["reason"] == "token"
    r = therapist.post("/shared/redeem", {"code": code, "name": "x"}, origin="https://evil.example")
    assert r.status_code == 403 and r.json()["reason"] == "origin"
    r = therapist.request("POST", "/shared/redeem", content=json.dumps({"code": code, "name": "x"}).encode(),
                          headers={"Content-Type": "text/plain"})
    assert r.status_code == 403 and r.json()["reason"] == "content-type"
    link_id = redeem(therapist, code).json()["id"]  # the refused attempts didn't use the code up
    r = learner.post(f"/learners/{lid}/links/{link_id}/approve", {"scopes": ALL}, origin="https://evil.example")
    assert r.status_code == 403
    assert learner.post(f"/learners/{lid}/links/{link_id}/approve", {"scopes": ALL}).status_code == 200
    assert learner.delete(f"/learners/{lid}/links/{link_id}", csrf=False).status_code == 403
    assert therapist.delete(f"/shared/links/{link_id}", csrf=False).status_code == 403
    assert view(therapist, lid).status_code == 200  # still linked
    # Reads are safe methods; native Bearer clients are exempt from the token.
    assert therapist.get(f"/shared/{lid}", origin="https://evil.example").status_code == 200
    phone = User(h, email=learner.email, client_kind="android")
    phone.login()
    assert phone.delete(f"/learners/{lid}/links/{link_id}", origin="https://evil.example").status_code == 204


def test_unauthenticated(h: Harness, pair: tuple[User, str, User]) -> None:
    _, lid, _ = pair
    anon = User(h)
    assert anon.get("/shared").status_code == 401
    assert anon.get(f"/shared/{lid}").status_code == 401
    assert anon.post("/shared/redeem", {"code": "ABCDEFGH", "name": "x"}).status_code == 401


# ---- export, deletion ----------------------------------------------------------------------------------------------------
def test_export_lists_links_for_both_sides(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    link_up(learner, lid, therapist, ["summary", "effort"])
    new_code(learner, lid)
    data = learner.post("/me/export").json()
    me = data["learners"][0]
    assert [c["scopes"] for c in me["care_links"]] == [["summary", "effort"]]
    assert me["care_links"][0]["viewer_name"] == "박선영 · 언어재활사" and "viewer_name_enc" not in me["care_links"][0]
    assert len(me["link_codes"]) == 1 and "code_hash" not in me["link_codes"][0]
    assert data["shared_with_me"] == []
    theirs = therapist.post("/me/export").json()
    assert len(theirs["shared_with_me"]) == 1 and theirs["shared_with_me"][0]["my_name"] == "박선영 · 언어재활사"
    assert theirs["shared_with_me"][0]["learner_id"] == lid and theirs["learners"] == []


def _run_purge(h: Harness) -> list:
    from liplab_api.jobs.runner import run_due_jobs

    app = h.client.app

    async def run():
        return await run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=8))

    return h.call(run)


def test_deletion_cascades_and_a_pending_deletion_stops_sharing(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    link_up(learner, lid, therapist, ALL)
    # The learner asks to delete the account: sharing stops at once (grace period), and comes back with a restore.
    assert learner.delete("/me", {"password": PASSWORD}).status_code == 202
    assert view(therapist, lid).status_code == 404
    assert User(h, email=learner.email).request("POST", "/auth/restore", json={"email": learner.email, "password": PASSWORD}).status_code == 200
    assert view(therapist, lid).status_code == 200
    learner.login()

    # Deleting the viewer's account removes its links (FK cascade).
    assert therapist.delete("/me", {"password": PASSWORD}).status_code == 202
    assert [o for _, o in _run_purge(h)] == ["purged"]
    assert h.sql("SELECT count(*) FROM care_links")[0][0] == 0

    # Deleting the learner's account removes its links and codes too.
    other = signup(h, "therapist")
    link_up(learner, lid, other, ["summary"])
    new_code(learner, lid)
    assert learner.delete("/me", {"password": PASSWORD}).status_code == 202
    assert [o for _, o in _run_purge(h)] == ["purged"]
    assert h.sql("SELECT count(*) FROM care_links")[0][0] == 0
    assert h.sql("SELECT count(*) FROM link_codes")[0][0] == 0
    assert other.get("/shared").json() == []


def test_learner_delete_removes_its_links(h: Harness) -> None:
    guardian = signup(h, "guardian")
    kid = guardian.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True}).json()["id"]
    teacher = signup(h, "therapist")
    link_up(guardian, kid, teacher, ["summary"], guardianConsent=True)
    assert guardian.delete(f"/learners/{kid}").status_code == 204
    assert h.sql("SELECT count(*) FROM care_links")[0][0] == 0
    assert view(teacher, kid).status_code == 404


def test_audit_holds_ids_not_names_or_codes(h: Harness, pair: tuple[User, str, User]) -> None:
    learner, lid, therapist = pair
    code = new_code(learner, lid)
    link_id = redeem(therapist, code).json()["id"]
    learner.post(f"/learners/{lid}/links/{link_id}/approve", {"scopes": ALL})
    view(therapist, lid)
    dump = json.dumps(h.sql("SELECT action, target, detail FROM audit_log WHERE action LIKE 'share.%'"), ensure_ascii=False)
    assert code not in dump and "박선영" not in dump and "나" not in dump
    assert f"link:{link_id}" in dump
