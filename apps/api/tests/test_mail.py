"""Mail backends (kept for later; no flow sends mail now: 사장님 결정 2026-12-14)."""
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
