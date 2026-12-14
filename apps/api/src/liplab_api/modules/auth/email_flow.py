"""Mailed links: confirm an email address (sign-up) and confirm an account deletion asked for on the public web page.

A link is a single-use token (only its SHA-256 is stored, 24 hours). The mail holds a link to a page with a button; the
button (a POST) is what spends the token, so a mail scanner that merely opens the link cannot use it up.

* ``POST /auth/email/verify/request``   signed in: send the confirmation mail again (3 an hour)
* ``POST /auth/email/verify/confirm``   ``{token}``: confirm (also what the page's button does)
* ``POST /account/delete-confirm``      ``{token}``: lock the account now, 7-day grace, then purge (like ``DELETE /me``)
"""
from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse
from pydantic import Field
from sqlalchemy import select, update

from ...deps import Ctx, get_anon_ctx, get_ctx, user_rate_limit
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...mail import deletion_mail, send_mail, verification_mail
from ...schemas import ApiModel, OkOut
from ...security.csrf import check_origin_if_present
from ...security.edge import read_capped
from ...security.ratelimit import ip_limit
from ...webpages import page
from ..privacy.models import DeletionRequest
from ..privacy.service import request_deletion
from .models import EmailToken, User
from .service import user_email

VERIFY, DELETE = "verify", "delete"

api_router = APIRouter(prefix="/auth/email", tags=["auth"])
delete_confirm_router = APIRouter(prefix="/account", tags=["privacy"])
page_router = APIRouter(include_in_schema=False)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def issue_token(ctx: Ctx, user: User, kind: str) -> str:
    """New token for ``user`` (older unused ones of the same kind are void). Not committed."""
    now = utcnow()
    await ctx.db.execute(
        update(EmailToken)
        .where(EmailToken.user_id == user.id, EmailToken.kind == kind, EmailToken.used_at.is_(None))
        .values(used_at=now)
    )
    token = secrets.token_urlsafe(32)
    ctx.db.add(
        EmailToken(
            id=uuid7(), user_id=user.id, kind=kind, token_hash=_hash(token), created_at=now,
            expires_at=now + timedelta(hours=ctx.settings.email_token_ttl_h),
        )
    )
    return token


async def send_verification(ctx: Ctx, user: User, email: str) -> bool:
    """Best effort: a failed mail never fails sign-up (the person can ask again)."""
    if user.email_verified_at is not None:
        return True
    token = await issue_token(ctx, user, VERIFY)
    await ctx.db.commit()
    link = f"{ctx.settings.public_base_url.rstrip('/')}/account/verify?token={token}"
    return await send_mail(ctx.state, verification_mail(email, link))


async def send_deletion_confirmation(ctx: Ctx, user: User, email: str) -> bool:
    token = await issue_token(ctx, user, DELETE)
    await ctx.db.commit()
    link = f"{ctx.settings.public_base_url.rstrip('/')}/account/delete/confirm?token={token}"
    return await send_mail(ctx.state, deletion_mail(email, link, ctx.settings.deletion_grace_days))


async def _spend(ctx: Ctx, token: str, kind: str) -> User:
    """Mark a token used and return its (active) user. Every failure is the same ``SUPPORT_TOKEN_INVALID``-style 400."""
    invalid = AppError(400, "EMAIL_TOKEN_INVALID")
    now = utcnow()
    row = (
        await ctx.db.execute(select(EmailToken).where(EmailToken.token_hash == _hash(token), EmailToken.kind == kind))
    ).scalar_one_or_none()
    if row is None or row.used_at is not None or row.expires_at <= now:
        raise invalid
    claimed = await ctx.db.execute(
        update(EmailToken).where(EmailToken.id == row.id, EmailToken.used_at.is_(None)).values(used_at=now)
    )
    if claimed.rowcount != 1:
        await ctx.db.rollback()
        raise invalid
    user = await ctx.db.get(User, row.user_id)
    if user is None or user.status != "active":
        await ctx.db.commit()
        raise invalid
    return user


async def confirm_email(ctx: Ctx, token: str) -> None:
    user = await _spend(ctx, token, VERIFY)
    if user.email_verified_at is None:
        user.email_verified_at = utcnow()
    await ctx.db.commit()
    await ctx.audit("auth.email_verified", actor_id=user.id, target=f"user:{user.id}")


async def confirm_deletion(ctx: Ctx, token: str) -> None:
    user = await _spend(ctx, token, DELETE)
    purge_after = await request_deletion(ctx.db, user, ctx.settings.deletion_grace_days)
    await ctx.db.execute(
        update(DeletionRequest)
        .where(DeletionRequest.user_id == user.id, DeletionRequest.status == "received")
        .values(status="confirmed")
    )
    await ctx.db.commit()
    await ctx.audit(
        "privacy.delete_request", actor_id=user.id, target=f"user:{user.id}",
        detail={"purge_after": purge_after.isoformat(), "via": "mail"},
    )


class TokenIn(ApiModel):
    token: str = Field(min_length=20, max_length=128)


