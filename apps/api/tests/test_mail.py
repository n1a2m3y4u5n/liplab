"""Mail backends and the two mailed flows: confirm the address at sign-up, confirm an account deletion."""
from __future__ import annotations

import asyncio
import logging
import re
from typing import Any

import httpx
import pytest

from conftest import API, PASSWORD, Harness, User, make_settings
from liplab_api.mail import ConsoleMailer, Mail, ResendMailer, SesMailer, SmtpMailer, build_mailer

FORM = {"Content-Type": "application/x-www-form-urlencoded"}


def outbox(h: Harness) -> list[Mail]:
    return h.client.app.state.mailer.outbox


def token_in(mail: Mail, path: str) -> str:
    m = re.search(rf"{re.escape(path)}\?token=([A-Za-z0-9_-]+)", mail.text)
    assert m, mail.text
    return m.group(1)


def test_signup_sends_a_confirmation_mail_and_the_button_confirms(h: Harness) -> None:
    u = User(h)
    assert u.signup().status_code == 201
    assert u.get("/auth/session").json()["user"]["emailVerified"] is False
    (mail,) = outbox(h)
    assert mail.to == u.email and "확인" in mail.subject
    token = token_in(mail, "/account/verify")
    # opening the link does not spend it (mail scanners open links)
    page = h.client.get(f"/account/verify?token={token}")
    assert page.status_code == 200 and "이메일 확인하기" in page.text and 'method="post"' in page.text
    assert u.get("/auth/session").json()["user"]["emailVerified"] is False
    done = h.client.post("/account/verify", content=f"token={token}".encode(), headers=FORM)
    assert done.status_code == 200 and "이메일을 확인했어요" in done.text
    assert u.get("/auth/session").json()["user"]["emailVerified"] is True
    again = h.client.post("/account/verify", content=f"token={token}".encode(), headers=FORM)
    assert again.status_code == 400 and "쓸 수 없어요" in again.text
    assert h.sql("SELECT action FROM audit_log WHERE action = 'auth.email_verified'") == [("auth.email_verified",)]


def test_token_signup_for_the_app_also_mails(h: Harness) -> None:
    r = h.client.post(
        API + "/auth/token/signup",
        json={"email": "appmail@example.com", "password": PASSWORD, "acceptTerms": True, "client": "android"},
    )
    assert r.status_code == 201 and r.json()["user"]["emailVerified"] is False
    assert [m.to for m in outbox(h)] == ["appmail@example.com"]


def test_api_confirm_resend_and_limits(h: Harness) -> None:
    u = User(h)
    u.signup()
    first = token_in(outbox(h)[0], "/account/verify")
    assert u.post("/auth/email/verify/request").status_code == 200
    assert len(outbox(h)) == 2
    assert h.client.post(API + "/auth/email/verify/confirm", json={"token": first}).status_code == 400  # replaced
    second = token_in(outbox(h)[1], "/account/verify")
    assert h.client.post(API + "/auth/email/verify/confirm", json={"token": second}).status_code == 200
    assert u.post("/auth/email/verify/request").status_code == 200 and len(outbox(h)) == 2  # confirmed: nothing sent
    assert h.client.post(API + "/auth/email/verify/confirm", json={"token": "x" * 30}).json()["code"] == "EMAIL_TOKEN_INVALID"


def test_resend_is_limited_per_account(h: Harness) -> None:
    u = User(h)
    u.signup()
    codes = [u.post("/auth/email/verify/request").status_code for _ in range(5)]
    assert codes[:3] == [200, 200, 200] and codes[3:] == [429, 429]


def test_expired_token(h: Harness) -> None:
    u = User(h)
    u.signup()
    token = token_in(outbox(h)[0], "/account/verify")
    h.exec("UPDATE email_tokens SET expires_at = '2000-01-01 00:00:00.000000'")
    assert h.client.post(API + "/auth/email/verify/confirm", json={"token": token}).status_code == 400


def test_deletion_by_mail_end_to_end(h: Harness) -> None:
    u = User(h)
    u.signup()
    outbox(h).clear()
    r = h.client.post(API + "/account/delete-request", json={"email": u.email})
    assert r.status_code == 202
    h.settle()
    (mail,) = outbox(h)
    assert mail.to == u.email and "삭제" in mail.subject and "7일" in mail.text
    assert h.sql("SELECT status FROM users") == [("active",)]  # nothing yet
    token = token_in(mail, "/account/delete/confirm")
    page = h.client.get(f"/account/delete/confirm?token={token}")
    assert page.status_code == 200 and "계정 삭제 확인" in page.text and h.sql("SELECT status FROM users") == [("active",)]
    done = h.client.post("/account/delete/confirm", content=f"token={token}".encode(), headers=FORM)
    assert done.status_code == 200 and "삭제를 시작했어요" in done.text
    assert h.sql("SELECT status FROM users") == [("deleting",)]
    assert u.get("/auth/session").status_code == 401  # every session was revoked
    assert h.sql("SELECT status FROM deletion_requests") == [("confirmed",)]
    assert h.sql("SELECT count(*) FROM jobs WHERE kind = 'account.purge'")[0][0] == 1
    assert h.client.post("/account/delete/confirm", content=f"token={token}".encode(), headers=FORM).status_code == 400
    # the owner can still change their mind during the grace period
    assert u.post("/auth/restore", {"email": u.email, "password": PASSWORD}).status_code == 200


