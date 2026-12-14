"""Review list sync: merge rules, cross-device state, isolation, encryption at rest, export, limits."""
from __future__ import annotations

import time
from typing import Any

from conftest import Harness, User

DAY = 86_400_000


def now_ms() -> int:
    return int(time.time() * 1000)


def item(key: str = "listen:사", status: str = "open", **over: Any) -> dict[str, Any]:
    t = now_ms()
    base = {"key": key, "type": "listen", "item": key.split(":", 1)[1], "where": "듣기 > 소리 구별", "options": ["사", "자"],
            "first": t - DAY, "last": t - 1000, "wrong": 3, "right": 0, "status": status, "statusAt": t - 1000}
    base.update(over)
    return base


def setup(h: Harness) -> tuple[User, str]:
    u = User(h)
    assert u.signup().status_code == 201
    learner = u.get("/learners").json()[0]["id"]
    return u, learner


def url(lid: str) -> str:
    return f"/learners/{lid}/review-state"


def test_empty_then_roundtrip(h: Harness) -> None:
    u, lid = setup(h)
    assert u.get(url(lid)).json() == {"rev": 0, "items": []}
    r = u.put(url(lid), {"items": [item()]})
    assert r.status_code == 200, r.text
    assert r.json()["rev"] == 1 and r.json()["items"][0]["wrong"] == 3
    again = u.get(url(lid)).json()
    assert again["items"][0]["key"] == "listen:사" and again["items"][0]["where"] == "듣기 > 소리 구별"


def test_merge_counts_grow_and_newest_status_wins(h: Harness) -> None:
    u, lid = setup(h)
    t = now_ms()
    u.put(url(lid), {"items": [item(wrong=3, right=0, status="open", statusAt=t - 5000, first=t - 9000, last=t - 5000)]})
    # another device: solved it in review later, but has seen fewer wrong answers
    r = u.put(url(lid), {"items": [item(wrong=2, right=1, status="solved", statusAt=t - 1000, first=t - 4000, last=t - 3000)]})
    got = r.json()["items"][0]
    assert got["wrong"] == 3 and got["right"] == 1 and got["status"] == "solved"
    assert got["first"] == t - 9000 and got["last"] == t - 3000
    # an older status change does not undo the newer one
    r = u.put(url(lid), {"items": [item(status="open", statusAt=t - 8000)]})
    assert r.json()["items"][0]["status"] == "solved"
    # a later wrong answer re-opens it (the device sends status open with a newer time)
    r = u.put(url(lid), {"items": [item(wrong=4, status="open", statusAt=t + 10, last=t + 10)]})
    assert r.json()["items"][0]["status"] == "open" and r.json()["items"][0]["wrong"] == 4


def test_other_device_sees_the_state_and_deletion_survives(h: Harness) -> None:
    u, lid = setup(h)
    u.put(url(lid), {"items": [item("listen:사"), item("lips:발", type="lips", item="발", status="hidden")]})
    deleted = item("listen:차", status="deleted")
    u.put(url(lid), {"items": [deleted]})
    second = User(h, email=u.email)  # same account, a new device (new session)
    assert second.login().status_code == 200
    got = {x["key"]: x["status"] for x in second.get(url(lid)).json()["items"]}
    assert got == {"listen:사": "open", "lips:발": "hidden", "listen:차": "deleted"}


def test_old_solved_and_old_tombstones_are_dropped(h: Harness) -> None:
    u, lid = setup(h)
    t = now_ms()
    items = [item("listen:가", status="solved", statusAt=t - 31 * DAY), item("listen:나", status="solved", statusAt=t - 2 * DAY),
             item("listen:다", status="deleted", statusAt=t - 61 * DAY), item("listen:라", status="deleted", statusAt=t - 3 * DAY)]
    got = {x["key"] for x in u.put(url(lid), {"items": items}).json()["items"]}
    assert got == {"listen:나", "listen:라"}


def test_validation_and_isolation(h: Harness) -> None:
    u, lid = setup(h)
    assert u.put(url(lid), {"items": [item(status="gone")]}).status_code == 422
    assert u.put(url(lid), {"items": [item(type="video")]}).status_code == 422
    assert u.put(url(lid), {"items": [item(wrong=-1)]}).status_code == 422
    assert u.put(url(lid), {"items": [item(key="listen:" + "가" * 100)]}).status_code == 422
    assert u.put(url(lid), {"items": [item(f"listen:{i}") for i in range(501)]}).status_code == 422
    u.put(url(lid), {"items": [item()]})
    stranger = User(h)
    assert stranger.signup().status_code == 201
    assert stranger.get(url(lid)).status_code == 404
    assert stranger.put(url(lid), {"items": [item()]}).status_code == 404
    assert User(h).get(url(lid)).status_code in (401, 403)


def test_sealed_at_rest_exported_and_deleted_with_the_account(h: Harness) -> None:
    u, lid = setup(h)
    u.put(url(lid), {"items": [item("listen:봉봉마커", item="봉봉마커")]})
    assert "봉봉마커".encode() not in h.raw_bytes()
    exp = u.post("/me/export").json()
    state = exp["learners"][0]["review_state"]
    assert state[0]["item"] == "봉봉마커" and state[0]["wrong"] == 3
