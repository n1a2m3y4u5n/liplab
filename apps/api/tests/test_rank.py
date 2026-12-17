"""랭킹전(작업 RANK): 한 판 올리기 검사, 부정 기록 거부, 주 경계(월요일 00:00 KST), 리그 승급(내려가지 않음),
별명·익명 이름(이름·이메일 노출 없음), 내보내기·계정 삭제."""
from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest

from conftest import PASSWORD, Harness, User
from liplab_api.ids import KST, utcnow
from liplab_api.jobs.runner import run_due_jobs
from liplab_api.modules.rank import rules
from liplab_api.modules.rank import service as rank_service

# 2026-12-16(수) 12:00 KST — 그 주 월요일은 12-14
WED = datetime(2026, 12, 16, 12, 0, tzinfo=KST)


class Clock:
    def __init__(self, at: datetime) -> None:
        self.at = at.astimezone(UTC)

    def __call__(self) -> datetime:
        return self.at

    def set(self, at: datetime) -> None:
        self.at = at.astimezone(UTC)


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    c = Clock(WED)
    monkeypatch.setattr(rank_service, "utcnow", c)
    return c


def _user(h: Harness, name: str | None = None) -> User:
    u = User(h)
    extra = {"displayName": name} if name else {}
    assert u.signup(**extra).status_code == 201
    return u


def _lip(score: int, n: int | None = None) -> list[str]:
    return [f"game-rk-w01-{i % 40 + 1:02d}" for i in range(n if n is not None else max(score, 1) + 3)]


def _round(clock: Clock, game: str = "lipread", score: int = 10, **over: Any) -> dict:
    body: dict[str, Any] = {
        "game": game,
        "roundId": uuid.uuid4().hex,
        "score": score,
        "timeSec": 60,
        "items": _lip(score),
        "playedAt": int(clock().timestamp() * 1000) - 1000,
    }
    if game == "riddle":
        body.update(timeSec=80.5, items=[f"rd-{i}" for i in range(20)])
    elif game == "route":
        body.update(timeSec=45.2, items=[f"rt-{i}" for i in range(8)])
    elif game == "twenty":
        body.update(timeSec=70.0, items=[f"tw-{i}" for i in range(5)])
    body.update(over)
    return body


def _play(u: User, clock: Clock, game: str = "lipread", score: int = 10, **over: Any) -> dict:
    r = u.post("/rank/rounds", _round(clock, game, score, **over))
    assert r.status_code == 201, r.text
    return r.json()


# ---- 규칙 -----------------------------------------------------------------------------------------------------------
def test_week_rules() -> None:
    assert rules.week_start(datetime(2026, 12, 13, 23, 59, 59, tzinfo=KST)) == date(2026, 12, 7)  # 일요일 밤
    assert rules.week_start(datetime(2026, 12, 14, 0, 0, tzinfo=KST)) == date(2026, 12, 14)  # 월요일 0시
    assert rules.week_start(datetime(2026, 12, 13, 15, 0, tzinfo=UTC)) == date(2026, 12, 14)  # UTC 일요일 15시 = KST 월요일 0시
    assert rules.week_label(date(2026, 12, 14)) == "12월 셋째 주"
    assert rules.week_label(date(2026, 12, 28)) == "12월 다섯째 주"
    assert rules.week_label(date(2026, 11, 30)) == "12월 첫째 주"  # 목요일(12-03)이 든 달
    assert rules.days_left(datetime(2026, 12, 14, 9, tzinfo=KST)) == 7
    assert rules.days_left(datetime(2026, 12, 20, 23, tzinfo=KST)) == 1
    assert [rules.promote_count(n, 1) for n in (0, 1, 2, 3, 4, 9, 10, 30)] == [0, 0, 1, 1, 2, 4, 5, 5]
    assert rules.promote_count(30, 5) == 0  # 별빛은 맨 위
    assert rules.clean_nick("  맑은   파도 12 ") == "맑은 파도 12"
    for bad in ("", "   ", "가" * 15, "me@mail.com", "010-1234-5678", "01012345678", "익명 구름 37", "http://x", "<b>"):
        assert rules.clean_nick(bad) is None, bad
    assert rules.anon_name(uuid.uuid4()).startswith("익명 ")


