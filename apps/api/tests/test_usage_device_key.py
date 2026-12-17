"""Trial-device ownership for usage records (RED 2026-12-15, U1/U4): 'delete my usage records' for a trial device needs
the device's local key; rotating the device id without the (secret) key no longer buys a fresh daily budget."""
from __future__ import annotations

from datetime import timedelta
from typing import Any

from conftest import Harness, User, make_settings
import time
from liplab_api.ids import utcnow

KEY = "redteamdevicekey_abcdef123456"   # matches schemas.KEY ([A-Za-z0-9_-]{16,64})
KEY2 = "anotherdevicekey_zyxwvu987654"
def EV() -> dict:
    return {"n": "tap", "s": "sess-aaaa-1111", "t": int(time.time() * 1000), "sc": "/today", "p": {"id": "nav"}}


def _send(u: User, device: str, events: list[dict], key: str | None = None, **kw: Any):
    body: dict[str, Any] = {"deviceId": device, "level": "full", "events": events}
    if key is not None:
        body["deviceKey"] = key
    return u.post("/usage/events", body, **kw)


def _count(h: Harness, device: str) -> int:
    return h.sql("SELECT count(*) FROM usage_events WHERE device_id = ?", (device,))[0][0]


def test_clear_needs_the_device_key_once_one_is_registered(h: Harness) -> None:
    owner = User(h)
    assert _send(owner, "deviceAAAA", [EV()], key=KEY).status_code == 200
    assert _count(h, "deviceAAAA") == 1

    attacker = User(h)  # a different client that only knows the (guessable) device id
    assert attacker.post("/usage/clear", {"deviceId": "deviceAAAA"}).json()["deleted"] == 0           # no key
    assert attacker.post("/usage/clear", {"deviceId": "deviceAAAA", "deviceKey": KEY2}).json()["deleted"] == 0  # wrong key
    assert _count(h, "deviceAAAA") == 1, "a device id alone (or a wrong key) must not delete the device's records"

    assert owner.post("/usage/clear", {"deviceId": "deviceAAAA", "deviceKey": KEY}).json()["deleted"] == 1  # right key
    assert _count(h, "deviceAAAA") == 0


def test_first_key_wins_a_second_key_cannot_rekey_the_device(h: Harness) -> None:
    owner = User(h)
    assert _send(owner, "deviceBBBB", [EV()], key=KEY).status_code == 200
    # an attacker sends events for the same device id with their own key: it must not overwrite the registered hash
    assert _send(User(h), "deviceBBBB", [EV()], key=KEY2).status_code == 200
    assert User(h).post("/usage/clear", {"deviceId": "deviceBBBB", "deviceKey": KEY2}).json()["deleted"] == 0
    assert _count(h, "deviceBBBB") == 2  # both events still there; only the real key can clear them


def test_old_client_without_a_key_is_allowed_during_grace_then_refused(harness_factory: Harness) -> None:
    # grace window open: a keyless device (old app) can still clear by device id
    h = harness_factory
    h.start(make_settings(h.db_path, usage_keyless_clear_until=utcnow() + timedelta(days=7)))
    u = User(h)
    assert _send(u, "oldDeviceAA", [EV()]).status_code == 200  # no deviceKey
    assert u.post("/usage/clear", {"deviceId": "oldDeviceAA"}).json()["deleted"] == 1

    # after the window: a keyless device id can no longer delete anything
    h.start(make_settings(h.db_path, usage_keyless_clear_until=utcnow() - timedelta(minutes=1)))
    u2 = User(h)
    assert _send(u2, "oldDeviceBB", [EV()]).status_code == 200
    assert u2.post("/usage/clear", {"deviceId": "oldDeviceBB"}).json()["deleted"] == 0
    assert _count(h, "oldDeviceBB") == 1


def test_signed_in_learner_clear_always_works_regardless_of_device_key(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(make_settings(h.db_path, usage_keyless_clear_until=utcnow() - timedelta(minutes=1)))  # grace closed
    u = User(h)
    assert u.signup().status_code == 201
    assert _send(u, "myPhoneAAA", [EV()], key=KEY).status_code == 200  # events now carry this learner
    # clearing with no/empty device key still removes the learner's own rows (the account is the proof)
    assert u.post("/usage/clear", {"deviceId": "myPhoneAAA"}).json()["deleted"] >= 1


def test_day_budget_is_keyed_by_the_key_not_the_device_id(harness_factory: Harness) -> None:
    # U4: with a key, rotating the device id shares one daily bucket (cannot escape by changing device id)
    h = harness_factory
    h.start(make_settings(h.db_path, rules={"usage.device.day": (2, 2 / 86400)}))
    u = User(h)
    codes = [_send(u, f"device-{i}-xxxxx", [EV()], key=KEY).status_code for i in range(3)]
    assert codes == [200, 200, 429], codes  # same key => same bucket, 3rd refused despite new device ids


def test_wrong_key_shape_is_rejected_by_validation(h: Harness) -> None:
    r = _send(User(h), "deviceCCCC", [EV()], key="short")  # fails the KEY pattern
    assert r.status_code == 422
