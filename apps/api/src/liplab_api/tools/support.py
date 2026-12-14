"""문의 운영 명령(관리 화면 없음). 서버 컴퓨터에서 명령 한 줄로 문의를 보고 답을 써요.

  python -m liplab_api.tools.support list [--status open|in_progress|answered|closed|all] [--n 30]   # 기본: 접수+확인 중
  python -m liplab_api.tools.support show <접수번호|uuid>              # 제목·본문·대화 전체, 앱 정보, 첨부 개수, 메일 원하면 받는 주소
  python -m liplab_api.tools.support reply <접수번호|uuid> "<답 글>" [--file 답.txt] [--status answered|in_progress]
  python -m liplab_api.tools.support mailed <접수번호|uuid>           # '메일로 회신했어요' 표시(다시 하면 시각을 갱신)
  python -m liplab_api.tools.support close <접수번호|uuid>            # 상태를 '닫힘'으로

답은 늘 앱 '내 문의'에 저장돼요(로그인한 문의). 서버는 메일을 보내지 않아요. 문의한 사람이 '메일로도 답 받기'를 켰거나(로그인 전
/contact 문의는 늘) 메일이 필요한 문의면, reply 가 복사해서 보낼 블록(보내는 회신 주소·받는 사람·제목·답 글)을 화면에 띄우고,
운영자가 지원 메일(LIPLAB_SUPPORT_EMAIL, 기본 namyunsu1001@naver.com)로 직접 회신한 뒤 `mailed` 로 표시해요.

LIPLAB_DATABASE_URL·LIPLAB_KEK_*(서버와 같게, desk: secrets\\api.env)가 필요해요. 받는 주소와 글은 이 화면에만 풀려 나오고,
로그·감사 기록에는 접수번호와 상태만 남아요. 보관 기간은 기존 규칙(support_retention_days) 그대로예요(docs/app/support.md).
"""
from __future__ import annotations

import argparse
import asyncio
import sys
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import Settings
from ..db import make_engine, make_sessionmaker
from ..ids import KST, utcnow
from ..modules.support.models import SupportAttachment, SupportMessage, SupportTicket
from ..modules.support.service import add_message
from ..security.audit import AuditWriter
from ..security.crypto import CryptoError, StaticKeyProvider
from ..security.keyring import OWNER_TICKET, KeyRing

UNREADABLE = "(글을 풀 수 없어요)"
MAX_REPLY = 4000
OPEN_STATUSES = ("open", "in_progress")
CATEGORY_LABELS = {"usage": "사용 방법", "bug": "오류 신고", "billing": "결제", "account": "로그인·계정", "suggestion": "의견·제안", "other": "그 밖"}
STATUS_LABELS = {"open": "접수", "in_progress": "확인 중", "answered": "답변 완료", "closed": "닫힘"}
ROLE_LABELS = {"user": "사용자", "staff": "운영자"}
RULE = "-" * 40


def _kst(t: Any) -> str:
    return t.astimezone(KST).strftime("%Y-%m-%d %H:%M")


def _one_line(text: str, n: int) -> str:
    flat = " ".join(text.split())
    return flat if len(flat) <= n else flat[: n - 1] + "…"


async def _open(keys: KeyRing, t: SupportTicket, column: str, blob: str | None) -> str | None:
    if blob is None:
        return None
    try:
        return await keys.open(OWNER_TICKET, t.id, "support_tickets", column, t.id, blob)
    except CryptoError:
        return UNREADABLE


async def find_ticket(db: AsyncSession, ref: str) -> SupportTicket | None:
    ref = ref.strip()
    try:
        return await db.get(SupportTicket, uuid.UUID(ref))
    except ValueError:
        return (await db.execute(select(SupportTicket).where(SupportTicket.ticket_no == ref.upper()))).scalar_one_or_none()


# ---- rendering (pure) ----------------------------------------------------------------------------------------------
def list_line(t: SupportTicket, title: str) -> str:
    mail = ""
    if t.wants_email:
        mail = "메일 원함·보냈음" if t.mailed_at else "메일 원함"
    parts = [
        t.ticket_no,
        _kst(t.created_at),
        CATEGORY_LABELS.get(t.category, t.category),
        STATUS_LABELS.get(t.status, t.status),
        "로그인" if t.user_id else "비로그인",
        mail or "-",
        _one_line(title, 80),
    ]
    return "  ".join(parts)


