"""05-architecture §6.2: cookie requests need Origin + X-CSRF-Token + a non-simple content type."""
from __future__ import annotations

from conftest import Harness, User

CHILD = {"kind": "child", "displayName": "아이", "guardianConsent": True}


def test_valid_request_passes(user: User) -> None:
    assert user.post("/learners", CHILD).status_code == 201


def test_missing_or_wrong_token(user: User) -> None:
    r = user.post("/learners", CHILD, csrf=False)
    assert r.status_code == 403 and r.json()["code"] == "CSRF_FAILED" and r.json()["reason"] == "token"
    r = user.post("/learners", CHILD, headers={"X-CSRF-Token": "forged"})
    assert r.status_code == 403 and r.json()["reason"] == "token"


def test_token_is_bound_to_the_session(h: Harness, user: User) -> None:
    other = User(h)
    other.signup()
    r = user.post("/learners", CHILD, headers={"X-CSRF-Token": other.csrf})
    assert r.status_code == 403


def test_origin_checks(user: User) -> None:
    r = user.post("/learners", CHILD, origin="https://evil.example")
    assert r.status_code == 403 and r.json()["reason"] == "origin"
    r = user.post("/learners", CHILD, origin=None)  # no Origin and no Sec-Fetch-Site
    assert r.status_code == 403 and r.json()["reason"] == "origin"
    r = user.post("/learners", CHILD, origin=None, headers={"Sec-Fetch-Site": "same-origin"})
    assert r.status_code == 201
    r = user.post("/learners", CHILD, origin="http://localhost:5173")
    assert r.status_code == 201


def test_simple_content_types_rejected(user: User) -> None:
    for ctype in ("text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"):
        r = user.request("POST", "/learners", content=b'{"kind":"child"}', headers={"Content-Type": ctype})
        assert r.status_code == 403 and r.json()["reason"] == "content-type", ctype
    r = user.request("POST", "/auth/logout", content=b"x")  # a body with no content type
    assert r.status_code == 403


def test_safe_methods_and_bodyless_posts(user: User) -> None:
    assert user.get("/learners", origin="https://evil.example").status_code == 200  # reads are not state-changing
    assert user.request("POST", "/auth/logout").status_code == 200  # empty body, valid token


def test_login_csrf(h: Harness, user: User) -> None:
    r = User(h, email=user.email).request(
        "POST", "/auth/login", json={"email": user.email, "password": "x"}, origin="https://evil.example"
    )
    assert r.status_code == 403 and r.json()["code"] == "CSRF_FAILED"
    r = User(h, email=user.email).request(
        "POST", "/auth/login", json={"email": user.email, "password": "x"}, origin=None, headers={"Sec-Fetch-Site": "cross-site"}
    )
    assert r.status_code == 403


def test_bearer_is_exempt(h: Harness, user: User) -> None:
    phone = User(h, email=user.email, client_kind="android")
    phone.login()
    assert phone.post("/learners", CHILD, origin="https://evil.example").status_code == 201
