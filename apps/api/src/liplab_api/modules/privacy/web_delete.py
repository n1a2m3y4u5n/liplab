"""Public "delete my account" request: a plain page (``GET /account/delete``) and ``POST /api/v1/account/delete-request``.

Google Play wants a web address where someone who no longer has the app can ask for deletion. Signed-in people use
``DELETE /me`` (app and web settings) and need none of this. A request here is only *recorded* (the email's blind
index, never the address) and never deletes anything by itself: the owner is confirmed first, by mail once the mail
service exists, until then through support. The answer is always the same, so the form cannot be used to find out
who has an account.
"""
from __future__ import annotations

import hashlib
import hmac
import asyncio
import logging
from datetime import timedelta
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse
from pydantic import Field, field_validator
from sqlalchemy import select

from ...deps import Ctx, get_anon_ctx
from ...errors import AppError
from ...ids import utcnow
from ...schemas import ApiModel
from ...security.crypto import blind_index
from ...security.csrf import check_origin_if_present
from ...security.edge import read_capped
from ...security.ratelimit import ip_limit
from ...webpages import page
from ..auth.models import User
from ..auth.schemas import _email
from .models import DeletionRequest

api_router = APIRouter(prefix="/account", tags=["privacy"])
page_router = APIRouter(include_in_schema=False)

DUPLICATE_WINDOW = timedelta(hours=24)
log = logging.getLogger("liplab.account")


class DeleteRequestIn(ApiModel):
    email: str = Field(min_length=3, max_length=254)

    _v_email = field_validator("email")(_email)


class DeleteRequestOut(ApiModel):
    received: bool = True
    message: str = "요청을 받았어요. 이 이메일로 가입한 계정이 있으면 확인 메일을 보내요. 메일의 확인 버튼을 눌러야 삭제가 시작돼요."


async def record_request(ctx: Ctx, email: str) -> None:
    """Accept a deletion request. Everything that depends on whether the address has an account (the lookup, the row, the
    mail) happens in a background task with its own database session, so the answer and its timing are the same for
    every address and the form cannot be used to find out who has an account."""
    settings = ctx.settings
    bidx = blind_index(settings.bidx_key_bytes, email)
    ctx.state.limiter.check("account.delete_request.email", bidx)  # a stranger cannot flood one person's address
    task = asyncio.create_task(_process(ctx, bidx, email.strip()))
    background = ctx.state.__dict__.setdefault("background", set())
    background.add(task)  # keep a reference: a task nobody holds can be collected half way
    task.add_done_callback(background.discard)


async def drain_background(state) -> None:  # noqa: ANN001
    """Wait for requests accepted so far to finish processing (tests, graceful shutdown)."""
    while getattr(state, "background", None):
        await asyncio.gather(*list(state.background), return_exceptions=True)


async def _process(request_ctx: Ctx, bidx: str, email: str) -> None:
    try:
        async with request_ctx.state.sessionmaker() as db:
            ctx = Ctx(request=request_ctx.request, db=db, settings=request_ctx.settings)
            now = utcnow()
            recent = (
                await db.execute(
                    select(DeletionRequest.id).where(
                        DeletionRequest.email_bidx == bidx, DeletionRequest.created_at > now - DUPLICATE_WINDOW
                    )
                )
            ).first()
            if recent is None:
                user = (await db.execute(select(User).where(User.email_bidx == bidx))).scalar_one_or_none()
                ip_hmac = hmac.new(ctx.settings.ip_hmac_key_bytes, ctx.ip.encode(), hashlib.sha256).hexdigest()
                db.add(DeletionRequest(email_bidx=bidx, user_id=user.id if user else None, status="received", ip_hmac=ip_hmac))
                await db.commit()
                if user is not None and user.status == "active":
                    from ..auth.email_flow import send_deletion_confirmation

                    await send_deletion_confirmation(ctx, user, email)  # a mail that fails to send changes nothing here
            await ctx.audit("account.delete_request", target=f"bidx:{bidx[:12]}")
    except Exception as exc:  # noqa: BLE001 - nobody is waiting for this; log the type only
        log.error("deletion request processing failed: %s", type(exc).__name__)