def reply_block(settings: Settings, ticket_no: str, to: str, body: str) -> str:
    """The text the operator copies into the support mailbox. Shown on screen only; never logged."""
    return "\n".join([
        "메일로도 답을 받기로 한 문의예요. 아래 내용을 지원 메일에서 보내 주세요.",
        "",
        f"보내는 주소(회신 주소): {settings.support_email}",
        f"받는 사람: {to}",
        f"제목: [립랩 문의 답변] {ticket_no}",
        RULE,
        body,
        RULE,
        f"보낸 뒤: python -m liplab_api.tools.support mailed {ticket_no}",
    ])


# ---- commands ------------------------------------------------------------------------------------------------------
async def cmd_list(db: AsyncSession, keys: KeyRing, args: argparse.Namespace) -> int:
    q = select(SupportTicket)
    if args.status == "all":
        pass
    elif args.status is None:
        q = q.where(SupportTicket.status.in_(OPEN_STATUSES))
    else:
        q = q.where(SupportTicket.status == args.status)
    q = q.order_by(SupportTicket.created_at.desc(), SupportTicket.id.desc()).limit(args.n)
    rows = (await db.execute(q)).scalars().all()
    if not rows:
        print("문의가 없어요.")
        return 0
    for t in rows:
        print(list_line(t, await _open(keys, t, "title_enc", t.title_enc) or ""))
    return 0


async def cmd_show(db: AsyncSession, keys: KeyRing, args: argparse.Namespace) -> int:
    t = await find_ticket(db, args.ticket)
    if t is None:
        return _missing(args.ticket)
    title = await _open(keys, t, "title_enc", t.title_enc) or ""
    app_info = None
    if t.app_info_enc is not None:
        try:
            app_info = await keys.open_json(OWNER_TICKET, t.id, "support_tickets", "app_info_enc", t.id, t.app_info_enc)
        except CryptoError:
            app_info = {"": UNREADABLE}
    att = (await db.execute(select(func.count()).select_from(SupportAttachment).where(SupportAttachment.ticket_id == t.id))).scalar_one()
    out = [
        f"{t.ticket_no}  {CATEGORY_LABELS.get(t.category, t.category)}  {STATUS_LABELS.get(t.status, t.status)}  {'로그인' if t.user_id else '비로그인'}",
        f"받은 때 {_kst(t.created_at)}  ·  마지막 변화 {_kst(t.updated_at)}",
        f"제목: {title}",
        f"첨부 그림 {att}개",
    ]
    if app_info:
        out.append("앱 정보: " + ", ".join(f"{k}={v}" for k, v in app_info.items()))
    if t.wants_email:
        to = await _open(keys, t, "email_enc", t.email_enc)
        out.append(f"메일로도 답 받기: 원함 ({'보냈음 ' + _kst(t.mailed_at) if t.mailed_at else '아직 안 보냄'})")
        out.append(f"받는 주소: {to or '(없음)'}")
    else:
        out.append("메일로도 답 받기: 원하지 않음 (앱 '내 문의'에서 봐요)")
    out += ["", RULE]
    msgs = (await db.execute(select(SupportMessage).where(SupportMessage.ticket_id == t.id).order_by(SupportMessage.created_at, SupportMessage.id))).scalars().all()
    for m in msgs:
        try:
            text = await keys.open(OWNER_TICKET, t.id, "support_messages", "body_enc", m.id, m.body_enc)
        except CryptoError:
            text = UNREADABLE
        out += [f"[{ROLE_LABELS.get(m.author_role, m.author_role)}] {_kst(m.created_at)}", text, ""]
    print("\n".join(out).rstrip())
    return 0


def _missing(ref: str) -> int:
    print(f"문의를 찾을 수 없어요: {ref}", file=sys.stderr)
    return 1


def _reply_text(args: argparse.Namespace) -> str | None:
    if args.file:
        return Path(args.file).read_text(encoding="utf-8").strip()
    return (args.message or "").strip() or None


async def cmd_reply(db: AsyncSession, keys: KeyRing, audit: AuditWriter, settings: Settings, args: argparse.Namespace) -> int:
    text = _reply_text(args)
    if not text:
        print("답 글이 없어요. 글을 따옴표로 적거나 --file 로 파일을 주세요.", file=sys.stderr)
        return 1
    if len(text) > MAX_REPLY:
        print(f"답 글이 너무 길어요({len(text)}자). {MAX_REPLY}자까지예요.", file=sys.stderr)
        return 1
    t = await find_ticket(db, args.ticket)
    if t is None:
        return _missing(args.ticket)
    to = await _open(keys, t, "email_enc", t.email_enc) if t.wants_email else None
    await add_message(db, keys, t, role="staff", body=text, new_status=args.status)
    await db.commit()
    await audit.write("support.staff_reply", actor_id=None, target=f"ticket:{t.id}", detail={"ticket_no": t.ticket_no, "status": args.status})
    print(f"답을 저장했어요: {t.ticket_no} ({STATUS_LABELS[args.status]})")
    if t.wants_email and to:
        print()
        print(reply_block(settings, t.ticket_no, to, text))
    elif t.wants_email:
        print("메일로도 받기를 원한 문의인데 받는 주소를 풀 수 없어요. show 로 확인해 주세요.", file=sys.stderr)
    else:
        print("앱 '내 문의'에 답이 보여요.")
    return 0


