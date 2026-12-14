"""Public web account-deletion request: the page, the API, limits, and that nothing is deleted by it."""
from __future__ import annotations

import re

from conftest import API, Harness, User, make_settings


def test_page_is_plain_html_with_no_script_or_inline_style(h: Harness) -> None:
    r = h.client.get("/account/delete")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    html = r.text
    assert "계정 삭제 요청" in html and 'action="/account/delete"' in html and 'type="email"' in html
    assert "<script" not in html.lower() and "style=" not in html.lower() and "<style" not in html.lower()
    assert "default-src 'self'" in r.headers["content-security-policy"]
    css = h.client.get("/account/page.css")
    assert css.status_code == 200 and css.headers["content-type"].startswith("text/css") and "Pretendard" in css.text
    assert "prefers-color-scheme" not in css.text and "gradient" not in css.text
    assert not re.search(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", html + css.text)  # no emoji
    for banned in ("진단", "치료", "청력 개선"):
        assert banned not in html


def test_api_request_is_recorded_without_the_address_and_deletes_nothing(h: Harness, user: User) -> None:
    r = h.client.post(API + "/account/delete-request", json={"email": user.email})
    assert r.status_code == 202 and r.json()["received"] is True
    h.settle()
    rows = h.sql("SELECT status, user_id, email_bidx FROM deletion_requests")
    assert len(rows) == 1 and rows[0][0] == "received" and rows[0][1] is not None
    assert user.email.encode() not in h.raw_bytes()
    assert user.get("/auth/session").status_code == 200  # the account is untouched
    assert h.sql("SELECT status FROM users") == [("active",)]
    assert ("account.delete_request",) in h.sql("SELECT action FROM audit_log")
    # the same address again today: same answer, no second row
    assert h.client.post(API + "/account/delete-request", json={"email": user.email}).status_code == 202
    h.settle()
    assert h.sql("SELECT count(*) FROM deletion_requests")[0][0] == 1


def test_unknown_address_gets_the_same_answer(h: Harness, user: User) -> None:
    known = h.client.post(API + "/account/delete-request", json={"email": user.email})
    unknown = h.client.post(API + "/account/delete-request", json={"email": "nobody-here@example.com"})
    assert known.status_code == unknown.status_code == 202 and known.json() == unknown.json()
    h.settle()
    assert sorted(r[0] is None for r in h.sql("SELECT user_id FROM deletion_requests")) == [False, True]


def test_bad_address_is_422(h: Harness) -> None:
    assert h.client.post(API + "/account/delete-request", json={"email": "not-an-email"}).status_code == 422


def test_form_post_shows_the_same_page_for_everyone(h: Harness, user: User) -> None:
    r = h.client.post("/account/delete", content=f"email={user.email}".encode(), headers={"Content-Type": "application/x-www-form-urlencoded"})
    assert r.status_code == 200 and "요청을 받았어요" in r.text and user.email not in r.text
    h.settle()
    bad = h.client.post("/account/delete", content=b"email=oops", headers={"Content-Type": "application/x-www-form-urlencoded"})
    assert bad.status_code == 422 and "다시 확인" in bad.text
    assert h.sql("SELECT count(*) FROM deletion_requests")[0][0] == 1


def test_foreign_origin_is_refused(h: Harness) -> None:
    r = h.client.post(API + "/account/delete-request", json={"email": "a@example.com"}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403


def test_limits_per_ip_and_per_address(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, rules={"account.delete_request": (3, 0.0001)}))
    c = harness_factory.client
    codes = [c.post(API + "/account/delete-request", json={"email": f"p{i}@example.com"}).status_code for i in range(5)]
    assert codes == [202, 202, 202, 429, 429]
    harness_factory.start(make_settings(harness_factory.db_path, rules={"account.delete_request.email": (2, 0.0001)}))
    c = harness_factory.client
    # the daily duplicate window absorbs repeats, so hammer one address through the form of a changing case/spacing
    codes = [c.post(API + "/account/delete-request", json={"email": e}).status_code for e in ("x@example.com", "X@example.com", " x@example.com", "x@example.com")]
    assert 429 in codes


def test_signed_in_deletion_still_revokes_every_token(h: Harness) -> None:
    from conftest import PASSWORD

    d = {"Origin": "capacitor://localhost"}
    a = h.client.post(API + "/auth/token/signup", json={"email": "gone@example.com", "password": PASSWORD, "acceptTerms": True, "client": "android"}, headers=d).json()
    b = h.client.post(API + "/auth/token/login", json={"email": "gone@example.com", "password": PASSWORD, "client": "ios"}, headers=d).json()
    r = h.client.request("DELETE", API + "/me", json={"password": PASSWORD}, headers={"Authorization": f"Bearer {a['accessToken']}"})
    assert r.status_code == 202
    for t in (a, b):
        assert h.client.get(API + "/auth/session", headers={"Authorization": f"Bearer {t['accessToken']}"}).status_code == 401
        assert h.client.post(API + "/auth/token/refresh", json={"refreshToken": t["refreshToken"]}).status_code == 401
