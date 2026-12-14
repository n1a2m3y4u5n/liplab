"""Training loop: plan → next item → server-scored attempts with the hint ladder → retests → finish."""
from __future__ import annotations

import asyncio
import itertools
import uuid
from typing import Any

import httpx

from conftest import ORIGIN, Harness, User

_ids = itertools.count()


def cid() -> str:
    return f"att-{uuid.uuid4().hex[:12]}-{next(_ids)}"


def answer_for(h: Harness, cur: dict[str, Any]) -> str:
    pack = h.client.app.state.content
    item = pack.items[cur["itemId"]]
    if cur["task"] == "ax":
        comp = cur["audio"]["comparison"].split("@")[0]
        return "same" if pack.items[comp].target == item.target else "different"
    return item.target


def wrong_for(h: Harness, cur: dict[str, Any]) -> str:
    right = answer_for(h, cur)
    return next(o for o in cur["options"] if o != right)


def start(u: User, lid: str, **body: Any) -> dict[str, Any]:
    r = u.post(f"/learners/{lid}/sessions", body)
    assert r.status_code == 201, r.text
    return r.json()


def nxt(u: User, lid: str, sid: str) -> dict[str, Any]:
    r = u.get(f"/learners/{lid}/sessions/{sid}/next")
    assert r.status_code == 200, r.text
    return r.json()


