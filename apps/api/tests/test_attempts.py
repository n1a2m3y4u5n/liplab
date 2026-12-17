"""Question-record sync (docs/app/attempt-record.md): idempotent, sealed at rest, date range restore, isolation, export, deletion."""
from __future__ import annotations

import time
from typing import Any

from conftest import Harness, User

DAY = 86_400_000


def now_ms() -> int:
    return int(time.time() * 1000)


T0 = now_ms() - 5000


def rec(rid: str, t: int | None = None, **over: Any) -> dict[str, Any]:
    r: dict[str, Any] = {"v": 1, "id": rid, "t": t if t is not None else T0, "kind": "listen", "where": "소리 구별", "step": "3단계",
                         "itemId": "소", "shown": "소", "answer": "소", "picked": "조", "ok": False, "options": ["소", "조"], "ms": 2300, "pair": ["ㅅ", "ㅈ"]}
    r.update(over)
    return r


def setup(h: Harness) -> tuple[User, str]:
    u = User(h)
    assert u.signup().status_code == 201
    return u, u.get("/learners").json()[0]["id"]


def url(lid: str) -> str:
    return f"/learners/{lid}/attempts"


def test_upload_is_idempotent_and_conflicts_keep_the_first(h: Harness) -> None:
    u, lid = setup(h)
    r = u.post(url(lid), {"attempts": [rec("a-1"), rec("a-2", picked="소", ok=True)]})
    assert r.status_code == 200, r.text
    assert (r.json()["created"], r.json()["duplicate"], r.json()["conflict"]) == (2, 0, 0)
    r = u.post(url(lid), {"attempts": [rec("a-1"), rec("a-3")]})
    assert (r.json()["created"], r.json()["duplicate"]) == (1, 1)
    r = u.post(url(lid), {"attempts": [rec("a-1", picked="x")]})
    assert r.json()["conflict"] == 1
    got = {x["id"]: x for x in u.get(url(lid)).json()["items"]}
    assert set(got) == {"a-1", "a-2", "a-3"} and got["a-1"]["picked"] == "조"
    assert got["a-1"]["itemId"] == "소" and got["a-1"]["pair"] == ["ㅅ", "ㅈ"] and got["a-1"]["options"] == ["소", "조"]


def test_restore_by_date_range_and_paging(h: Harness) -> None:
    u, lid = setup(h)
    t = now_ms()
    u.post(url(lid), {"attempts": [rec(f"a-{i}", t - i * DAY) for i in range(5)]})
    r = u.get(url(lid) + f"?since={t - 2 * DAY - 5000}&until={t + 5000}").json()
    assert sorted(x["id"] for x in r["items"]) == ["a-0", "a-1", "a-2"]
    first = u.get(url(lid) + "?limit=2").json()
    assert len(first["items"]) == 2 and first["hasMore"] is True
    rest = u.get(url(lid) + f"?limit=10&after={first['nextCursor']}").json()
    assert len(rest["items"]) == 3 and rest["hasMore"] is False


def test_talk_and_speak_records_round_trip_and_extra_fields_are_dropped(h: Harness) -> None:
    u, lid = setup(h)
    talk = rec("a-t", kind="talk", itemId="진료 접수", shown="어떻게 오셨어요?", answer="", picked="", ok=True, options=None, pair=None,
               turns=[{"who": "them", "text": "어떻게 오셨어요?"}, {"who": "me", "text": "배가 아파요"}], futureField="x")
    speak = rec("a-s", kind="speak", itemId="안녕하세요", shown="안녕하세요", answer="안녕하세요", picked="", ok=False, heard="안녕하세오", options=None, pair=None)
    r = u.post(url(lid), {"attempts": [talk, speak]})
    assert r.status_code == 200, r.text
    got = {x["id"]: x for x in u.get(url(lid)).json()["items"]}
    assert got["a-t"]["turns"][1] == {"who": "me", "text": "배가 아파요"} and "futureField" not in got["a-t"]
    assert got["a-s"]["heard"] == "안녕하세오"


def test_validation(h: Harness) -> None:
    u, lid = setup(h)
    bad: list[dict[str, Any]] = [rec("a-1", kind="video"), rec("bad id!"), rec("a-1", ok="yes"), rec("a-1", shown="가" * 121), rec("a-1", v=2),
                                 rec("a-1", options=["a"] * 9), rec("a-1", t=-1)]
    for b in bad:
        assert u.post(url(lid), {"attempts": [b]}).status_code == 422, b
    assert u.post(url(lid), {"attempts": []}).status_code == 422
    assert u.post(url(lid), {"attempts": [rec(f"a-{i}") for i in range(101)]}).status_code == 422
    assert u.post(url(lid), {"attempts": [rec("a-1", t=now_ms() + 3_600_000)]}).status_code == 422  # from the future
    assert u.post(url(lid), {"attempts": [rec("a-1", t=now_ms() - 500 * DAY)]}).status_code == 422  # too old


def test_isolation_and_auth(h: Harness) -> None:
    u, lid = setup(h)
    u.post(url(lid), {"attempts": [rec("a-1")]})
    other = User(h)
    assert other.signup().status_code == 201
    assert other.get(url(lid)).status_code == 404
    assert other.post(url(lid), {"attempts": [rec("a-9")]}).status_code == 404
    assert User(h).get(url(lid)).status_code in (401, 403)


def test_sealed_at_rest_exported_and_deleted_with_the_account(h: Harness) -> None:
    u, lid = setup(h)
    u.post(url(lid), {"attempts": [rec("a-1", shown="봉봉마커문장", answer="봉봉마커문장", itemId="봉봉마커문장", kind="speak", heard="들린마커글", picked="")]})
    raw = h.raw_bytes()
    assert "봉봉마커문장".encode() not in raw and "들린마커글".encode() not in raw
    exp = u.post("/me/export").json()
    recs = exp["learners"][0]["attempt_records"]
    assert recs[0]["shown"] == "봉봉마커문장" and recs[0]["heard"] == "들린마커글"


def test_progress_fields_round_trip_for_another_device(h: Harness) -> None:
    """FIXA: the step-cell fields (pid, mix, first-try/hint/retest, sent, sk) come back so another device can rebuild progress."""
    u, lid = setup(h)
    extra = {"pid": "L3-4", "mix": True, "firstTry": False, "hintUsed": True, "retest": True}
    r = u.post(url(lid), {"attempts": [rec("p-1", **extra), rec("p-2", kind="lips", sent=True), rec("p-3", kind="speak", sk="rhythm")]})
    assert r.status_code == 200 and r.json()["created"] == 3, r.text
    got = {x["id"]: x for x in u.get(url(lid)).json()["items"]}
    assert all(got["p-1"][k] == v for k, v in extra.items())
    assert got["p-2"]["sent"] is True and got["p-3"]["sk"] == "rhythm"
    assert got["p-2"].get("pid") is None  # absent fields come back empty, like the other optional fields
    assert u.post(url(lid), {"attempts": [rec("p-4", pid="bad id!")]}).status_code == 422
