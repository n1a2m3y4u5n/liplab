"""Public web account deletion (/account/delete): sign in on the web, type 삭제 once, the account is locked at once
(same server flow as DELETE /me, grace period, then purge). No mail anywhere (사장님 결정 2026-12-14)."""
from __future__ import annotations

import re

import httpx

from conftest import API, ORIGIN, Harness, User, make_settings

FORM = {"Content-Type": "application/x-www-form-urlencoded", "Origin": ORIGIN}


def _page(h: Harness, u: User | None, method: str = "GET", data: str | None = None, headers: dict | None = None) -> httpx.Response:
    c = h.client
    c.cookies = u.jar if u else httpx.Cookies()
    try:
        if method == "GET":
            return c.get("/account/delete")
        return c.post("/account/delete", content=(data or "").encode(), headers=headers or FORM)
    finally:
        c.cookies = httpx.Cookies()


def _token(html: str) -> str:
    m = re.search(r'name="token" value="([0-9a-f]{64})"', html)
    assert m, html
    return m.group(1)


def test_signed_out_page_asks_to_sign_in_and_has_no_script(h: Harness) -> None:
    r = _page(h, None)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    html = r.text
    assert "먼저 로그인해 주세요" in html and "next=%2Faccount%2Fdelete" in html
    assert "확인 메일" not in html and 'type="email"' not in html
    assert "<script" not in html.lower() and "style=" not in html.lower() and "<style" not in html.lower()
    assert "default-src 'self'" in r.headers["content-security-policy"]
    css = h.client.get("/account/page.css")
    assert css.status_code == 200 and "Pretendard" in css.text
    assert not re.search(r"[\U0001F300-\U0001FAFF☀-➿]", html)  # no emoji
    for banned in ("진단", "치료", "청력 개선"):
        assert banned not in html


def test_signed_in_typing_the_word_locks_the_account_now(h: Harness, user: User) -> None:
    page = _page(h, user)
    assert page.status_code == 200 and "이 계정을 지울까요?" in page.text and "***@example.com" in page.text
    assert user.email not in page.text  # only the masked address is shown
    token = _token(page.text)

    wrong = _page(h, user, "POST", f"token={token}&confirm=%EC%82%AD")  # '삭' only
    assert wrong.status_code == 422 and "그대로 적어" in wrong.text
    assert h.sql("SELECT status FROM users") == [("active",)]

    done = _page(h, user, "POST", f"token={token}&confirm=%EC%82%AD%EC%A0%9C")  # '삭제'
    assert done.status_code == 200 and "계정을 잠갔어요" in done.text
    assert h.sql("SELECT status FROM users") == [("deleting",)]
    assert h.sql("SELECT kind, status FROM jobs") == [("purge_user", "queued")] or h.sql("SELECT count(*) FROM jobs")[0][0] == 1
    assert h.sql("SELECT status FROM deletion_requests") == [("confirmed",)]
    assert ("privacy.delete_request",) in h.sql("SELECT action FROM audit_log")
    assert user.get("/auth/session").status_code == 401  # every session revoked
    assert user.email.encode() not in h.raw_bytes()


def test_form_needs_the_session_token_and_same_origin(h: Harness, user: User) -> None:
    token = _token(_page(h, user).text)
    assert _page(h, user, "POST", "token=" + "0" * 64 + "&confirm=%EC%82%AD%EC%A0%9C").status_code == 403
    evil = {"Content-Type": "application/x-www-form-urlencoded", "Origin": "https://evil.example"}
    assert _page(h, user, "POST", f"token={token}&confirm=%EC%82%AD%EC%A0%9C", evil).status_code == 403
    assert _page(h, None, "POST", f"token={token}&confirm=%EC%82%AD%EC%A0%9C").status_code == 401  # no cookie
    assert h.sql("SELECT status FROM users") == [("active",)]


def test_posts_are_limited_per_ip(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, rules={"account.delete_request": (3, 0.0001)}))
    codes = [_page(harness_factory, None, "POST", "confirm=x").status_code for _ in range(5)]
    assert codes[:3] == [401, 401, 401] and codes[3:] == [429, 429]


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


def test_signup_sends_no_mail(h: Harness) -> None:
    sent: list = []

    class Spy:
        name = "spy"

        async def send(self, mail) -> bool:  # noqa: ANN001
            sent.append(mail)
            return True

    h.client.app.state.mailer = Spy()
    assert User(h).signup().status_code == 201
    assert h.client.post(API + "/auth/token/signup", json={"email": "app@example.com", "password": "pw-long-enough-123", "acceptTerms": True, "client": "android"}, headers={"Origin": "capacitor://localhost"}).status_code in (201, 422)
    assert sent == []
    assert h.client.post(API + "/auth/email/verify/request").status_code == 404


def test_form_pages_send_same_origin_referrer_policy_so_chrome_posts_a_real_origin(h: Harness, user: User) -> None:
    """Regression (Google Play 계정 삭제 화면): with ``Referrer-Policy: no-referrer`` Chrome sends ``Origin: null`` on a form
    POST and check_origin_if_present refused it (403 CSRF_FAILED), so nobody could delete their account on the web. The form
    pages now say same-origin; the Origin check itself stays strict (null / foreign origins are still refused)."""
    page = _page(h, user)
    assert page.headers["referrer-policy"] == "same-origin"
    assert _page(h, None).headers["referrer-policy"] == "same-origin"
    token = _token(page.text)
    wrong = _page(h, user, "POST", f"token={token}&confirm=%EC%82%AD")  # error page re-renders the form
    assert wrong.status_code == 422 and wrong.headers["referrer-policy"] == "same-origin"
    assert h.client.get("/account/page.css").headers["referrer-policy"] == "same-origin"
    assert h.client.get("/api/v1/health").headers["referrer-policy"] == "no-referrer"  # the JSON API keeps the strict one
    null_origin = {"Content-Type": "application/x-www-form-urlencoded", "Origin": "null"}
    assert _page(h, user, "POST", f"token={token}&confirm=%EC%82%AD%EC%A0%9C", null_origin).status_code == 403
    assert h.sql("SELECT status FROM users") == [("active",)]