def test_anon_name_is_stable_and_hides_the_id() -> None:
    uid = uuid.uuid4()
    assert rules.anon_name(uid) == rules.anon_name(uid)
    assert uid.hex[:6] not in rules.anon_name(uid)


# ---- 올리기 ---------------------------------------------------------------------------------------------------------
def test_login_required(h: Harness, clock: Clock) -> None:
    anon = User(h)
    assert anon.post("/rank/rounds", _round(clock)).status_code == 401
    assert anon.get("/rank/board").status_code == 401
    assert anon.get("/rank/me").status_code == 401


def test_submit_and_board(h: Harness, clock: Clock) -> None:
    a = _user(h, "김비밀")
    out = _play(a, clock, score=12)
    assert out["counted"] and out["newBest"] and out["rank"] == 1 and out["league"] == "새싹 리그"
    assert out["weekStart"] == "2026-12-14" and out["bestScore"] == 12
    out = _play(a, clock, score=9)
    assert not out["newBest"] and out["bestScore"] == 12  # 최고 기록 기준
    b = a.get("/rank/board").json()
    assert b["week"] == {"start": "2026-12-14", "label": "12월 셋째 주", "daysLeft": 5}
    assert b["league"] == "새싹 리그" and b["tier"] == 1 and b["size"] == 1 and b["promote"] == 0 and b["played"]
    assert b["top"] == [{"rank": 1, "name": "나", "score": 12, "timeSec": 60.0, "me": True}]
    assert b["me"]["rank"] == 1


def test_two_people_see_each_other_without_names(h: Harness, clock: Clock) -> None:
    a = _user(h, "김비밀")
    b = _user(h, "박숨김")
    _play(a, clock, score=12)
    _play(b, clock, score=15)
    # a 는 별명을 켬, b 는 안 켬
    assert a.put("/rank/me", {"nick": "맑은 파도 12", "show": {"lipread": True}}).status_code == 200
    seen_by_b = b.get("/rank/board").json()
    assert [(r["rank"], r["name"], r["me"]) for r in seen_by_b["top"]] == [(1, "나", True), (2, "맑은 파도 12", False)]
    assert seen_by_b["promote"] == 1 and seen_by_b["size"] == 2
    seen_by_a = a.get("/rank/board").json()
    other = seen_by_a["top"][0]
    assert other["name"].startswith("익명 ") and not other["me"]
    assert seen_by_a["me"] == {"rank": 2, "name": "맑은 파도 12", "score": 12, "timeSec": 60.0, "me": True}
    text = seen_by_a.__repr__() + seen_by_b.__repr__() + a.get("/rank/hall-of-fame").text
    for secret in ("김비밀", "박숨김", a.email, b.email, a.user_id, b.user_id):
        assert secret not in text
    # 경기마다 따로: 스무고개에서는 a 별명이 안 보인다
    _play(a, clock, "twenty", 9)
    _play(b, clock, "twenty", 7)
    tw = b.get("/rank/board?game=twenty").json()
    assert [r["score"] for r in tw["top"]] == [7, 9]  # 적게 물을수록 위
    assert tw["top"][1]["name"].startswith("익명 ")


def test_rejects_impossible_rounds(h: Harness, clock: Clock) -> None:
    h.start(rules={"rank.submit": (1000, 100)})
    u = _user(h)
    bad = [
        _round(clock, score=0),  # 0점은 순위에 안 넣는다
        _round(clock, score=61, items=_lip(61, 70)),  # 60초에 61개
        _round(clock, score=20, items=_lip(0, 10)),  # 본 문제보다 많이 맞힘
        _round(clock, score=10, timeSec=30),  # 독화는 60초
        _round(clock, score=10, items=["../etc/passwd"]),
        _round(clock, score=10, items=[]),
        _round(clock, "riddle", 21),
        _round(clock, "riddle", 10, items=[f"rd-{i}" for i in range(19)]),  # 이번 주 20문제
        _round(clock, "riddle", 10, items=["rd-1"] * 20),  # 같은 문제 되풀이
        _round(clock, "riddle", 20, timeSec=5),  # 20문제를 5초에
        _round(clock, "riddle", 10, timeSec=120),  # 90초 넘음
        _round(clock, "route", 8, timeSec=3),  # 미션마다 2초는 걸린다
        _round(clock, "twenty", 5, timeSec=4),  # 다섯 문제를 4초에
        _round(clock, "chess", 3),
        _round(clock, playedAt=int((clock() + timedelta(hours=1)).timestamp() * 1000)),  # 앞날
    ]
    codes = [(u.post("/rank/rounds", body).status_code, i) for i, body in enumerate(bad)]
    assert [i for c, i in codes if c != 422] == [], codes
    assert h.sql("SELECT count(*) FROM rank_rounds") == [(0,)]
    r = u.post("/rank/rounds", _round(clock, score=0))
    assert r.json()["code"] == "RANK_REJECTED" and r.json()["reason"] == "score"


