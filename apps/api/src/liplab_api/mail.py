"""Sending mail: one small interface, the backend chosen by ``LIPLAB_MAIL_BACKEND``.

    console  (default) nothing leaves the machine. Outside prod the message is written to the log so a developer can
             click the link; in prod only "a mail was dropped" is logged (the link is a secret).
    smtp     any SMTP server (``LIPLAB_SMTP_HOST``/``PORT``/``USER``/``PASSWORD``, STARTTLS on by default).
    ses      Amazon SES through its SMTP interface (``LIPLAB_SES_REGION`` + SMTP credentials in USER/PASSWORD).
    resend   Resend's HTTPS API (``LIPLAB_RESEND_API_KEY``).

Callers never see which one is in use. A failure to send is logged (no address, no body) and returned as ``False``;
account flows never fail because a mail could not go out.
"""
from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr, parseaddr
from typing import Protocol

import httpx

from .config import Settings

log = logging.getLogger("liplab.mail")


@dataclass(frozen=True)
class Mail:
    to: str
    subject: str
    text: str
    html: str | None = None


class Mailer(Protocol):
    name: str

    async def send(self, mail: Mail) -> bool: ...


def _build(settings: Settings, mail: Mail) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = settings.mail_from
    msg["To"] = mail.to
    msg["Subject"] = mail.subject
    if settings.mail_reply_to:
        msg["Reply-To"] = settings.mail_reply_to
    msg.set_content(mail.text)
    if mail.html:
        msg.add_alternative(mail.html, subtype="html")
    return msg


class ConsoleMailer:
    name = "console"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.outbox: list[Mail] = []  # tests read this

    async def send(self, mail: Mail) -> bool:
        self.outbox.append(mail)
        if self.settings.env == "prod":
            log.warning("mail dropped: no mail backend is configured (LIPLAB_MAIL_BACKEND=console)")
        else:
            log.info("mail (console backend) to=%s subject=%s\n%s", mail.to, mail.subject, mail.text)
        return True


class SmtpMailer:
    name = "smtp"

    def __init__(self, settings: Settings, host: str | None = None, port: int | None = None) -> None:
        self.settings = settings
        self.host = host or settings.smtp_host
        self.port = port or settings.smtp_port

    def _send_sync(self, mail: Mail) -> None:
        s = self.settings
        if not self.host:
            raise RuntimeError("LIPLAB_SMTP_HOST is not set")
        msg = _build(s, mail)
        with smtplib.SMTP(self.host, self.port, timeout=s.mail_timeout_s) as smtp:
            if s.smtp_starttls:
                smtp.starttls(context=ssl.create_default_context())
            if s.smtp_user and s.smtp_password:
                smtp.login(s.smtp_user, s.smtp_password.get_secret_value())
            smtp.send_message(msg, from_addr=parseaddr(s.mail_from)[1])

    async def send(self, mail: Mail) -> bool:
        try:
            await asyncio.to_thread(self._send_sync, mail)
            return True
        except Exception as exc:  # noqa: BLE001 - reported without the address or body
            log.error("mail not sent (%s): %s", self.name, type(exc).__name__)
            return False


class SesMailer(SmtpMailer):
    """SES' SMTP endpoint: same protocol, host from the region, STARTTLS on 587."""

    name = "ses"

    def __init__(self, settings: Settings) -> None:
        super().__init__(settings, host=f"email-smtp.{settings.ses_region}.amazonaws.com", port=587)


class ResendMailer:
    name = "resend"

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.settings = settings
        self.transport = transport

    async def send(self, mail: Mail) -> bool:
        s = self.settings
        key = s.resend_api_key.get_secret_value() if s.resend_api_key else ""
        if not key:
            log.error("mail not sent (resend): LIPLAB_RESEND_API_KEY is not set")
            return False
        body = {"from": s.mail_from, "to": [mail.to], "subject": mail.subject, "text": mail.text}
        if mail.html:
            body["html"] = mail.html
        if s.mail_reply_to:
            body["reply_to"] = s.mail_reply_to
        try:
            async with httpx.AsyncClient(timeout=s.mail_timeout_s, transport=self.transport, trust_env=False) as client:
                r = await client.post("https://api.resend.com/emails", json=body, headers={"Authorization": f"Bearer {key}"})
            if r.status_code >= 300:
                log.error("mail not sent (resend): HTTP %s", r.status_code)
                return False
            return True
        except httpx.HTTPError as exc:
            log.error("mail not sent (resend): %s", type(exc).__name__)
            return False


def build_mailer(settings: Settings) -> Mailer:
    backend = settings.mail_backend
    if backend == "smtp":
        return SmtpMailer(settings)
    if backend == "ses":
        return SesMailer(settings)
    if backend == "resend":
        return ResendMailer(settings)
    return ConsoleMailer(settings)


def mailer_for(state) -> Mailer:  # noqa: ANN001
    """``app.state.mailer`` (tests may replace it), built from the settings on first use."""
    m = getattr(state, "mailer", None)
    if m is None:
        m = build_mailer(state.settings)
        state.mailer = m
    return m


async def send_mail(state, mail: Mail) -> bool:  # noqa: ANN001
    try:
        return await asyncio.wait_for(mailer_for(state).send(mail), timeout=state.settings.mail_timeout_s + 2)
    except Exception as exc:  # noqa: BLE001
        log.error("mail not sent: %s", type(exc).__name__)
        return False


def valid_sender(value: str) -> bool:
    name, addr = parseaddr(value)
    return bool(addr) and "@" in addr and formataddr((name, addr)) != ""


# ---- the mails ---------------------------------------------------------------------------------------------------------
def verification_mail(to: str, link: str) -> Mail:
    return Mail(
        to=to,
        subject="립랩 이메일 확인",
        text=(
            "립랩에 가입해 주셔서 고마워요.\n\n"
            "아래 주소를 열고 '이메일 확인하기'를 눌러 주세요. 24시간 안에 확인하면 돼요.\n\n"
            f"{link}\n\n"
            "가입한 적이 없다면 이 메일은 무시해 주세요. 아무 일도 일어나지 않아요."
        ),
    )


def deletion_mail(to: str, link: str, grace_days: int) -> Mail:
    return Mail(
        to=to,
        subject="립랩 계정 삭제 확인",
        text=(
            "립랩 계정 삭제 요청을 받았어요.\n\n"
            "계정 주인이 맞다면 아래 주소를 열고 '계정 삭제 확인'을 눌러 주세요. 24시간 안에만 쓸 수 있어요.\n\n"
            f"{link}\n\n"
            f"누르면 계정이 바로 잠기고, {grace_days}일 안에는 로그인해서 되돌릴 수 있어요. 그 뒤에는 모두 지워져요.\n\n"
            "요청한 적이 없다면 이 메일은 무시해 주세요. 아무것도 지워지지 않아요."
        ),
    )
