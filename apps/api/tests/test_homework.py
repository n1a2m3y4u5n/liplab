"""Homework (decision 0010 addendum): a linked teacher or guardian assigns, the learner sees, declines or hides, progress
is counted on the server from the practice log and shown to the viewer only with the 'sessions' scope (security review
L2: with 'summary' alone, retargeting an item revealed what was practised unit by unit).
Isolation, validation, limits, audit, CSRF, export and deletion."""
from __future__ import annotations

import json
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import pytest

from conftest import PASSWORD, Harness, User
from liplab_api.modules.homework import targets
from liplab_api.modules.homework.models import Homework
from liplab_api.modules.homework.service import progress, today_kst
from liplab_api.modules.sharing.derive import kst_date
from test_practice_log import HOUR, MIN, now_ms, push, session
from test_sharing import ALL, _run_purge, link_up, new_code, redeem, signup

VECTORS = json.loads((Path(__file__).parent / "fixtures" / "homework_targets.json").read_text(encoding="utf-8"))
DAY_MS = 24 * HOUR


def iso(d: date) -> str:
    return d.isoformat()


def assign(v: User, lid: str, **over: Any) -> Any:
    today = today_kst()
    body: dict[str, Any] = {"target": "L3", "perWeek": 3, "dueOn": iso(today + timedelta(days=28))}
    body.update(over)
    return v.post(f"/shared/{lid}/homework", body)


def this_week_count(starts: list[int], since: date) -> int:
    """What 'this week' must be for sessions started at these times (robust to running near midnight or on a Monday)."""
    today = today_kst()
    monday = today - timedelta(days=today.weekday())
    return sum(1 for s in starts if max(monday, since) <= kst_date(s) <= today)


@pytest.fixture
def linked(h: Harness) -> tuple[User, str, User, list[int]]:
    """A learner with two 's-j-ch' sessions (L3) and one lipreading session in the last half hour, linked to a
    therapist who may see the sessions."""
    learner = signup(h)
    lid = learner.learner_id()
    t0 = now_ms() - 40 * MIN
    starts = [t0, t0 + 12 * MIN]
    assert push(
        learner, lid, session("a", start=starts[0]), session("b", start=starts[1], effort=None),
        session("c", start=t0 + 24 * MIN, unit="lips:closed", title="입술", focus="ㅁ·ㅂ"),
    ).status_code == 200
    therapist = signup(h, "therapist")
    link_up(learner, lid, therapist, ["sessions"])
    return learner, lid, therapist, starts


