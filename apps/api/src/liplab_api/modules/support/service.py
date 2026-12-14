"""Support tickets, encrypted messages, EXIF-stripped image attachments, and staff reply.

Answers are read in the app ('내 문의'). The server never sends mail: when a ticket has ``wants_email`` the operator
replies from the support mailbox by hand (``python -m liplab_api.tools.support``, docs/app/support.md).
"""
from __future__ import annotations

import hmac
import os
import re
import secrets
import uuid
from datetime import timedelta
from pathlib import Path
from typing import Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ...config import API_ROOT
from ...deps import Ctx, token_hash
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...jobs.models import Job
from ...security.crypto import NONCE_LEN, blind_index, field_aad
from ...security.keyring import OWNER_ATTACHMENT, OWNER_TICKET, KeyRing
from .images import MAX_ATTACHMENTS_PER_TICKET, validate_and_strip_image
from .models import SupportAttachment, SupportMessage, SupportTicket

MAIL_SEND_JOB = "mail.send"
_SAFE_FILENAME = re.compile(r"[^A-Za-z0-9가-힣._ -]")


def _sanitize_filename(raw: str | None, content_type: str) -> str:
    ext = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}.get(content_type, ".bin")
    base = Path(raw or f"image{ext}").name.strip()
    base = _SAFE_FILENAME.sub("_", base)[:80]
    return base or f"image{ext}"


def _make_ticket_no() -> str:
    stamp = utcnow().strftime("%Y%m%d")
    suffix = secrets.token_hex(3).upper()
    return f"LP-{stamp}-{suffix}"


def _encrypt_blob(dek: bytes, data: bytes, att_id: uuid.UUID) -> bytes:
    nonce = os.urandom(NONCE_LEN)
    aad = field_aad("support_attachments", "data_enc", str(att_id)).encode("utf-8")
    return nonce + AESGCM(dek).encrypt(nonce, data, aad)


def _decrypt_blob(dek: bytes, blob: bytes, att_id: uuid.UUID) -> bytes:
    aad = field_aad("support_attachments", "data_enc", str(att_id)).encode("utf-8")
    return AESGCM(dek).decrypt(blob[:NONCE_LEN], blob[NONCE_LEN:], aad)


async def upload_attachment(
    ctx: Ctx,
    raw: bytes,
    filename: str | None,
    uploader_user_id: uuid.UUID | None,
) -> tuple[SupportAttachment, str, str]:
    mime, clean_bytes = validate_and_strip_image(raw)
    clean_name = _sanitize_filename(filename, mime)
    att_id = uuid7()
    claim_token = secrets.token_urlsafe(24)

    dek = await ctx.keys.create(OWNER_ATTACHMENT, att_id)
    fname_enc = await ctx.keys.seal(OWNER_ATTACHMENT, att_id, "support_attachments", "filename_enc", att_id, clean_name)
    data_enc = _encrypt_blob(dek, clean_bytes, att_id)

    row = SupportAttachment(
        id=att_id,
        ticket_id=None,
        uploader_user_id=uploader_user_id,
        claim_token_hash=token_hash(claim_token),
        content_type=mime,
        size_bytes=len(clean_bytes),
        filename_enc=fname_enc,
        data_enc=data_enc,
        created_at=utcnow(),
    )
    ctx.db.add(row)
    await ctx.db.commit()
    await ctx.audit("support.attachment_upload", target=f"attachment:{att_id}", detail={"mime": mime, "bytes": len(clean_bytes)})
    return row, claim_token, clean_name


def resolve_email(user_id: uuid.UUID | None, email: str | None, wants_email: bool | None) -> tuple[str | None, bool]:
    """(address to keep, wants_email). Signed in: the address is kept only when the person asked for mail too.
    Signed out: no app account to read the answer in, so the address is required."""
    clean = (email or "").strip() or None
    if user_id is None:
        if clean is None:
            raise AppError(422, "VALIDATION_FAILED", "로그인하지 않으면 답을 받을 이메일이 꼭 필요해요.")
        return clean, True
    wants = bool(clean) if wants_email is None else wants_email  # 옛 클라이언트: 이메일만 보내면 메일도 원한 것
    if wants and clean is None:
        raise AppError(422, "VALIDATION_FAILED", "메일로도 답을 받으려면 이메일을 적어 주세요.")
    return (clean if wants else None), wants


