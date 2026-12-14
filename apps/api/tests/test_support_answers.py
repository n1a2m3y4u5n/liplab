"""Support answers are read in the app; mail is opt-in and the operator sends it by hand (the server sends none)."""
from __future__ import annotations

from datetime import timedelta
from typing import Any

from conftest import PASSWORD, Harness, User
from liplab_api.ids import utcnow
from liplab_api.jobs.runner import run_due_jobs
from liplab_api.tools import support as tool


def _ticket(u: User, **over: Any):  # noqa: ANN202
    body: dict[str, Any] = {"category": "usage", "title": "소리가 작아요", "body": "보청기를 쓰면 소리가 작게 들려요."}
    body.update(over)
    return u.post("/support/tickets", body)


def _run(h: Harness, capsys: Any, *argv: str) -> tuple[int, str, str]:
    code = tool.main(list(argv), settings=h.settings)
    out = capsys.readouterr()
    return code, out.out, out.err


def test_signed_in_ticket_without_email_is_answered_in_the_app(h: Harness, user: User, capsys: Any) -> None:
    r = _ticket(user, wantsEmail=False)
    assert r.status_code == 201, r.text
    made = r.json()
    assert made["email"] is None and made["wantsEmail"] is False
    tid = made["id"]
    assert h.sql("SELECT email_enc, email_bidx, wants_email FROM support_tickets") == [(None, None, 0)]

    lst = user.get("/support/tickets").json()
    assert lst[0]["wantsEmail"] is False and lst[0]["ticketNo"] == made["ticketNo"]
    det = user.get(f"/support/tickets/{tid}").json()
    assert det["email"] is None and det["wantsEmail"] is False

    assert _run(h, capsys, "reply", made["ticketNo"], "앱 설정에서 소리 크기를 올려 보세요.")[0] == 0
    det = user.get(f"/support/tickets/{tid}").json()
    assert det["status"] == "answered" and det["messages"][1]["authorRole"] == "staff"
    assert h.sql("SELECT count(*) FROM jobs WHERE kind = 'mail.send'")[0][0] == 0

    # export and account deletion do not trip over the missing address
    exp = user.post("/me/export")
    assert exp.status_code == 200
    t = exp.json()["support_tickets"][0]
    assert t["email"] is None and t["wants_email"] is False and len(t["messages"]) == 2
    assert user.delete("/me", {"password": PASSWORD}).status_code == 202
    app = h.client.app

    async def run_purge():
        return await run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=10))

    h.call(run_purge)
    assert h.sql("SELECT count(*) FROM support_tickets")[0][0] == 0
    assert h.sql("SELECT count(*) FROM support_messages")[0][0] == 0


def test_signed_in_email_rules(h: Harness, user: User) -> None:
    plain = _ticket(user)  # nothing about email: an app-only ticket
    assert plain.status_code == 201 and plain.json()["wantsEmail"] is False and plain.json()["email"] is None
    assert _ticket(user, wantsEmail=True).status_code == 422  # wants mail but wrote no address
    assert _ticket(user, wantsEmail=True, email="  ").status_code == 422
    assert _ticket(user, wantsEmail=True, email="not-an-address").status_code == 422
    ok = _ticket(user, wantsEmail=True, email="reply-me@example.com")  # wants mail + address: kept, sealed
    assert ok.status_code == 201 and ok.json()["email"] == "reply-me@example.com" and ok.json()["wantsEmail"] is True
    det = user.get(f"/support/tickets/{ok.json()['id']}").json()
    assert det["email"] == "reply-me@example.com" and det["wantsEmail"] is True
    assert b"reply-me@example.com" not in h.raw_bytes()
    off = _ticket(user, wantsEmail=False, email="dont-keep@example.com")  # an address sent while mail is off is not kept
    assert off.status_code == 201 and off.json()["email"] is None and off.json()["wantsEmail"] is False
    assert h.sql("SELECT count(*) FROM support_tickets WHERE email_enc IS NOT NULL")[0][0] == 1
    old = _ticket(user, email="old-client@example.com")  # old clients: only an address sent -> mail wanted
    assert old.status_code == 201 and old.json()["wantsEmail"] is True and old.json()["email"] == "old-client@example.com"
    assert h.sql("SELECT count(*) FROM jobs WHERE kind = 'mail.send'")[0][0] == 0


def test_signed_out_ticket_needs_an_email(h: Harness) -> None:
    anon = User(h)
    assert _ticket(anon).status_code == 422
    assert _ticket(anon, wantsEmail=False).status_code == 422
    assert _ticket(anon, email="  ").status_code == 422
    assert h.sql("SELECT count(*) FROM support_tickets")[0][0] == 0
    ok = _ticket(anon, wantsEmail=False, email="visitor@example.com")  # "no mail" cannot be chosen without an app account
    assert ok.status_code == 201 and ok.json()["wantsEmail"] is True
    assert h.sql("SELECT wants_email FROM support_tickets") == [(1,)]


def test_user_message_reopens_answered_and_closed(h: Harness, user: User) -> None:
    tid = _ticket(user).json()["id"]
    for status in ("answered", "closed"):
        h.exec("UPDATE support_tickets SET status = ?", (status,))
        assert user.get(f"/support/tickets/{tid}").json()["status"] == status
        assert user.post(f"/support/tickets/{tid}/messages", {"body": "또 궁금해요"}).status_code == 201
        assert user.get(f"/support/tickets/{tid}").json()["status"] == "open"
    h.exec("UPDATE support_tickets SET status = 'in_progress'")
    assert user.post(f"/support/tickets/{tid}/messages", {"body": "추가로요"}).status_code == 201
    assert user.get(f"/support/tickets/{tid}").json()["status"] == "in_progress"