def test_duplicate_round_is_refused(h: Harness, clock: Clock) -> None:
    u = _user(h)
    body = _round(clock, score=9)
    assert u.post("/rank/rounds", body).status_code == 201
    r = u.post("/rank/rounds", body)
    assert r.status_code == 409 and r.json()["code"] == "RANK_DUPLICATE"
    # 다른 사람이 같은 판 번호를 써도 자기 판으로 따로 들어간다(남의 기록을 건드리지 못함)
    other = _user(h)
    assert other.post("/rank/rounds", body).status_code == 201
    assert h.sql("SELECT count(*) FROM rank_rounds") == [(2,)]


def test_daily_limit(h: Harness, clock: Clock) -> None:
    h.start(rules={"rank.submit": (1000, 100)})
    u = _user(h)
    for _ in range(rules.DAILY_ROUNDS):
        assert u.post("/rank/rounds", _round(clock, score=5)).status_code == 201
    r = u.post("/rank/rounds", _round(clock, score=5))
    assert r.status_code == 429 and r.json()["code"] == "RANK_DAILY_LIMIT"
    assert u.post("/rank/rounds", _round(clock, "riddle", 5)).status_code == 201  # 다른 경기는 따로
    clock.set(WED + timedelta(days=1))  # 다음 날(KST)은 다시
    assert u.post("/rank/rounds", _round(clock, score=5)).status_code == 201


def test_submit_rate_limited(h: Harness, clock: Clock) -> None:
    u = _user(h)
    codes = [u.post("/rank/rounds", _round(clock, score=5)).status_code for _ in range(12)]
    assert codes[:10] == [201] * 10 and codes[-1] == 429


def test_week_boundary(h: Harness, clock: Clock) -> None:
    u = _user(h)
    sunday_night = datetime(2026, 12, 20, 23, 59, 30, tzinfo=KST)
    clock.set(sunday_night)
    late = _round(clock, score=14)  # 일요일 밤에 끝낸 판
    assert u.post("/rank/rounds", _round(clock, score=11)).status_code == 201
    clock.set(datetime(2026, 12, 21, 0, 0, 5, tzinfo=KST))  # 월요일 0시 지나 도착
    r = u.post("/rank/rounds", late)
    assert r.status_code == 409 and r.json()["code"] == "RANK_WEEK_CLOSED"
    b = u.get("/rank/board").json()
    assert b["week"]["start"] == "2026-12-21" and b["week"]["daysLeft"] == 7 and not b["played"] and b["top"] == []
    last = u.get("/rank/board?period=last").json()
    assert last["week"] == {"start": "2026-12-14", "label": "12월 셋째 주", "daysLeft": None}
    assert last["me"]["score"] == 11  # 늦게 온 14점은 지난주에도 안 들어감
    assert b["myWeeks"] == [{"label": "12월 셋째 주", "score": 11, "league": "새싹 리그"}]


