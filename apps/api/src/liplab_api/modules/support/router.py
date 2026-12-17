from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, Response

from ...deps import Ctx, Principal, current_principal, get_anon_ctx, get_ctx, user_rate_limit
from ...errors import AppError
from ...security.crypto import blind_index
from ...security.csrf import check_origin_if_present
from ...security.edge import read_capped
from ...security.ratelimit import ip_limit, ip_subject
from .images import MAX_IMAGE_BYTES
from .models import SupportAttachment, SupportTicket
from .schemas import (
    AttachmentUploadOut,
    MessageCreateIn,
    SupportMessageOut,
    TicketCreatedOut,
    TicketCreateIn,
    TicketDetailOut,
    TicketLookupIn,
    TicketLookupMessageIn,
    TicketSummaryOut,
)
from .service import (
    add_message,
    create_ticket,
    list_user_tickets,
    lookup_ticket_by_token,
    open_attachment_bytes,
    render_ticket_detail,
    upload_attachment,
)

router = APIRouter(prefix="/support", tags=["support"])


async def _optional_principal(request: Request, ctx: Ctx) -> Principal | None:
    has_auth = bool(request.headers.get("authorization") or request.cookies.get(ctx.settings.cookie_name))
    if not has_auth:
        check_origin_if_present(request, ctx.settings)
        return None
    try:
        return await current_principal(request, ctx.db)
    except AppError as exc:
        if exc.code == "UNAUTHENTICATED":
            check_origin_if_present(request, ctx.settings)
            return None
        raise


@router.post("/attachments", response_model=AttachmentUploadOut, status_code=201, dependencies=[Depends(ip_limit("support.upload"))])
async def support_upload_attachment(
    request: Request,
    filename: str | None = None,
    ctx: Ctx = Depends(get_anon_ctx),
) -> AttachmentUploadOut:
    principal = await _optional_principal(request, ctx)
    ctx.principal = principal
    raw = await read_capped(request, MAX_IMAGE_BYTES)
    row, claim_token, clean_name = await upload_attachment(
        ctx, raw, filename, principal.user.id if principal else None
    )
    return AttachmentUploadOut(
        id=row.id,
        claim_token=claim_token,
        content_type=row.content_type,
        size_bytes=row.size_bytes,
        filename=clean_name,
    )


@router.post("/tickets", response_model=TicketCreatedOut, status_code=201)
async def support_create_ticket(
    body: TicketCreateIn,
    request: Request,
    ctx: Ctx = Depends(get_anon_ctx),
) -> TicketCreatedOut:
    principal = await _optional_principal(request, ctx)
    ctx.principal = principal
    if principal is not None:
        request.app.state.limiter.check("support.create.user", str(principal.user.id))
    else:
        request.app.state.limiter.check("support.create.ip", ip_subject(ctx.ip))
        if body.email:  # same per-address cap as the web /contact form, keyed by blind index (never the raw address)
            request.app.state.limiter.check(
                "support.create.email", blind_index(ctx.settings.bidx_key_bytes, body.email)
            )

    ticket, lookup_token = await create_ticket(
        ctx,
        user_id=principal.user.id if principal else None,
        email=body.email,
        wants_email=body.wants_email,
        category=body.category,
        title=body.title,
        body=body.body,
        attachments=[(a.id, a.claim_token) for a in body.attachments],
        include_app_info=body.include_app_info,
        app_info=body.app_info.model_dump(by_alias=True) if body.app_info else None,
    )
    assert ticket.access_token_expires_at is not None
    return TicketCreatedOut(
        id=ticket.id,
        ticket_no=ticket.ticket_no,
        category=ticket.category,  # type: ignore[arg-type]
        status=ticket.status,  # type: ignore[arg-type]
        email=body.email if ticket.wants_email else None,
        wants_email=ticket.wants_email,
        created_at=ticket.created_at,
        lookup_token=lookup_token,
        lookup_expires_at=ticket.access_token_expires_at,
    )


@router.get("/tickets", response_model=list[TicketSummaryOut], dependencies=[Depends(user_rate_limit)])
async def support_list_tickets(ctx: Ctx = Depends(get_ctx)) -> list[TicketSummaryOut]:
    rows = await list_user_tickets(ctx, ctx.user.id)
    return [TicketSummaryOut(**r) for r in rows]