def attempt(u: User, lid: str, sid: str, cur: dict[str, Any], response: str | None = None, kind: str = "answer",
            client_id: str | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {"clientAttemptId": client_id or cid(), "itemKey": cur["itemKey"], "kind": kind, "rtMs": 1400}
    if response is not None:
        body["response"] = response
    r = u.post(f"/learners/{lid}/sessions/{sid}/attempts", body)
    assert r.status_code == 200, r.text
    return r.json()


def test_plan_follows_band(user: User) -> None:
    lid = user.learner_id()
    s = start(user, lid)
    plan = s["plan"]
    assert s["status"] == "active" and s["kind"] == "daily"
    assert plan["band"] == 2 and plan["task"] == "identify" and plan["knob"] == "choices" and plan["condition"] == "quiet"
    assert set(plan["sets"]) == {"vowel.a-i-u", "vowel.eo-o", "vowel.eu-u", "cons.s-j-ch"}  # level ≤ 3, band 2
    assert plan["plannedSeconds"] == 600 and plan["lips"] is True and plan["autoText"] is False
    cur = nxt(user, lid, s["id"])
    item = user.h.client.app.state.content.items[cur["itemId"]]
    assert cur["step"] == "SOUND" and len(cur["options"]) == min(3, len(item.options)) and "reveal" not in cur
    assert item.target in cur["options"]
    assert cur["audio"]["synthetic"] is True and cur["audio"]["speaker"] in ("f1", "m1", "f2", "m2")
    assert nxt(user, lid, s["id"])["itemKey"] == cur["itemKey"]  # stable until answered


def test_band_zero_starts_with_ax(user: User) -> None:
    lid = user.learner_id()
    user.grant("health_data", lid)
    user.put(f"/learners/{lid}/hearing-profile", {"comm": "sign"})
    s = start(user, lid)
    assert s["plan"]["band"] == 0 and s["plan"]["task"] == "ax" and s["plan"]["knob"] == "ax" and s["plan"]["autoText"] is True
    cur = nxt(user, lid, s["id"])
    assert cur["options"] == ["same", "different"] and cur["audio"]["comparison"]
    res = attempt(user, lid, s["id"], cur, answer_for(user.h, cur))
    assert res["correct"] is True and res["staircase"]["trackKey"] == "ax.level"


def test_one_active_session_and_stale_takeover(h: Harness, user: User) -> None:
    lid = user.learner_id()
    s = start(user, lid)
    r = user.post(f"/learners/{lid}/sessions", {})
    assert r.status_code == 409 and r.json()["code"] == "SESSION_ACTIVE" and r.json()["sessionId"] == s["id"]
    assert user.get(f"/learners/{lid}/sessions/active").json()["id"] == s["id"]
    h.exec("UPDATE training_sessions SET last_activity_at = '2000-01-01 00:00:00.000000'")
    s2 = start(user, lid)
    assert s2["id"] != s["id"]
    states = dict(h.sql("SELECT id, status FROM training_sessions"))
    assert sorted(states.values()) == ["abandoned", "active"]


def test_concurrent_starts_yield_one_session(h: Harness, user: User) -> None:
    lid = user.learner_id()
    app = h.client.app

    async def race() -> list[int]:
        transport = httpx.ASGITransport(app=app)
        headers = {"Origin": ORIGIN, "X-CSRF-Token": user.csrf}
        async with httpx.AsyncClient(transport=transport, base_url="https://testserver", cookies=user.jar, headers=headers) as ac:
            rs = await asyncio.gather(*(ac.post(f"/api/v1/learners/{lid}/sessions", json={}) for _ in range(5)))
        return sorted(r.status_code for r in rs)

    assert h.call(race) == [201, 409, 409, 409, 409]
    assert h.sql("SELECT count(*) FROM training_sessions WHERE status = 'active'")[0][0] == 1


def test_first_try_hint_ladder_retest_and_review_card(h: Harness, user: User) -> None:
    lid = user.learner_id()
    sid = start(user, lid)["id"]

    cur = nxt(user, lid, sid)
    res = attempt(user, lid, sid, cur, answer_for(h, cur))
    assert res["correct"] is True and res["itemDone"] and res["credit"] == 1.0 and res["nextStep"] == "DONE"
    assert res["skill"]["n"] == 1 and res["staircase"]["trackKey"] == "identify.choices"

    # Miss → SOUND_TEXT → miss → lip hint (review card) → correct → RETEST. The intro block keeps the same set, whose
    # estimate is now high, so hints wait behind the '도움 보기' button instead of opening by themselves.
    cur = nxt(user, lid, sid)
    miss_item = cur["itemId"]
    res = attempt(user, lid, sid, cur, wrong_for(h, cur))
    assert res["correct"] is False and res["nextStep"] == "SOUND_TEXT" and not res["itemDone"]
    assert res["hint"]["mode"] == "button" and res["hint"]["autoOpen"] is False and res["reviewCard"] is False
    cur = nxt(user, lid, sid)
    assert cur["step"] == "SOUND_TEXT" and cur["itemId"] == miss_item and cur["reveal"]["answer"] == answer_for(h, cur)
    res = attempt(user, lid, sid, cur, wrong_for(h, cur))
    assert res["nextStep"] in ("SOUND_LIPS", "REVEAL") and res["reviewCard"] is True
    cur = nxt(user, lid, sid)
    if cur["step"] == "REVEAL":
        res = attempt(user, lid, sid, cur, kind="confirm")
    else:
        res = attempt(user, lid, sid, cur, answer_for(h, cur))
    assert res["nextStep"] == "RETEST" and res["itemDone"] and res["credit"] is None
    assert h.sql("SELECT count(*) FROM srs_cards")[0][0] == 1

    # Two other items, then the sound-only retest of the same sound (another item or talker).
    seen = []
    for _ in range(3):
        cur = nxt(user, lid, sid)
        seen.append(cur)
        if cur["isRetest"]:
            break
        attempt(user, lid, sid, cur, answer_for(h, cur))
    retest = seen[-1]
    assert retest["isRetest"] and retest["step"] == "RETEST" and "reveal" not in retest and len(seen) == 3
    miss_unit = h.client.app.state.content.items[miss_item].unit
    assert h.client.app.state.content.items[retest["itemId"]].unit == miss_unit
    res = attempt(user, lid, sid, retest, answer_for(h, retest))
    assert res["credit"] == 0.5 and res["itemDone"]
    assert res["skill"]["hinted"] is True


def test_attempts_are_idempotent_and_checked(h: Harness, user: User) -> None:
    lid = user.learner_id()
    sid = start(user, lid)["id"]
    cur = nxt(user, lid, sid)
    key = cid()
    first = attempt(user, lid, sid, cur, answer_for(h, cur), client_id=key)
    again = attempt(user, lid, sid, cur, answer_for(h, cur), client_id=key)
    assert again["replayed"] is True and again["attemptId"] == first["attemptId"]
    assert h.sql("SELECT count(*) FROM attempts")[0][0] == 1

    cur = nxt(user, lid, sid)
    r = user.post(f"/learners/{lid}/sessions/{sid}/attempts", {"clientAttemptId": cid(), "itemKey": "made-up", "response": "x"})
    assert r.status_code == 409 and r.json()["code"] == "ITEM_MISMATCH"
    r = user.post(f"/learners/{lid}/sessions/{sid}/attempts", {"clientAttemptId": cid(), "itemKey": cur["itemKey"], "response": "없음"})
    assert r.status_code == 422
    r = user.post(f"/learners/{lid}/sessions/{sid}/attempts", {"clientAttemptId": cid(), "itemKey": cur["itemKey"], "kind": "confirm"})
    assert r.status_code == 422
    # The client never decides correctness: there is no field for it.
    r = user.post(f"/learners/{lid}/sessions/{sid}/attempts",
                  {"clientAttemptId": cid(), "itemKey": cur["itemKey"], "response": wrong_for(h, cur), "correct": True})
    assert r.status_code == 422


def test_full_session_finish_and_progress(h: Harness, user: User) -> None:
    lid = user.learner_id()
    sid = start(user, lid)["id"]
    for i in range(14):
        cur = nxt(user, lid, sid)
        if cur["step"] == "REVEAL":
            attempt(user, lid, sid, cur, kind="confirm")
        elif i % 4 == 3 and cur["step"] == "SOUND":
            attempt(user, lid, sid, cur, kind="ask_hint")
        else:
            attempt(user, lid, sid, cur, answer_for(h, cur))
    r = user.post(f"/learners/{lid}/sessions/{sid}/finish", {"effort": 4})
    assert r.status_code == 200, r.text
    out = r.json()
    summary = out["summary"]
    assert out["status"] == "done" and summary["firstTry"]["total"] >= 10 and 0 < summary["accuracy"] <= 1
    assert sum(s["total"] for s in summary["bySet"]) == summary["firstTry"]["total"]
    assert set(out["nextSession"]) == {"targetP", "lengthFactor", "snrOffsetDb"}
    assert user.post(f"/learners/{lid}/sessions/{sid}/finish", {}).json()["status"] == "done"  # idempotent
    r = user.get(f"/learners/{lid}/sessions/{sid}/next")
    assert r.status_code == 409 and r.json()["code"] == "SESSION_NOT_ACTIVE"

    page = user.get(f"/learners/{lid}/sessions?limit=1").json()
    assert page["items"][0]["id"] == sid and page["items"][0]["summary"]["items"] == summary["items"]
    prog = user.get(f"/learners/{lid}/progress").json()
    assert prog["skills"] and all(s["skillKey"].startswith("identify.") for s in prog["skills"])
    assert prog["stages"]["identify"]["skills"] >= 1
    assert any(t["trackKey"] == "identify.choices" for t in prog["staircases"])
    assert user.get(f"/learners/{lid}/sessions/active").status_code == 404
    start(user, lid)  # a new session can begin once the last one finished


def test_free_practice_noise_snr_track(h: Harness, user: User) -> None:
    lid = user.learner_id()
    s = start(user, lid, kind="free", sets=["cons.s-j-ch"], task="identify", condition="noise")
    assert s["plan"]["knob"] == "snr" and s["plan"]["noiseTypes"] == ["ssn", "babble"]
    cur = nxt(user, lid, s["id"])
    assert cur["setId"] == "cons.s-j-ch" and cur["condition"]["snrDb"] is not None and cur["condition"]["noise"] == "ssn"
    level0 = cur["condition"]["snrDb"]
    res = attempt(user, lid, s["id"], cur, answer_for(h, cur))
    assert res["staircase"]["trackKey"] == "identify.snr" and res["staircase"]["level"] == level0 - 1.0
    r = user.post(f"/learners/{lid}/sessions", {"kind": "daily", "sets": ["cons.s-j-ch"]})
    assert r.status_code == 422  # daily sessions are planned by the engine


def test_review_answer_reschedules(h: Harness, user: User) -> None:
    lid = user.learner_id()
    sid = start(user, lid)["id"]
    cur = nxt(user, lid, sid)
    attempt(user, lid, sid, cur, wrong_for(h, cur))
    cur = nxt(user, lid, sid)
    res = attempt(user, lid, sid, cur, wrong_for(h, cur))
    assert res["reviewCard"] is True
    (card_key, item_id) = h.sql("SELECT card_key, item_id FROM srs_cards")[0]
    h.exec("UPDATE srs_cards SET due_at = '2000-01-01 00:00:00.000000'")
    due = user.get(f"/learners/{lid}/review/due").json()
    assert [c["cardKey"] for c in due["cards"]] == [card_key] and due["remainingToday"] == due["dailyCap"] == 20
    target = h.client.app.state.content.items[item_id].target
    body = {"clientAttemptId": cid(), "cardKey": card_key, "response": target, "replays": 0, "rtMs": 900}
    r = user.post(f"/learners/{lid}/review/answer", body)
    assert r.status_code == 200, r.text
    assert r.json()["correct"] is True and r.json()["grade"] in ("good", "hard") and r.json()["intervalDays"] > 0
    assert user.post(f"/learners/{lid}/review/answer", body).json()["replayed"] is True
    after = user.get(f"/learners/{lid}/review/due").json()
    assert after["cards"] == [] and after["remainingToday"] == 19