def test_deletion_mail_only_goes_to_real_accounts_and_only_once_a_day(h: Harness) -> None:
    u = User(h)
    u.signup()
    outbox(h).clear()
    h.client.post(API + "/account/delete-request", json={"email": "stranger@example.com"})
    h.settle()
    assert outbox(h) == []
    h.client.post(API + "/account/delete-request", json={"email": u.email})
    h.settle()
    h.client.post(API + "/account/delete-request", json={"email": u.email})
    h.settle()
    assert len(outbox(h)) == 1


def test_a_verification_token_cannot_delete_an_account(h: Harness) -> None:
    u = User(h)
    u.signup()
    token = token_in(outbox(h)[0], "/account/verify")
    assert h.client.post(API + "/account/delete-confirm", json={"token": token}).status_code == 400
    assert h.sql("SELECT status FROM users") == [("active",)]


def test_a_mail_that_fails_never_breaks_signup(h: Harness) -> None:
    class Broken:
        name = "broken"

        async def send(self, mail: Mail) -> bool:
            raise RuntimeError("smtp down")

    h.client.app.state.mailer = Broken()
    u = User(h)
    assert u.signup().status_code == 201


# ---- backends -----------------------------------------------------------------------------------------------------------
def test_backend_choice_and_settings_checks(tmp_path) -> None:
    s = make_settings(tmp_path / "a.db")
    assert isinstance(build_mailer(s), ConsoleMailer)
    assert isinstance(build_mailer(make_settings(tmp_path / "a.db", mail_backend="smtp", smtp_host="h")), SmtpMailer)
    ses = build_mailer(make_settings(tmp_path / "a.db", mail_backend="ses", ses_region="us-east-1"))
    assert isinstance(ses, SesMailer) and ses.host == "email-smtp.us-east-1.amazonaws.com" and ses.port == 587
    assert isinstance(build_mailer(make_settings(tmp_path / "a.db", mail_backend="resend", resend_api_key="k")), ResendMailer)
    for over, needle in (
        ({"mail_backend": "smtp"}, "SMTP_HOST"),
        ({"mail_backend": "ses"}, "SES SMTP"),
        ({"mail_backend": "resend"}, "RESEND_API_KEY"),
    ):
        with pytest.raises(RuntimeError, match=needle):
            make_settings(tmp_path / "a.db", **over).validate_runtime()
    with pytest.raises(RuntimeError, match="PUBLIC_BASE_URL"):
        make_settings(tmp_path / "a.db", env="prod", cors_origins=["https://a.kr"], same_origins=["https://a.kr"]).validate_runtime()


def test_console_backend_hides_the_link_in_prod(tmp_path, caplog) -> None:
    mail = Mail("a@example.com", "s", "link https://x/y?token=SECRET")
    with caplog.at_level(logging.INFO, logger="liplab.mail"):
        asyncio.run(ConsoleMailer(make_settings(tmp_path / "a.db", env="test")).send(mail))
        assert "SECRET" in caplog.text  # a developer needs the link
        caplog.clear()
        asyncio.run(ConsoleMailer(make_settings(tmp_path / "a.db", env="prod")).send(mail))
    assert "SECRET" not in caplog.text and "a@example.com" not in caplog.text and "dropped" in caplog.text


def test_smtp_sends_with_starttls_and_login(tmp_path, monkeypatch) -> None:
    calls: list[tuple[str, Any]] = []

    class FakeSMTP:
        def __init__(self, host: str, port: int, timeout: float) -> None:
            calls.append(("connect", (host, port)))

        def __enter__(self) -> "FakeSMTP":
            return self

        def __exit__(self, *a: object) -> None:
            return None

        def starttls(self, context: object) -> None:
            calls.append(("starttls", None))

        def login(self, user: str, password: str) -> None:
            calls.append(("login", user))

        def send_message(self, msg: Any, from_addr: str) -> None:
            calls.append(("send", (msg["To"], msg["Subject"], from_addr)))

    monkeypatch.setattr("liplab_api.mail.smtplib.SMTP", FakeSMTP)
    s = make_settings(
        tmp_path / "a.db", mail_backend="smtp", smtp_host="smtp.example", smtp_user="u", smtp_password="pw",
        mail_from="립랩 <hello@liplab.example>",
    )
    assert asyncio.run(SmtpMailer(s).send(Mail("to@example.com", "제목", "본문"))) is True
    assert [c[0] for c in calls] == ["connect", "starttls", "login", "send"]
    assert calls[-1][1] == ("to@example.com", "제목", "hello@liplab.example")


def test_smtp_failure_is_false_and_logged_without_the_address(tmp_path, monkeypatch, caplog) -> None:
    def boom(*a: object, **k: object) -> None:
        raise OSError("refused")

    monkeypatch.setattr("liplab_api.mail.smtplib.SMTP", boom)
    s = make_settings(tmp_path / "a.db", mail_backend="smtp", smtp_host="smtp.example")
    with caplog.at_level(logging.ERROR, logger="liplab.mail"):
        assert asyncio.run(SmtpMailer(s).send(Mail("secret-person@example.com", "s", "b"))) is False
    assert "secret-person" not in caplog.text and "OSError" in caplog.text


def test_resend_posts_json_with_the_key(tmp_path) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"id": "1"})

    s = make_settings(tmp_path / "a.db", mail_backend="resend", resend_api_key="re_test_key")
    assert asyncio.run(ResendMailer(s, httpx.MockTransport(handler)).send(Mail("to@example.com", "제목", "본문"))) is True
    req = seen[0]
    assert str(req.url) == "https://api.resend.com/emails" and req.headers["authorization"] == "Bearer re_test_key"
    assert b"to@example.com" in req.content
    fail = httpx.MockTransport(lambda r: httpx.Response(422, json={}))
    assert asyncio.run(ResendMailer(s, fail).send(Mail("to@example.com", "s", "b"))) is False
