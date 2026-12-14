"""Nothing personal reaches the logs: addresses, passwords, tokens, mail links, sentences (security review 2026-12)."""
from __future__ import annotations

import io
import logging
import struct
import wave


from conftest import API, PASSWORD, Harness, make_settings


class Quiet:
    """A mail backend that records without logging (the console backend logs links outside prod, on purpose)."""

    name = "quiet"

    def __init__(self) -> None:
        self.sent: list = []

    async def send(self, mail) -> bool:  # noqa: ANN001
        self.sent.append(mail)
        return True


def _wav() -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(b"".join(struct.pack("<h", int(6000 * ((i // 40) % 2 * 2 - 1))) for i in range(19200)))
    return buf.getvalue()


def test_flows_leave_no_personal_data_in_the_logs(harness_factory: Harness, caplog) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, scorer_ready_wait_s=0.0))
    h = harness_factory
    mailer = Quiet()
    h.client.app.state.mailer = mailer
    email = "private.person.4471@example.com"
    sentence = "머리가 아파요우리집"
    with caplog.at_level(logging.DEBUG):
        r = h.client.post(API + "/auth/token/signup", json={"email": email, "password": PASSWORD, "acceptTerms": True, "client": "android"})
        assert r.status_code == 201
        pair = r.json()
        bearer = {"Authorization": f"Bearer {pair['accessToken']}"}
        h.client.post(API + "/auth/token/login", json={"email": email, "password": "wrong-wrong-wrong", "client": "android"})
        refreshed = h.client.post(API + "/auth/token/refresh", json={"refreshToken": pair["refreshToken"]}).json()
        h.client.post(API + "/auth/token/refresh", json={"refreshToken": pair["refreshToken"]})  # replay
        h.client.post(API + "/account/delete-request", json={"email": email})
        h.settle()
        h.client.post(API + "/auth/token/signup", json={"email": email, "password": PASSWORD, "acceptTerms": True, "client": "ios"})
        lid = h.client.get(API + "/learners", headers={"Authorization": f"Bearer {refreshed['accessToken']}"})
        h.client.post(API + "/auth/token/revoke", json={"refreshToken": refreshed["refreshToken"]})
        del lid, bearer
    secrets_in_play = [
        email, email.split("@")[0], PASSWORD, "wrong-wrong-wrong", pair["accessToken"], pair["refreshToken"],
        refreshed["accessToken"], refreshed["refreshToken"], sentence,
    ]
    secrets_in_play += [m.text.split("token=")[1].split()[0] for m in mailer.sent if "token=" in m.text]
    text = "\n".join(f"{rec.name}: {rec.getMessage()}" for rec in caplog.records)
    for secret in secrets_in_play:
        assert secret not in text, f"leaked into a log line: {secret[:6]}…"
    assert mailer.sent, "the flows should have produced mail"


def test_prod_console_mail_backend_never_logs_links(harness_factory: Harness, caplog) -> None:
    """In prod the console backend is a drop box that says so; the link in the mail is a secret and is not written."""
    from liplab_api.mail import ConsoleMailer, Mail

    settings = make_settings(harness_factory.db_path, env="prod", cors_origins=["https://a.kr"], same_origins=["https://a.kr"],
                             public_base_url="https://a.kr")
    import asyncio

    with caplog.at_level(logging.DEBUG):
        asyncio.run(ConsoleMailer(settings).send(Mail("who@example.com", "s", "open https://a.kr/account/verify?token=abc123SECRET")))
    assert "abc123SECRET" not in caplog.text and "who@example.com" not in caplog.text