async def create_ticket(
    ctx: Ctx,
    *,
    user_id: uuid.UUID | None,
    email: str | None,
    wants_email: bool | None = None,
    category: str,
    title: str,
    body: str,
    attachments: list[tuple[uuid.UUID, str]],
    include_app_info: bool,
    app_info: dict[str, Any] | None,
) -> tuple[SupportTicket, str]:
    if len(attachments) > MAX_ATTACHMENTS_PER_TICKET:
        raise AppError(422, "VALIDATION_FAILED", "첨부 그림은 최대 3장까지 올릴 수 있어요.")

    now = utcnow()
    ticket_id = uuid7()
    ticket_no = _make_ticket_no()
    clean_email, wants = resolve_email(user_id, email, wants_email)
    clean_title = title.strip()
    clean_body = body.strip()
    if not clean_title or not clean_body:
        raise AppError(422, "VALIDATION_FAILED")

    lookup_token = secrets.token_urlsafe(32)
    lookup_expires = now + timedelta(days=ctx.settings.support_token_days)
    retention_until = now + timedelta(days=ctx.settings.support_retention_days)

    await ctx.keys.create(OWNER_TICKET, ticket_id)
    email_enc = (
        await ctx.keys.seal(OWNER_TICKET, ticket_id, "support_tickets", "email_enc", ticket_id, clean_email)
        if clean_email
        else None
    )
    title_enc = await ctx.keys.seal(OWNER_TICKET, ticket_id, "support_tickets", "title_enc", ticket_id, clean_title)
    body_enc = await ctx.keys.seal(OWNER_TICKET, ticket_id, "support_tickets", "body_enc", ticket_id, clean_body)
    app_info_enc = None
    if include_app_info and app_info:
        filtered = {k: v for k, v in app_info.items() if v}
        if filtered:
            app_info_enc = await ctx.keys.seal_json(
                OWNER_TICKET, ticket_id, "support_tickets", "app_info_enc", ticket_id, filtered
            )

    ticket = SupportTicket(
        id=ticket_id,
        ticket_no=ticket_no,
        user_id=user_id,
        email_bidx=blind_index(ctx.settings.bidx_key_bytes, clean_email) if clean_email else None,
        email_enc=email_enc,
        wants_email=wants,
        category=category,
        title_enc=title_enc,
        body_enc=body_enc,
        app_info_enc=app_info_enc,
        status="open",
        access_token_hash=token_hash(lookup_token),
        access_token_expires_at=lookup_expires,
        retention_until=retention_until,
        created_at=now,
        updated_at=now,
    )
    ctx.db.add(ticket)
    await ctx.db.flush()

    msg_id = uuid7()
    msg_enc = await ctx.keys.seal(OWNER_TICKET, ticket_id, "support_messages", "body_enc", msg_id, clean_body)
    ctx.db.add(SupportMessage(id=msg_id, ticket_id=ticket_id, author_role="user", body_enc=msg_enc, created_at=now))

    # Claim up to 3 uploaded attachments (verify claim_token_hash + unattached + owner match)
    seen_ids: set[uuid.UUID] = set()
    for att_id, claim_tok in attachments:
        if att_id in seen_ids:
            continue
        seen_ids.add(att_id)
        att = await ctx.db.get(SupportAttachment, att_id)
        if att is None or att.ticket_id is not None:
            raise AppError(400, "BAD_REQUEST", "유효하지 않은 첨부 그림이에요.")
        if att.uploader_user_id is not None and att.uploader_user_id != user_id:
            raise AppError(404, "NOT_FOUND")
        if not hmac.compare_digest(att.claim_token_hash, token_hash(claim_tok)):
            raise AppError(403, "FORBIDDEN")
        res = await ctx.db.execute(
            update(SupportAttachment)
            .where(SupportAttachment.id == att_id, SupportAttachment.ticket_id.is_(None))
            .values(ticket_id=ticket_id)
        )
        if res.rowcount != 1:
            raise AppError(409, "CONFLICT", "이미 사용된 첨부 그림이에요.")

    await ctx.db.commit()
    await ctx.audit(
        "support.ticket_create",
        actor_id=user_id,
        target=f"ticket:{ticket_id}",
        detail={"category": category, "attachments": len(seen_ids), "app_info": app_info_enc is not None, "wants_email": wants},
    )
    return ticket, lookup_token