@api_router.post("/verify/request", response_model=OkOut, dependencies=[Depends(user_rate_limit)])
async def email_verify_request(ctx: Ctx = Depends(get_ctx)) -> OkOut:
    ctx.state.limiter.check("auth.email", str(ctx.user.id))
    if ctx.user.email_verified_at is None:
        await send_verification(ctx, ctx.user, await user_email(ctx, ctx.user))
    return OkOut()


@api_router.post("/verify/confirm", response_model=OkOut, dependencies=[Depends(ip_limit("auth.email.confirm"))])
async def email_verify_confirm(body: TokenIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> OkOut:
    check_origin_if_present(request, ctx.settings)
    await confirm_email(ctx, body.token)
    return OkOut()


@delete_confirm_router.post("/delete-confirm", response_model=OkOut, dependencies=[Depends(ip_limit("auth.email.confirm"))])
async def account_delete_confirm(body: TokenIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> OkOut:
    check_origin_if_present(request, ctx.settings)
    await confirm_deletion(ctx, body.token)
    return OkOut()


# ---- pages (the mail links) ---------------------------------------------------------------------------------------------
_BAD = """<section>
<h2>이 주소는 쓸 수 없어요</h2>
<p>시간이 지났거나 이미 쓴 주소예요. 이메일 확인은 앱의 설정에서 다시 보낼 수 있고, 계정 삭제는 <a href="/account/delete">삭제 요청 화면</a>에서 다시 요청할 수 있어요.</p>
</section>"""

_VERIFY = """<section>
<h2>이메일을 확인할게요</h2>
<p>아래 버튼을 누르면 이 이메일 주소를 확인한 것으로 처리돼요.</p>
<form method="post" action="/account/verify">
<input type="hidden" name="token" value="{token}">
<button type="submit">이메일 확인하기</button>
</form>
</section>"""

_VERIFIED = """<section>
<h2>이메일을 확인했어요</h2>
<p>이제 앱으로 돌아가셔도 돼요.</p>
</section>"""

_DELETE = """<section>
<h2>계정 삭제를 확인해 주세요</h2>
<p>누르면 계정이 바로 잠기고, {days}일 안에는 로그인해서 되돌릴 수 있어요. {days}일이 지나면 계정과 연습 기록이 모두 지워져요.</p>
<form method="post" action="/account/delete/confirm">
<input type="hidden" name="token" value="{token}">
<button type="submit">계정 삭제 확인</button>
</form>
</section>"""

_DELETED = """<section>
<h2>삭제를 시작했어요</h2>
<p>계정이 잠겼어요. {days}일 안에 마음이 바뀌면 앱이나 웹에서 로그인해 되돌릴 수 있어요. 그 뒤에는 모두 지워져요.</p>
</section>"""


def _safe_token(value: str) -> str:
    """The token only ever goes back into a hidden field: keep URL-safe characters, nothing else."""
    return "".join(ch for ch in value if ch.isalnum() or ch in "-_")[:128]


async def _form_token(request: Request) -> str:
    from urllib.parse import parse_qs

    raw = (await read_capped(request, 2048)).decode("utf-8", errors="ignore")
    return _safe_token((parse_qs(raw).get("token") or [""])[0])


@page_router.get("/account/verify", response_class=HTMLResponse)
async def verify_page(token: str = "") -> HTMLResponse:
    if len(token) < 20:
        return page(_BAD, 400, "이메일 확인")
    return page(_VERIFY.format(token=_safe_token(token)), 200, "이메일 확인")


@page_router.post("/account/verify", response_class=HTMLResponse, dependencies=[Depends(ip_limit("auth.email.confirm"))])
async def verify_submit(request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> HTMLResponse:
    check_origin_if_present(request, ctx.settings)
    try:
        await confirm_email(ctx, await _form_token(request))
    except AppError as exc:
        if exc.code != "EMAIL_TOKEN_INVALID":
            raise
        return page(_BAD, 400, "이메일 확인")
    return page(_VERIFIED, 200, "이메일 확인")


@page_router.get("/account/delete/confirm", response_class=HTMLResponse)
async def delete_confirm_page(request: Request, token: str = "") -> HTMLResponse:
    if len(token) < 20:
        return page(_BAD, 400, "계정 삭제 확인")
    days = request.app.state.settings.deletion_grace_days
    return page(_DELETE.format(token=_safe_token(token), days=days), 200, "계정 삭제 확인")


@page_router.post("/account/delete/confirm", response_class=HTMLResponse, dependencies=[Depends(ip_limit("auth.email.confirm"))])
async def delete_confirm_submit(request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> HTMLResponse:
    check_origin_if_present(request, ctx.settings)
    try:
        await confirm_deletion(ctx, await _form_token(request))
    except AppError as exc:
        if exc.code != "EMAIL_TOKEN_INVALID":
            raise
        return page(_BAD, 400, "계정 삭제 확인")
    return page(_DELETED.format(days=ctx.settings.deletion_grace_days), 200, "계정 삭제 확인")