def test_promotion_and_no_demotion(h: Harness, clock: Clock) -> None:
    h.start(rules={"rank.submit": (1000, 100)})
    people = [_user(h) for _ in range(4)]
    w1 = WED
    clock.set(w1)
    for u, s in zip(people, (20, 18, 15, 10)):
        _play(u, clock, score=s)
    assert people[0].get("/rank/board").json()["promote"] == 2
    # 다음 주: 위 2명은 구리, 나머지는 새싹
    clock.set(w1 + timedelta(days=7))
    leagues = [u.get("/rank/board").json()["league"] for u in people]
    assert leagues == ["구리 리그", "구리 리그", "새싹 리그", "새싹 리그"]
    for u, s in zip(people, (5, 6, 30, 29)):
        assert _play(u, clock, score=s)["league"] in ("구리 리그", "새싹 리그")
    b = people[0].get("/rank/board").json()
    assert b["league"] == "구리 리그" and b["size"] == 2 and [r["score"] for r in b["top"]] == [6, 5]
    # 그다음 주: 구리 2명 중 1명만 올라가고, 꼴찌도 구리에 남는다. 새싹 1위는 구리로
    clock.set(w1 + timedelta(days=14))
    leagues = [u.get("/rank/board").json()["league"] for u in people]
    assert leagues == ["구리 리그", "은 리그", "구리 리그", "새싹 리그"]
    # 한 주 쉬어도 리그는 이어진다
    clock.set(w1 + timedelta(days=28))
    assert people[1].get("/rank/board").json()["league"] == "은 리그"
    hof = people[3].get("/rank/hall-of-fame").json()["rows"]
    assert [(r["week"], r["league"], r["score"]) for r in hof] == [("12월 넷째 주", "구리 리그 1위", 6), ("12월 셋째 주", "새싹 리그 1위", 20)]


def test_alone_never_goes_up(h: Harness, clock: Clock) -> None:
    u = _user(h)
    for k in range(3):
        clock.set(WED + timedelta(days=7 * k))
        assert _play(u, clock, score=30)["league"] == "새싹 리그"


def test_tier_fixed_for_the_week(h: Harness, clock: Clock) -> None:
    """그 주 첫 판에 정해진 리그는 그 주 동안 바뀌지 않는다(지난주 기록은 바뀌지 않으므로)."""
    a, b = _user(h), _user(h)
    _play(a, clock, score=10)
    _play(b, clock, score=5)
    clock.set(WED + timedelta(days=7))
    assert _play(a, clock, score=3)["league"] == "구리 리그"
    assert h.sql("SELECT tier FROM rank_tiers WHERE week_start = '2026-12-21'") == [(2,)]


def test_profile(h: Harness, clock: Clock) -> None:
    u = _user(h)
    assert u.get("/rank/me").json() == {"nick": None, "show": {"lipread": False, "twenty": False, "riddle": False, "route": False}}
    r = u.put("/rank/me", {"nick": "고요한 아침 19", "show": {"riddle": True}})
    assert r.status_code == 200 and r.json()["show"]["riddle"] and not r.json()["show"]["lipread"]
    r = u.put("/rank/me", {"show": {"lipread": True}})
    assert r.json()["nick"] == "고요한 아침 19" and r.json()["show"]["riddle"] and r.json()["show"]["lipread"]
    for bad in ("someone@mail.com", "01099998888", "가" * 15):
        r = u.put("/rank/me", {"nick": bad})
        assert r.status_code == 422 and r.json()["code"] == "RANK_NICK_INVALID", bad
    assert u.put("/rank/me", {"show": {"chess": True}}).status_code == 422
    assert u.get("/rank/me").json()["nick"] == "고요한 아침 19"


def test_profile_blocks_cursing_and_impersonating_nicks(h: Harness, clock: Clock) -> None:
    """욕설·비하·성적 표현·사칭 별명은 422 RANK_NICK_BLOCKED(응답에 별명·낱말을 되풀이하지 않음), 저장된 별명은 그대로."""
    u = _user(h)
    assert u.put("/rank/me", {"nick": "고요한 아침 19", "show": {"lipread": True}}).status_code == 200
    for bad in ("시발", "시 1 발", "ㅅㅂ", "tlqkf", "귀머거리", "개새끼", "섹스", "립랩", "LipLab", "관리자", "운영자", "admin", "진짜 립랩"):
        r = u.put("/rank/me", {"nick": bad})
        assert r.status_code == 422 and r.json()["code"] == "RANK_NICK_BLOCKED", bad
        assert r.json()["detail"] == "다른 별명을 써 주세요." and bad not in r.text
    assert u.put("/rank/me", {"nick": "시발점", "show": {"riddle": True}}).status_code == 200  # 정상 말
    assert u.put("/rank/me", {"nick": "수박"}).status_code == 200
    # 거절된 요청은 별명도 보이기도 바꾸지 않는다
    assert u.put("/rank/me", {"nick": "시발", "show": {"twenty": True}}).status_code == 422
    me = u.get("/rank/me").json()
    assert me["nick"] == "수박" and me["show"]["twenty"] is False
    # 형식 오류는 예전처럼 RANK_NICK_INVALID
    assert u.put("/rank/me", {"nick": "someone@mail.com"}).json()["code"] == "RANK_NICK_INVALID"