async def cmd_mailed(db: AsyncSession, audit: AuditWriter, args: argparse.Namespace) -> int:
    t = await find_ticket(db, args.ticket)
    if t is None:
        return _missing(args.ticket)
    if not t.wants_email:
        print(f"{t.ticket_no} 는 메일로도 받기를 원하지 않은 문의예요. 앱 '내 문의'에서 봐요.", file=sys.stderr)
        return 1
    t.mailed_at = utcnow()
    await db.commit()
    await audit.write("support.mailed", actor_id=None, target=f"ticket:{t.id}", detail={"ticket_no": t.ticket_no})
    print(f"메일로 회신했다고 표시했어요: {t.ticket_no} ({_kst(t.mailed_at)})")
    return 0


async def cmd_close(db: AsyncSession, audit: AuditWriter, args: argparse.Namespace) -> int:
    t = await find_ticket(db, args.ticket)
    if t is None:
        return _missing(args.ticket)
    t.status = "closed"
    t.updated_at = utcnow()
    await db.commit()
    await audit.write("support.close", actor_id=None, target=f"ticket:{t.id}", detail={"ticket_no": t.ticket_no})
    print(f"닫았어요: {t.ticket_no}")
    return 0


async def run(args: argparse.Namespace, settings: Settings | None = None) -> int:
    settings = settings or Settings()
    settings.validate_runtime()
    engine = make_engine(settings.database_url, pool_size=2, max_overflow=0)
    maker = make_sessionmaker(engine)
    provider = StaticKeyProvider(settings.keks, settings.kek_active)
    audit = AuditWriter(maker, settings.ip_hmac_key_bytes)
    try:
        async with maker() as db:
            keys = KeyRing(db, provider)
            if args.cmd == "list":
                return await cmd_list(db, keys, args)
            if args.cmd == "show":
                return await cmd_show(db, keys, args)
            if args.cmd == "reply":
                return await cmd_reply(db, keys, audit, settings, args)
            if args.cmd == "mailed":
                return await cmd_mailed(db, audit, args)
            return await cmd_close(db, audit, args)
    finally:
        await engine.dispose()


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="liplab_api.tools.support")
    sub = ap.add_subparsers(dest="cmd", required=True)
    lst = sub.add_parser("list")
    lst.add_argument("--status", choices=("open", "in_progress", "answered", "closed", "all"), default=None, help="기본: 접수+확인 중")
    lst.add_argument("--n", type=int, default=30)
    sub.add_parser("show").add_argument("ticket", help="접수번호(LP-…) 또는 uuid")
    rp = sub.add_parser("reply")
    rp.add_argument("ticket", help="접수번호(LP-…) 또는 uuid")
    rp.add_argument("message", nargs="?", help="답 글(따옴표). 길면 --file")
    rp.add_argument("--file", help="답 글이 든 UTF-8 파일")
    rp.add_argument("--status", choices=("answered", "in_progress"), default="answered")
    sub.add_parser("mailed").add_argument("ticket", help="접수번호(LP-…) 또는 uuid")
    sub.add_parser("close").add_argument("ticket", help="접수번호(LP-…) 또는 uuid")
    return ap


async def reply_ticket(ticket_ref: str, body: str, status: str = "answered", settings: Settings | None = None) -> str:
    """Programmatic reply (used by scripts/support_reply.py). Returns the ticket number; raises SystemExit when it is not found."""
    args = argparse.Namespace(cmd="reply", ticket=ticket_ref, message=body, file=None, status=status)
    settings = settings or Settings()
    if await run(args, settings) != 0:
        raise SystemExit(f"Ticket not found or reply refused: {ticket_ref}")
    engine = make_engine(settings.database_url, pool_size=2, max_overflow=0)
    try:
        async with make_sessionmaker(engine)() as db:
            t = await find_ticket(db, ticket_ref)
            assert t is not None
            return t.ticket_no
    finally:
        await engine.dispose()


def main(argv: list[str] | None = None, settings: Settings | None = None) -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
        sys.stderr.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    except (AttributeError, ValueError):
        pass
    return asyncio.run(run(build_parser().parse_args(argv), settings))


if __name__ == "__main__":
    raise SystemExit(main())