# ---- the flow --------------------------------------------------------------------------------------------------------
def test_assign_see_progress_on_both_sides(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, starts = linked
    today = today_kst()
    since = today - timedelta(days=10)
    r = assign(therapist, lid, startOn=iso(since), focus="ㅅ·ㅈ", note="저녁에 5분씩, 조용한 방에서 해 보세요.")
    assert r.status_code == 201, r.text
    hw = r.json()
    assert hw["target"] == "L3" and hw["perWeek"] == 3 and hw["state"] == "open" and hw["countable"] is True
    assert hw["focus"] == "ㅅ·ㅈ" and hw["note"].startswith("저녁에")
    assert hw["progressShared"] is True
    assert hw["progress"]["total"] == 2 and hw["progress"]["thisWeek"] == this_week_count(starts, since)
    assert hw["progress"]["lastAt"] == starts[1] + 10 * MIN
    assert "hidden" not in hw  # the learner's own screen choice is not the viewer's business

    # Sealed at rest with the learner's key: no plaintext in the row.
    focus_enc, note_enc = h.sql("SELECT focus_enc, note_enc FROM homework")[0]
    assert "저녁" not in note_enc and "ㅅ" not in focus_enc

    mine = learner.get(f"/learners/{lid}/homework").json()
    assert len(mine) == 1
    item = mine[0]
    assert item["fromName"] == "박선영 · 언어재활사" and item["fromRole"] == "therapist" and item["hidden"] is False
    assert item["note"] == hw["note"] and item["progress"] == hw["progress"]

    # A lipreading lesson counts its own sessions only.
    lips = assign(therapist, lid, target="lips:closed", startOn=iso(since)).json()
    assert lips["progress"]["total"] == 1

    # New practice shows up the next time anyone asks: nothing is stored.
    push(learner, lid, session("d", start=now_ms() - 11 * MIN))
    again = therapist.get(f"/shared/{lid}/homework").json()
    assert [x["progress"]["total"] for x in again] == [3, 1]


def test_summary_alone_shows_no_counts_whatever_the_target(h: Harness) -> None:
    """Security review L2: a 'summary' viewer knows when and how long, not what; per-target counts would tell them."""
    learner = signup(h)
    lid = learner.learner_id()
    t0 = now_ms() - 3 * HOUR
    assert push(learner, lid, session("a", start=t0), session("b", start=t0 + HOUR, unit="lips:closed", title="입술",
                                                                focus="ㅁ·ㅂ")).status_code == 200
    viewer = signup(h, "therapist")
    link_up(learner, lid, viewer, ["summary"])
    hw = assign(viewer, lid, target="L1").json()
    seen = []
    for target in ("L1", "L2", "L3", "lips:closed", "lips:round"):
        r = viewer.patch(f"/shared/{lid}/homework/{hw['id']}", {"target": target})
        assert r.status_code == 200, r.text
        seen.append((r.json()["progress"], r.json()["progressShared"]))
    assert seen == [(None, False)] * 5
    assert viewer.get(f"/shared/{lid}").json()["summary"]["sessions"] == 2  # the summary itself is still there
    mine = learner.get(f"/learners/{lid}/homework").json()[0]
    assert mine["progress"]["total"] == 0  # 'lips:round' is the target now; the learner always sees their own counts


def test_progress_needs_sessions(h: Harness) -> None:
    learner = signup(h)
    lid = learner.learner_id()
    push(learner, lid, session("a", start=now_ms() - 30 * MIN))
    therapist = signup(h, "therapist")
    link_id = link_up(learner, lid, therapist, ["sounds"])
    hw = assign(therapist, lid).json()
    assert hw["progress"] is None and hw["progressShared"] is False and hw["state"] == "open"
    assert learner.get(f"/learners/{lid}/homework").json()[0]["progress"] is not None  # the learner always sees it
    # Granting 'sessions' opens the counts on the next request; taking it back closes them again.
    assert learner.patch(f"/learners/{lid}/links/{link_id}", {"scopes": ["sounds", "sessions"]}).status_code == 200
    assert therapist.get(f"/shared/{lid}/homework").json()[0]["progress"] is not None
    assert learner.patch(f"/learners/{lid}/links/{link_id}", {"scopes": ["sounds"]}).status_code == 200
    assert therapist.get(f"/shared/{lid}/homework").json()[0]["progress"] is None


def test_guardians_assign_too_and_locked_scopes_hide_counts(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False)
    learner = signup(h)
    lid = learner.learner_id()
    family = signup(h, "guardian")
    link_up(learner, lid, family, ["sessions"])  # 'sessions' is behind guardian.detail after the beta
    hw = assign(family, lid, target="L4")
    assert hw.status_code == 201, hw.text
    assert hw.json()["progress"] is None and hw.json()["progressShared"] is False
    assert learner.get(f"/learners/{lid}/homework").json()[0]["fromRole"] == "guardian"
    # Assigning is free on the basic plan: nothing was refused and nothing counted as would-block for homework.
    assert not [f for (f,) in h.sql("SELECT feature FROM entitlement_would_block") if f.startswith("homework")]


def test_uncountable_targets_have_no_progress(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    for target in ("S3", "pack:hospital", "L6"):
        hw = assign(therapist, lid, target=target).json()
        assert hw["countable"] is False and hw["progress"] is None and hw["progressShared"] is True
    assert all(x["progress"] is None for x in learner.get(f"/learners/{lid}/homework").json())


# ---- learner control -------------------------------------------------------------------------------------------------
def test_learner_declines_and_hides(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    hid = assign(therapist, lid).json()["id"]
    r = learner.patch(f"/learners/{lid}/homework/{hid}", {"declined": True})
    assert r.status_code == 200 and r.json()["state"] == "declined"
    assert therapist.get(f"/shared/{lid}/homework").json()[0]["state"] == "declined"
    assert learner.patch(f"/learners/{lid}/homework/{hid}", {"declined": False}).json()["state"] == "open"
    # Hiding changes only the learner's screens.
    r = learner.patch(f"/learners/{lid}/homework/{hid}", {"hidden": True})
    assert r.status_code == 200 and r.json()["hidden"] is True and r.json()["state"] == "open"
    seen = therapist.get(f"/shared/{lid}/homework").json()[0]
    assert seen["state"] == "open" and "hidden" not in seen
    assert learner.patch(f"/learners/{lid}/homework/{hid}", {}).status_code == 422
    assert learner.patch(f"/learners/{lid}/homework/{hid}", {"declined": "yes"}).status_code == 422
    # The viewer can't use the learner's routes, the learner can't edit the assignment.
    assert therapist.patch(f"/learners/{lid}/homework/{hid}", {"hidden": True}).status_code == 404
    assert learner.patch(f"/shared/{lid}/homework/{hid}", {"perWeek": 1}).status_code == 404


def test_cutting_the_link_removes_its_homework(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    hid = assign(therapist, lid).json()["id"]
    link_id = learner.get(f"/learners/{lid}/sharing").json()["links"][0]["id"]
    assert learner.delete(f"/learners/{lid}/links/{link_id}").status_code == 204
    assert learner.get(f"/learners/{lid}/homework").json() == []
    assert therapist.get(f"/shared/{lid}/homework").status_code == 404
    assert therapist.patch(f"/shared/{lid}/homework/{hid}", {"perWeek": 2}).status_code == 404
    assert h.sql("SELECT count(*) FROM homework")[0][0] == 0


# ---- viewer edits ----------------------------------------------------------------------------------------------------
def test_edit_and_delete(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    today = today_kst()
    hw = assign(therapist, lid, focus="ㅅ·ㅈ", note="메모").json()
    url = f"/shared/{lid}/homework/{hw['id']}"
    r = therapist.patch(url, {"perWeek": 5, "note": None, "target": "L2"})
    assert r.status_code == 200, r.text
    assert r.json()["perWeek"] == 5 and r.json()["note"] is None and r.json()["focus"] == "ㅅ·ㅈ" and r.json()["target"] == "L2"
    # Moving the start into the future makes it upcoming; moving the due date into the past ends it.
    assert therapist.patch(url, {"startOn": iso(today + timedelta(days=3)), "dueOn": iso(today + timedelta(days=9))}).json()["state"] == "upcoming"
    assert therapist.patch(url, {"startOn": iso(today - timedelta(days=9)), "dueOn": iso(today - timedelta(days=1))}).json()["state"] == "ended"
    for bad in ({}, {"perWeek": None}, {"target": "L9"}, {"dueOn": iso(today - timedelta(days=30))}, {"color": "red"}):
        assert therapist.patch(url, bad).status_code == 422, bad
    assert learner.get(f"/learners/{lid}/homework").json()[0]["perWeek"] == 5
    assert therapist.delete(url).status_code == 204
    assert therapist.delete(url).status_code == 404
    assert learner.get(f"/learners/{lid}/homework").json() == []


def test_validation(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    _, lid, therapist, _ = linked
    today = today_kst()
    bad: list[dict[str, Any]] = [
        {"target": "L9"}, {"target": "lips:nose"}, {"target": "pack:moon"}, {"target": "s-j-ch"},
        {"perWeek": 0}, {"perWeek": 8}, {"perWeek": "3"},
        {"dueOn": iso(today - timedelta(days=1))},
        {"startOn": iso(today + timedelta(days=5)), "dueOn": iso(today + timedelta(days=4))},
        {"dueOn": iso(today + timedelta(days=200))},
        {"note": "가" * 201}, {"focus": "가" * 21}, {"note": ""}, {"extra": 1},
    ]
    for over in bad:
        assert assign(therapist, lid, **over).status_code == 422, over
    assert therapist.post(f"/shared/{lid}/homework", {"target": "L3", "perWeek": 3}).status_code == 422  # no due date
    ok = assign(therapist, lid, startOn=iso(today + timedelta(days=2)))
    assert ok.status_code == 201 and ok.json()["state"] == "upcoming"


def test_open_items_per_link_are_capped(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    ids = [assign(therapist, lid).json()["id"] for _ in range(12)]
    r = assign(therapist, lid)
    assert r.status_code == 409 and r.json()["code"] == "HOMEWORK_LIMIT"
    learner.patch(f"/learners/{lid}/homework/{ids[0]}", {"declined": True})  # declined items don't hold a place
    assert assign(therapist, lid).status_code == 201


# ---- isolation, auth -------------------------------------------------------------------------------------------------
def test_isolation(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    hid = assign(therapist, lid, note="첫 선생님 메모").json()["id"]
    # A second teacher linked to the same learner sees and touches only their own items.
    other = signup(h, "therapist")
    link_up(learner, lid, other, ALL)
    assert other.get(f"/shared/{lid}/homework").json() == []
    assert other.patch(f"/shared/{lid}/homework/{hid}", {"perWeek": 1}).status_code == 404
    assert other.delete(f"/shared/{lid}/homework/{hid}").status_code == 404
    # Someone with no link, a pending request, or another learner's id: 404.
    stranger = signup(h, "therapist")
    assert stranger.get(f"/shared/{lid}/homework").status_code == 404
    assert assign(stranger, lid).status_code == 404
    other_learner = signup(h)
    olid = other_learner.learner_id()
    assert redeem(stranger, new_code(other_learner, olid)).status_code == 201  # pending only
    assert assign(stranger, olid).status_code == 404
    assert therapist.get(f"/shared/{olid}/homework").status_code == 404
    assert therapist.patch(f"/shared/{olid}/homework/{hid}", {"perWeek": 1}).status_code == 404
    # Learner routes are owner-only; another learner can't reach this one's homework.
    assert other_learner.get(f"/learners/{lid}/homework").status_code == 404
    assert other_learner.patch(f"/learners/{olid}/homework/{hid}", {"hidden": True}).status_code == 404
    assert therapist.get(f"/learners/{lid}/homework").status_code == 404
    assert len(learner.get(f"/learners/{lid}/homework").json()) == 1


def test_a_pending_deletion_stops_homework(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    assign(therapist, lid)
    assert learner.delete("/me", {"password": PASSWORD}).status_code == 202
    assert therapist.get(f"/shared/{lid}/homework").status_code == 404
    assert assign(therapist, lid).status_code == 404


def test_csrf_and_auth(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    today = today_kst()
    body = {"target": "L3", "perWeek": 2, "dueOn": iso(today + timedelta(days=7))}
    r = therapist.post(f"/shared/{lid}/homework", body, csrf=False)
    assert r.status_code == 403 and r.json()["code"] == "CSRF_FAILED"
    assert therapist.post(f"/shared/{lid}/homework", body, origin="https://evil.example").status_code == 403
    hid = therapist.post(f"/shared/{lid}/homework", body).json()["id"]
    assert therapist.delete(f"/shared/{lid}/homework/{hid}", csrf=False).status_code == 403
    assert learner.patch(f"/learners/{lid}/homework/{hid}", {"hidden": True}, csrf=False).status_code == 403
    anon = User(h)
    assert anon.get(f"/shared/{lid}/homework").status_code == 401
    assert anon.get(f"/learners/{lid}/homework").status_code == 401
    assert h.sql("SELECT count(*) FROM homework")[0][0] == 1


def test_audit_every_change_without_the_text(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    hw = assign(therapist, lid, note="비밀메모7731", focus="ㅅ·ㅈ").json()
    url = f"/shared/{lid}/homework/{hw['id']}"
    therapist.patch(url, {"note": "새메모8842", "perWeek": 2})
    learner.patch(f"/learners/{lid}/homework/{hw['id']}", {"hidden": True})
    therapist.delete(url)
    rows = h.sql("SELECT action, target, detail FROM audit_log WHERE action LIKE 'homework.%' ORDER BY ts")
    assert [r[0] for r in rows] == ["homework.create", "homework.update", "homework.learner_update", "homework.delete"]
    assert json.loads(rows[1][2])["fields"] == ["note", "per_week"]
    dump = json.dumps(rows, ensure_ascii=False)
    assert "비밀메모" not in dump and "새메모" not in dump and "ㅅ·ㅈ" not in dump
    assert all(r[1] == f"homework:{hw['id']}" for r in rows)


# ---- export, deletion ------------------------------------------------------------------------------------------------
def test_export_both_sides(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    assign(therapist, lid, note="하루 5분", focus="ㅅ·ㅈ")
    mine = learner.post("/me/export").json()["learners"][0]["homework"]
    assert len(mine) == 1 and mine[0]["note"] == "하루 5분" and mine[0]["focus"] == "ㅅ·ㅈ" and mine[0]["target"] == "L3"
    assert not any(k.endswith("_enc") for k in mine[0])
    given = therapist.post("/me/export").json()["shared_with_me"][0]["homework_given"]
    assert len(given) == 1 and given[0]["note"] == "하루 5분"


def test_deletion_removes_homework(h: Harness, linked: tuple[User, str, User, list[int]]) -> None:
    learner, lid, therapist, _ = linked
    assign(therapist, lid)
    # The viewer's account goes: its links and their homework go with it.
    assert therapist.delete("/me", {"password": PASSWORD}).status_code == 202
    assert [o for _, o in _run_purge(h)] == ["purged"]
    assert h.sql("SELECT count(*) FROM homework")[0][0] == 0
    # The learner's account goes: the same.
    other = signup(h, "therapist")
    link_up(learner, lid, other, ["summary"])
    assign(other, lid)
    assert learner.delete("/me", {"password": PASSWORD}).status_code == 202
    assert [o for _, o in _run_purge(h)] == ["purged"]
    assert h.sql("SELECT count(*) FROM homework")[0][0] == 0


def test_deleting_a_child_profile_removes_its_homework(h: Harness) -> None:
    guardian = signup(h, "guardian")
    kid = guardian.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True}).json()["id"]
    teacher = signup(h, "therapist")
    link_up(guardian, kid, teacher, ["summary"], guardianConsent=True)
    assert assign(teacher, kid).status_code == 201
    assert len(guardian.get(f"/learners/{kid}/homework").json()) == 1  # the guardian sees the child's homework
    assert guardian.delete(f"/learners/{kid}").status_code == 204
    assert h.sql("SELECT count(*) FROM homework")[0][0] == 0


# ---- pure rules ------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("case", VECTORS["cases"], ids=[f"{c[0]}~{c[1]}" for c in VECTORS["cases"]])
def test_target_matching_vectors(case: list[Any]) -> None:
    target, unit, expected = case
    assert targets.matches(target, unit) is expected


def test_countable_vectors_and_catalog() -> None:
    for target, expected in VECTORS["countable"].items():
        assert targets.is_target(target), target
        assert targets.countable(target) is expected, target
    assert not targets.is_target("L8") and not targets.is_target("lips:") and not targets.is_target("pack:")


def test_progress_windows() -> None:
    """Counted between start and due (Korean days); 'this week' runs from Monday (or the start) to today."""
    wed = date(2026, 12, 9)  # a Wednesday
    hw = Homework(id=uuid.uuid4(), target="L3", per_week=3, start_on=date(2026, 12, 1), due_on=date(2026, 12, 20))

    def at(d: date, hour: int = 10) -> int:  # 10:00 KST on that day, epoch ms
        return int((date.fromordinal(d.toordinal()) - date(1970, 1, 1)).days * DAY_MS + (hour - 9) * HOUR)

    s = [
        {"unit": "s-j-ch", "startedAt": at(date(2026, 11, 30)), "endedAt": at(date(2026, 11, 30)) + MIN},  # before start
        {"unit": "s-j-ch", "startedAt": at(date(2026, 12, 2)), "endedAt": at(date(2026, 12, 2)) + MIN},  # last week
        {"unit": "finals", "startedAt": at(date(2026, 12, 7)), "endedAt": at(date(2026, 12, 7)) + MIN},  # Monday
        {"unit": "s-j-ch", "startedAt": at(date(2026, 12, 9), 0), "endedAt": at(date(2026, 12, 9), 0) + MIN},  # 00:00 KST today
        {"unit": "vowels", "startedAt": at(date(2026, 12, 8)), "endedAt": at(date(2026, 12, 8)) + MIN},  # other unit
    ]
    p = progress(hw, s, wed)
    assert p is not None and (p.total, p.this_week) == (3, 2)
    assert p.last_at == s[3]["endedAt"]
    # The day before the due date window closes: sessions after due don't count.
    hw.due_on = date(2026, 12, 7)
    p = progress(hw, s, wed)
    assert p is not None and (p.total, p.this_week) == (2, 1)
    # Not countable: no made-up zero.
    hw.target = "S3"
    assert progress(hw, s, wed) is None
