"""Signed-in password change: re-check, policy, lock, other devices logged out, app refresh tokens die, audit."""
from __future__ import annotations

from typing import Any

import httpx

from conftest import API, ORIGIN, PASSWORD, Harness, User

NEW = "slow-harbor-77-kite"
APP_ORIGIN = "capacitor://localhost"


def _change(u: User, current: str = PASSWORD, new: str = NEW) -> httpx.Response:
    return u.post("/auth/password", {"currentPassword": current, "newPassword": new})


def _token_login(h: Harness, email: str, password: str = PASSWORD) -> dict[str, Any]:
    h.client.cookies = httpx.Cookies()
    r = h.client.post(API + "/auth/token/login", json={"email": email, "password": password, "client": "ios", "deviceName": "폰"},
                      headers={"Origin": APP_ORIGIN})
    assert r.status_code == 200, r.text
    return r.json()


def test_change_logs_out_other_devices_and_keeps_this_one(h: Harness, user: User) -> None:
    phone = User(h, email=user.email, client_kind="android")
    assert phone.login().status_code == 200
    other_web = User(h, email=user.email)
    assert other_web.login().status_code == 200
    app = _token_login(h, user.email)

    old_cookie = user.jar.get("__Host-lp_sid")
    r = _change(user)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["signedOutOthers"] == 3 and body["csrfToken"]
    # this browser got a fresh cookie; the old one (and any copy of it) is dead
    new_cookie = user.jar.get("__Host-lp_sid")
    assert new_cookie and new_cookie != old_cookie
    user.csrf = body["csrfToken"]
    assert user.get("/auth/session").status_code == 200
    assert user.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True}).status_code == 201
    stolen = User(h)
    stolen.jar.set("__Host-lp_sid", old_cookie, domain="testserver")
    assert stolen.get("/auth/session").status_code == 401
    # every other device is out: web, native bearer, app access + refresh token
    assert phone.get("/auth/session").status_code == 401
    assert other_web.get("/auth/session").status_code == 401
    h.client.cookies = httpx.Cookies()
    assert h.client.get(API + "/auth/session", headers={"Authorization": f"Bearer {app['accessToken']}"}).status_code == 401
    assert h.client.post(API + "/auth/token/refresh", json={"refreshToken": app["refreshToken"]}).status_code == 401
    # old password refused, new one works
    assert User(h, email=user.email).login().status_code == 401
    assert User(h, email=user.email).login(password=NEW).status_code == 200
    assert b"auth.password_change" in h.raw_bytes()


def test_app_device_keeps_its_session_and_tokens(h: Harness, user: User) -> None:
    app = _token_login(h, user.email)
    h.client.cookies = httpx.Cookies()
    r = h.client.post(API + "/auth/password", json={"currentPassword": PASSWORD, "newPassword": NEW},
                      headers={"Authorization": f"Bearer {app['accessToken']}"})
    assert r.status_code == 200, r.text
    assert r.json()["signedOutOthers"] == 1 and r.json()["csrfToken"] is None and "set-cookie" not in r.headers
    assert user.get("/auth/session").status_code == 401  # the web session is gone
    assert h.client.get(API + "/auth/session", headers={"Authorization": f"Bearer {app['accessToken']}"}).status_code == 200
    rot = h.client.post(API + "/auth/token/refresh", json={"refreshToken": app["refreshToken"]})
    assert rot.status_code == 200  # rotation still works for this device
    # replaying the spent refresh token still logs the device out (theft rule unchanged)
    assert h.client.post(API + "/auth/token/refresh", json={"refreshToken": app["refreshToken"]}).status_code == 401
    assert h.client.get(API + "/auth/session", headers={"Authorization": f"Bearer {rot.json()['accessToken']}"}).status_code == 401


def test_wrong_current_password_weak_and_same(h: Harness, user: User) -> None:
    r = _change(user, current="not-my-password-1")
    assert r.status_code == 403 and r.json()["code"] == "REAUTH_FAILED"
    r = _change(user, new="short")
    assert r.status_code == 422 and r.json()["code"] == "WEAK_PASSWORD"
    r = _change(user, new="password123")
    assert r.status_code == 422 and r.json()["code"] == "WEAK_PASSWORD"
    r = _change(user, new=user.email)
    assert r.status_code == 422 and r.json()["code"] == "WEAK_PASSWORD"
    r = _change(user, new=PASSWORD)
    assert r.status_code == 422 and r.json()["code"] == "SAME_PASSWORD"
    assert user.get("/auth/session").status_code == 200  # nothing happened
    r = User(h, email=user.email).login()
    assert r.status_code == 200, r.text


def test_wrong_guesses_hit_the_login_lock(h: Harness, user: User) -> None:
    codes = [_change(user, current=f"guess-number-{i}").json()["code"] for i in range(6)]
    assert codes[:5] == ["REAUTH_FAILED"] * 5 and codes[5] == "ACCOUNT_LOCKED"
    # even the right password is refused while locked (same lock as login)
    assert _change(user).json()["code"] == "ACCOUNT_LOCKED"


def test_needs_login_and_csrf(h: Harness, user: User) -> None:
    anon = User(h)
    assert anon.post("/auth/password", {"currentPassword": PASSWORD, "newPassword": NEW}).status_code == 401
    r = user.post("/auth/password", {"currentPassword": PASSWORD, "newPassword": NEW}, csrf=False)
    assert r.status_code == 403 and r.json()["code"] == "CSRF_FAILED"


def test_social_only_account_has_no_password(h: Harness, user: User) -> None:
    assert h.exec("UPDATE users SET password_hash = NULL") == 1
    r = _change(user)
    assert r.status_code == 409 and r.json()["code"] == "NO_PASSWORD"