async def list_user_tickets(ctx: Ctx, user_id: uuid.UUID) -> list[dict[str, Any]]:
    tickets = (
        await ctx.db.execute(
            select(SupportTicket).where(SupportTicket.user_id == user_id).order_by(SupportTicket.updated_at.desc())
        )
    ).scalars().all()
    out: list[dict[str, Any]] = []
    for t in tickets:
        cnt = (
            await ctx.db.execute(select(func.count()).select_from(SupportMessage).where(SupportMessage.ticket_id == t.id))
        ).scalar_one()
        title = await ctx.keys.open(OWNER_TICKET, t.id, "support_tickets", "title_enc", t.id, t.title_enc)
        out.append({
            "id": t.id,
            "ticket_no": t.ticket_no,
            "category": t.category,
            "title": title,
            "status": t.status,
            "wants_email": t.wants_email,
            "created_at": t.created_at,
            "updated_at": t.updated_at,
            "message_count": cnt,
        })
    return out


async def render_ticket_detail(db: AsyncSession, keys: KeyRing, ticket: SupportTicket) -> dict[str, Any]:
    email = (
        await keys.open(OWNER_TICKET, ticket.id, "support_tickets", "email_enc", ticket.id, ticket.email_enc)
        if ticket.email_enc is not None
        else None
    )
    title = await keys.open(OWNER_TICKET, ticket.id, "support_tickets", "title_enc", ticket.id, ticket.title_enc)
    app_info = (
        await keys.open_json(OWNER_TICKET, ticket.id, "support_tickets", "app_info_enc", ticket.id, ticket.app_info_enc)
        if ticket.app_info_enc is not None
        else None
    )
    msgs = (
        await db.execute(
            select(SupportMessage).where(SupportMessage.ticket_id == ticket.id).order_by(SupportMessage.created_at.asc())
        )
    ).scalars().all()
    messages_out = [
        {
            "id": m.id,
            "author_role": m.author_role,
            "body": await keys.open(OWNER_TICKET, ticket.id, "support_messages", "body_enc", m.id, m.body_enc),
            "created_at": m.created_at,
        }
        for m in msgs
    ]
    atts = (
        await db.execute(
            select(SupportAttachment).where(SupportAttachment.ticket_id == ticket.id).order_by(SupportAttachment.created_at.asc())
        )
    ).scalars().all()
    attachments_out = [
        {
            "id": a.id,
            "content_type": a.content_type,
            "size_bytes": a.size_bytes,
            "filename": await keys.open(OWNER_ATTACHMENT, a.id, "support_attachments", "filename_enc", a.id, a.filename_enc),
        }
        for a in atts
    ]
    return {
        "id": ticket.id,
        "ticket_no": ticket.ticket_no,
        "category": ticket.category,
        "title": title,
        "status": ticket.status,
        "email": email,
        "wants_email": ticket.wants_email,
        "app_info": app_info,
        "created_at": ticket.created_at,
        "updated_at": ticket.updated_at,
        "messages": messages_out,
        "attachments": attachments_out,
    }


async def lookup_ticket_by_token(db: AsyncSession, ticket_no: str, raw_token: str) -> SupportTicket:
    ticket = (
        await db.execute(select(SupportTicket).where(SupportTicket.ticket_no == ticket_no.strip().upper()))
    ).scalar_one_or_none()
    now = utcnow()
    if (
        ticket is None
        or not ticket.access_token_hash
        or ticket.access_token_expires_at is None
        or ticket.access_token_expires_at <= now
    ):
        raise AppError(404, "SUPPORT_TOKEN_INVALID")
    if not hmac.compare_digest(ticket.access_token_hash, token_hash(raw_token.strip())):
        raise AppError(404, "SUPPORT_TOKEN_INVALID")
    return ticket