def test_support_tool_list_show_reply_mailed_close(h: Harness, user: User, capsys: Any) -> None:
    app_only = _ticket(user, title="앱에서만 답 받을래요", body="본문 하나", wantsEmail=False, includeAppInfo=True,
                       appInfo={"screenPath": "/help", "deviceKind": "mobile", "appVersion": "9.9"}).json()
    mail_me = _ticket(user, title="메일로도 받을래요", body="본문 둘", category="bug", wantsEmail=True, email="mailme@example.com").json()
    guest = _ticket(User(h), title="비로그인 문의", body="본문 셋", email="guest@example.com").json()
    capsys.readouterr()

    def run(*argv: str) -> tuple[int, str, str]:
        return _run(h, capsys, *argv)

    # list: default = open + in_progress; each line has the ticket no, kind, status, login or not, mail wanted
    code, out, _ = run("list")
    assert code == 0 and all(t["ticketNo"] in out for t in (app_only, mail_me, guest))
    line = next(ln for ln in out.splitlines() if mail_me["ticketNo"] in ln)
    assert "오류 신고" in line and "접수" in line and "로그인" in line and "메일 원함" in line and "보냈음" not in line
    assert "메일로도 받을래요" in line
    assert "비로그인" in next(ln for ln in out.splitlines() if guest["ticketNo"] in ln)
    assert "메일 원함" not in next(ln for ln in out.splitlines() if app_only["ticketNo"] in ln)

    # show: full thread, app info, attachment count, the address only when mail is wanted
    code, out, _ = run("show", app_only["ticketNo"].lower())
    assert code == 0 and "본문 하나" in out and "screenPath=/help" in out and "첨부 그림 0개" in out and "[사용자]" in out
    assert "받는 주소" not in out and "원하지 않음" in out
    code, out, _ = run("show", mail_me["id"])  # by uuid too
    assert code == 0 and "받는 주소: mailme@example.com" in out
    assert run("show", "LP-NOPE")[0] == 1

    # reply to an app-only ticket: saved for the app, no mail block
    code, out, _ = run("reply", app_only["ticketNo"], "설정에서 소리 크기를 올려 보세요.")
    assert code == 0 and "내 문의" in out and "회신 주소" not in out
    det = user.get(f"/support/tickets/{app_only['id']}").json()
    assert det["status"] == "answered" and det["messages"][-1]["authorRole"] == "staff"

    # reply to a ticket that wants mail: a copy-ready block with the reply address, the recipient and the text
    reply_file = h.db_path.parent / "reply.txt"
    reply_file.write_text("안녕하세요.\n로그를 확인했어요.\n다시 열어 보세요.", encoding="utf-8")
    code, out, _ = run("reply", mail_me["ticketNo"], "--file", str(reply_file), "--status", "in_progress")
    assert code == 0
    assert h.settings.support_email == "namyunsu1001@naver.com"
    assert f"보내는 주소(회신 주소): {h.settings.support_email}" in out
    assert "받는 사람: mailme@example.com" in out and f"제목: [립랩 문의 답변] {mail_me['ticketNo']}" in out
    assert "로그를 확인했어요." in out and f"support mailed {mail_me['ticketNo']}" in out
    assert sum(1 for ln in out.splitlines() if ln == "-" * 40) == 2
    assert user.get(f"/support/tickets/{mail_me['id']}").json()["status"] == "in_progress"

    # neither the address nor the reply text is in the database (sealed) or in the audit trail
    raw = h.raw_bytes()
    assert b"mailme@example.com" not in raw and "로그를 확인했어요".encode() not in raw and "소리 크기를 올려".encode() not in raw
    audits = " ".join(str(r) for r in h.sql("SELECT action, target, detail FROM audit_log WHERE action LIKE 'support.%'"))
    assert "support.staff_reply" in audits and "mailme" not in audits and "로그를" not in audits
    assert h.sql("SELECT count(*) FROM jobs WHERE kind = 'mail.send'")[0][0] == 0

    # mailed: marks the time (again = refresh); refused for tickets that did not ask for mail
    assert h.sql("SELECT mailed_at FROM support_tickets WHERE ticket_no = ?", (mail_me["ticketNo"],)) == [(None,)]
    code, out, _ = run("mailed", mail_me["ticketNo"])
    assert code == 0 and mail_me["ticketNo"] in out
    assert h.sql("SELECT mailed_at FROM support_tickets WHERE ticket_no = ?", (mail_me["ticketNo"],))[0][0] is not None
    assert run("mailed", mail_me["ticketNo"])[0] == 0
    code, out, _ = run("list", "--status", "in_progress")
    assert mail_me["ticketNo"] in out and "메일 원함·보냈음" in out and app_only["ticketNo"] not in out
    assert run("mailed", app_only["ticketNo"])[0] == 1

    # close
    assert run("close", guest["ticketNo"])[0] == 0
    assert h.sql("SELECT status FROM support_tickets WHERE ticket_no = ?", (guest["ticketNo"],)) == [("closed",)]
    assert guest["ticketNo"] not in run("list")[1]
    assert guest["ticketNo"] in run("list", "--status", "closed")[1]
    assert run("list", "--status", "all", "--n", "2")[1].count("LP-") == 2

    # replies need text and a real ticket
    assert run("reply", mail_me["ticketNo"])[0] == 1
    assert run("reply", "LP-NOPE", "안녕")[0] == 1