def test_already_saved_blocked_nick_reads_as_anonymous(h: Harness, clock: Clock) -> None:
    """거르기를 넣기 전에 저장된 별명이 걸리면 읽을 때 '익명 ○○'(내 줄은 '나'). 저장된 값은 그대로, 순위·명예의 전당도 같다."""
    a, b = _user(h), _user(h)
    _play(a, clock, score=12)
    _play(b, clock, score=10)
    a.put("/rank/me", {"nick": "맑은 파도 12", "show": {"lipread": True}})
    b.put("/rank/me", {"nick": "고요한 아침 19", "show": {"lipread": True}})
    seen = b.get("/rank/board").json()
    assert [r["name"] for r in seen["top"]] == ["맑은 파도 12", "고요한 아침 19"]
    # 예전에 저장된 것처럼 DB 에 바로 넣는다(지금은 API 로 못 넣는다)
    h.exec("UPDATE rank_profiles SET nick = ? WHERE nick = ?", ("개새끼 왕", "맑은 파도 12"))
    h.exec("UPDATE rank_profiles SET nick = ? WHERE nick = ?", ("관리자 1", "고요한 아침 19"))
    seen = b.get("/rank/board").json()
    names = [r["name"] for r in seen["top"]]
    assert names[0].startswith("익명 ") and names[1] == "나", names
    assert all(w not in str(seen) for w in ("개새끼", "관리자"))
    assert h.sql("SELECT nick FROM rank_profiles WHERE nick = ?", ("개새끼 왕",)) == [("개새끼 왕",)]  # 데이터는 그대로
    mine = a.get("/rank/board").json()
    assert mine["top"][0]["me"] and mine["top"][0]["name"] == "나"
    hof = b.get("/rank/hall-of-fame").json()
    assert all("개새끼" not in r["name"] and "관리자" not in r["name"] for r in hof["rows"])


def test_demo_user_cannot_submit(harness_factory: Harness, clock: Clock) -> None:
    h = harness_factory
    h.start(exhibit_demo=True)
    demo = User(h)
    r = demo.request("POST", "/auth/demo", json={})
    assert r.status_code in (200, 201), r.text
    demo._take(r)
    r = demo.post("/rank/rounds", _round(clock))
    assert r.status_code == 403 and r.json()["code"] == "EXHIBIT_LOCKED"


def test_export_and_account_deletion(h: Harness, clock: Clock) -> None:
    a, b = _user(h), _user(h)
    _play(a, clock, score=12)
    _play(b, clock, score=10)
    a.put("/rank/me", {"nick": "지울 별명", "show": {"lipread": True}})
    exp = a.post("/me/export").json()["rank"]
    assert exp["profile"]["nick"] == "지울 별명" and len(exp["rounds"]) == 1 and exp["leagues"][0]["league"] == "새싹 리그"
    assert a.delete("/me", {"password": PASSWORD}).status_code == 202
    # 삭제를 기다리는 동안 다른 사람 순위표에서 빠진다
    seen = b.get("/rank/board").json()
    assert seen["size"] == 1 and [r["me"] for r in seen["top"]] == [True]
    app = h.client.app

    async def run():
        return await run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=8))

    assert [o for _, o in h.call(run)] == ["purged"]
    uid = uuid.UUID(a.user_id).hex
    for table in ("rank_rounds", "rank_tiers", "rank_profiles"):
        assert h.sql(f"SELECT count(*) FROM {table} WHERE user_id = ?", (uid,)) == [(0,)], table
    assert h.sql("SELECT count(*) FROM rank_rounds") == [(1,)]  # b 의 기록은 그대로