async def add_message(
    db: AsyncSession,
    keys: KeyRing,
    ticket: SupportTicket,
    *,
    role: str,
    body: str,
    new_status: str | None = None,
) -> SupportMessage:
    clean_body = body.strip()
    if not clean_body:
        raise AppError(422, "VALIDATION_FAILED")
    now = utcnow()
    msg_id = uuid7()
    body_enc = await keys.seal(OWNER_TICKET, ticket.id, "support_messages", "body_enc", msg_id, clean_body)
    msg = SupportMessage(id=msg_id, ticket_id=ticket.id, author_role=role, body_enc=body_enc, created_at=now)
    db.add(msg)
    if new_status:
        ticket.status = new_status
    elif role == "user" and ticket.status in ("answered", "closed"):
        ticket.status = "open"
    ticket.updated_at = now
    await db.flush()
    return msg


async def open_attachment_bytes(keys: KeyRing, att: SupportAttachment) -> tuple[bytes, str]:
    dek = await keys.get(OWNER_ATTACHMENT, att.id)
    raw = _decrypt_blob(dek, att.data_enc, att.id)
    fname = await keys.open(OWNER_ATTACHMENT, att.id, "support_attachments", "filename_enc", att.id, att.filename_enc)
    return raw, fname


async def purge_ticket(db: AsyncSession, keys: KeyRing, ticket_id: uuid.UUID) -> None:
    att_ids = (
        await db.execute(select(SupportAttachment.id).where(SupportAttachment.ticket_id == ticket_id))
    ).scalars().all()
    for aid in att_ids:
        await keys.destroy(OWNER_ATTACHMENT, aid)
    await db.execute(delete(SupportAttachment).where(SupportAttachment.ticket_id == ticket_id))
    await db.execute(delete(SupportMessage).where(SupportMessage.ticket_id == ticket_id))
    await db.execute(delete(SupportTicket).where(SupportTicket.id == ticket_id))
    await keys.destroy(OWNER_TICKET, ticket_id)
    await db.flush()


async def export_user_tickets(db: AsyncSession, keys: KeyRing, user_id: uuid.UUID) -> list[dict[str, Any]]:
    tickets = (
        await db.execute(select(SupportTicket).where(SupportTicket.user_id == user_id).order_by(SupportTicket.created_at.asc()))
    ).scalars().all()
    out: list[dict[str, Any]] = []
    for t in tickets:
        detail = await render_ticket_detail(db, keys, t)
        out.append({
            "id": str(detail["id"]),
            "ticket_no": detail["ticket_no"],
            "category": detail["category"],
            "title": detail["title"],
            "status": detail["status"],
            "email": detail["email"],
            "wants_email": detail["wants_email"],
            "app_info": detail["app_info"],
            "created_at": detail["created_at"].isoformat(),
            "updated_at": detail["updated_at"].isoformat(),
            "messages": [
                {
                    "id": str(m["id"]),
                    "author_role": m["author_role"],
                    "body": m["body"],
                    "created_at": m["created_at"].isoformat(),
                }
                for m in detail["messages"]
            ],
            "attachments": [
                {
                    "id": str(a["id"]),
                    "content_type": a["content_type"],
                    "size_bytes": a["size_bytes"],
                    "filename": a["filename"],
                }
                for a in detail["attachments"]
            ],
        })
    return out


async def write_mail_outbox_file(db: AsyncSession, keys: KeyRing, job: Job, outbox_dir: Path | None = None) -> str:
    """Old queued ``mail.send`` jobs (from before the server stopped mailing): writes a JSON file to var/mail_outbox, sends nothing."""
    import json

    ticket_id = uuid.UUID(job.payload["ticket_id"])
    ticket = await db.get(SupportTicket, ticket_id)
    if ticket is None:
        return "gone"
    if ticket.email_enc is None:
        return "no_email"
    email = await keys.open(OWNER_TICKET, ticket.id, "support_tickets", "email_enc", ticket.id, ticket.email_enc)
    dest = outbox_dir or (API_ROOT / "var" / "mail_outbox")
    dest.mkdir(parents=True, exist_ok=True)
    template = str(job.payload.get("template", "ticket_received"))
    payload = {
        "job_id": str(job.id),
        "template": template,
        "ticket_no": ticket.ticket_no,
        "status": ticket.status,
        "to_domain": email.split("@", 1)[-1] if "@" in email else "",
        "queued_at": utcnow().isoformat(),
    }
    (dest / f"{ticket.ticket_no}-{template}-{job.id}.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return "written"