@api_router.post(
    "/delete-request", response_model=DeleteRequestOut, status_code=202, dependencies=[Depends(ip_limit("account.delete_request"))]
)
async def account_delete_request(body: DeleteRequestIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> DeleteRequestOut:
    check_origin_if_present(request, ctx.settings)
    await record_request(ctx, body.email)
    return DeleteRequestOut()


# ---- the page ---------------------------------------------------------------------------------------------------------
_FORM = """<section>
<h2>앱에서 바로 지우기</h2>
<p>앱에 로그인할 수 있다면 <strong>설정 &gt; 내 계정 &gt; 탈퇴하기</strong>에서 바로 지울 수 있어요. 지우면 계정이 바로 잠기고, 7일 안에는 되돌릴 수 있어요. 7일이 지나면 모두 지워져요.</p>
<p>이메일 없이 카카오 같은 소셜 계정으로 가입했다면 확인 메일을 받을 주소가 없어요. 앱을 다시 설치하거나 <a href="/">이 사이트</a>에서 같은 소셜 계정으로 로그인한 뒤, 같은 자리에서 <strong>‘삭제’</strong>를 적으면 지워져요.</p>
</section>
<section>
<h2>로그인할 수 없을 때</h2>
<p>앱을 지웠거나 로그인할 수 없다면 가입한 이메일 주소를 적어 주세요. 그 주소로 확인 메일을 보내요. 메일의 확인 버튼을 눌러야 삭제가 시작되고, 그 전에는 아무것도 지워지지 않아요.</p>
{error}
<form method="post" action="/account/delete">
<label for="email">가입한 이메일 주소</label>
<input id="email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="254" required>
<button type="submit">삭제 요청 보내기</button>
</form>
<p class="note">가입한 계정이 있는지는 이 화면에서 알려 드리지 않아요. 메일이 안 오면 주소를 확인하고 스팸함도 봐 주세요.</p>
</section>
<section>
<h2>삭제되는 것</h2>
<ul>
<li>계정과 이메일, 소셜 로그인 연결</li>
<li>연습 기록, 복습 카드, 청력 관련으로 입력한 내용</li>
<li>보호자·선생님과의 공유 연결과 숙제</li>
<li>문의 내용과 첨부한 그림</li>
<li>내용을 풀어 주는 암호 키(키가 지워지면 남은 사본이 있어도 읽을 수 없어요)</li>
</ul>
<p>보안 점검을 위한 접속 기록은 이름과 이메일 없이, 암호로 가린 식별값만 남을 수 있어요.</p>
</section>"""

_DONE = """<section>
<h2>요청을 받았어요</h2>
<p>이 이메일로 가입한 계정이 있으면 확인 메일을 보냈어요. 메일의 확인 버튼을 눌러야 삭제가 시작돼요.</p>
<p>같은 이메일로 하루에 여러 번 보내지 않아도 돼요.</p>
<p><a href="/account/delete">처음 화면으로</a></p>
</section>"""

@page_router.get("/account/delete", response_class=HTMLResponse)
async def account_delete_page() -> HTMLResponse:
    return page(_FORM.format(error=""))


@page_router.post("/account/delete", response_class=HTMLResponse, dependencies=[Depends(ip_limit("account.delete_request"))])
async def account_delete_submit(request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> HTMLResponse:
    check_origin_if_present(request, ctx.settings)
    raw = (await read_capped(request, 4096)).decode("utf-8", errors="ignore")
    email = (parse_qs(raw, keep_blank_values=True).get("email") or [""])[0]
    try:
        body = DeleteRequestIn(email=email)
    except ValueError:
        err = '<p class="error" role="alert">이메일 주소를 다시 확인해 주세요. 예: name@example.com</p>'
        return page(_FORM.format(error=err), 422)
    try:
        await record_request(ctx, body.email)
    except AppError as exc:
        if exc.status != 429:
            raise
        err = '<p class="error" role="alert">요청이 많아요. 잠시 뒤에 다시 보내 주세요.</p>'
        return page(_FORM.format(error=err), 429)
    return page(_DONE)