@router.get("/tickets/{ticket_id}", response_model=TicketDetailOut, dependencies=[Depends(user_rate_limit)])
async def support_get_ticket(ticket_id: uuid.UUID, ctx: Ctx = Depends(get_ctx)) -> TicketDetailOut:
    ticket = await ctx.db.get(SupportTicket, ticket_id)
    if ticket is None or ticket.user_id != ctx.user.id:
        raise AppError(404, "NOT_FOUND")
    detail = await render_ticket_detail(ctx.db, ctx.keys, ticket)
    return TicketDetailOut(**detail)


@router.post(
    "/tickets/{ticket_id}/messages",
    response_model=SupportMessageOut,
    status_code=201,
    dependencies=[Depends(user_rate_limit)],
)
async def support_add_message(
    ticket_id: uuid.UUID, body: MessageCreateIn, ctx: Ctx = Depends(get_ctx)
) -> SupportMessageOut:
    ticket = await ctx.db.get(SupportTicket, ticket_id)
    if ticket is None or ticket.user_id != ctx.user.id:
        raise AppError(404, "NOT_FOUND")
    msg = await add_message(ctx.db, ctx.keys, ticket, role="user", body=body.body)
    await ctx.db.commit()
    await ctx.audit("support.message_add", target=f"ticket:{ticket.id}")
    return SupportMessageOut(id=msg.id, author_role="user", body=body.body.strip(), created_at=msg.created_at)


@router.post("/lookup", response_model=TicketDetailOut, dependencies=[Depends(ip_limit("support.lookup"))])
async def support_lookup_ticket(
    body: TicketLookupIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)
) -> TicketDetailOut:
    check_origin_if_present(request, ctx.settings)
    ticket = await lookup_ticket_by_token(ctx.db, body.ticket_no, body.token)
    detail = await render_ticket_detail(ctx.db, ctx.keys, ticket)
    return TicketDetailOut(**detail)


@router.post(
    "/lookup/messages",
    response_model=SupportMessageOut,
    status_code=201,
    dependencies=[Depends(ip_limit("support.lookup"))],
)
async def support_lookup_add_message(
    body: TicketLookupMessageIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)
) -> SupportMessageOut:
    check_origin_if_present(request, ctx.settings)
    ticket = await lookup_ticket_by_token(ctx.db, body.ticket_no, body.token)
    msg = await add_message(ctx.db, ctx.keys, ticket, role="user", body=body.body)
    await ctx.db.commit()
    await ctx.audit("support.message_add", actor_id=None, target=f"ticket:{ticket.id}")
    return SupportMessageOut(id=msg.id, author_role="user", body=body.body.strip(), created_at=msg.created_at)


@router.get("/tickets/{ticket_id}/attachments/{attachment_id}", dependencies=[Depends(user_rate_limit)])
async def support_get_attachment(
    ticket_id: uuid.UUID,
    attachment_id: uuid.UUID,
    ctx: Ctx = Depends(get_ctx),
) -> Response:
    ticket = await ctx.db.get(SupportTicket, ticket_id)
    if ticket is None or ticket.user_id != ctx.user.id:
        raise AppError(404, "NOT_FOUND")
    att = await ctx.db.get(SupportAttachment, attachment_id)
    if att is None or att.ticket_id != ticket.id:
        raise AppError(404, "NOT_FOUND")
    raw, _fname = await open_attachment_bytes(ctx.keys, att)
    return Response(raw, media_type=att.content_type)


@router.post("/lookup/attachments/{attachment_id}", dependencies=[Depends(ip_limit("support.lookup"))])
async def support_lookup_attachment(
    attachment_id: uuid.UUID,
    body: TicketLookupIn,
    request: Request,
    ctx: Ctx = Depends(get_anon_ctx),
) -> Response:
    """Fetch an anonymous ticket attachment via POST JSON body (never exposes the lookup token in URL query strings)."""
    check_origin_if_present(request, ctx.settings)
    ticket = await lookup_ticket_by_token(ctx.db, body.ticket_no, body.token)
    att = await ctx.db.get(SupportAttachment, attachment_id)
    if att is None or att.ticket_id != ticket.id:
        raise AppError(404, "NOT_FOUND")
    raw, _fname = await open_attachment_bytes(ctx.keys, att)
    return Response(raw, media_type=att.content_type)
