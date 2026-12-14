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
from datetime import timedelta
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse, PlainTextResponse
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
from ..auth.models import User
from ..auth.schemas import _email
from .models import DeletionRequest

api_router = APIRouter(prefix="/account", tags=["privacy"])
page_router = APIRouter(include_in_schema=False)

DUPLICATE_WINDOW = timedelta(hours=24)


class DeleteRequestIn(ApiModel):
    email: str = Field(min_length=3, max_length=254)

    _v_email = field_validator("email")(_email)


class DeleteRequestOut(ApiModel):
    received: bool = True
    message: str = "요청을 받았어요. 계정 주인인지 확인한 뒤에 삭제해요."


async def record_request(ctx: Ctx, email: str) -> None:
    """File the request (once per address per day). Same behaviour whether or not the address has an account."""
    settings = ctx.settings
    bidx = blind_index(settings.bidx_key_bytes, email)
    ctx.state.limiter.check("account.delete_request.email", bidx)  # a stranger cannot flood one person's address
    now = utcnow()
    recent = (
        await ctx.db.execute(
            select(DeletionRequest.id).where(DeletionRequest.email_bidx == bidx, DeletionRequest.created_at > now - DUPLICATE_WINDOW)
        )
    ).first()
    if recent is None:
        user = (await ctx.db.execute(select(User).where(User.email_bidx == bidx))).scalar_one_or_none()
        ip_hmac = hmac.new(settings.ip_hmac_key_bytes, ctx.ip.encode(), hashlib.sha256).hexdigest()
        ctx.db.add(DeletionRequest(email_bidx=bidx, user_id=user.id if user else None, status="received", ip_hmac=ip_hmac))
        await ctx.db.commit()
    await ctx.audit("account.delete_request", target=f"bidx:{bidx[:12]}")


@api_router.post(
    "/delete-request", response_model=DeleteRequestOut, status_code=202, dependencies=[Depends(ip_limit("account.delete_request"))]
)
async def account_delete_request(body: DeleteRequestIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> DeleteRequestOut:
    check_origin_if_present(request, ctx.settings)
    await record_request(ctx, body.email)
    return DeleteRequestOut()


# ---- the page ---------------------------------------------------------------------------------------------------------
_PAGE = """<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>계정 삭제 요청 · 립랩</title>
<link rel="stylesheet" href="/account/delete.css">
</head>
<body>
<main>
<header><p class="brand">립랩</p><h1>계정 삭제 요청</h1></header>
{body}
</main>
</body>
</html>
"""

_FORM = """<section>
<h2>앱에서 바로 지우기</h2>
<p>앱에 로그인할 수 있다면 <strong>설정 &gt; 계정 &gt; 계정 삭제</strong>에서 바로 지울 수 있어요. 지우면 계정이 바로 잠기고, 7일 안에는 되돌릴 수 있어요. 7일이 지나면 모두 지워져요.</p>
</section>
<section>
<h2>로그인할 수 없을 때</h2>
<p>앱을 지웠거나 로그인할 수 없다면 가입한 이메일 주소를 적어 주세요. 계정 주인이 맞는지 확인한 뒤에 삭제해요. 확인이 끝나기 전에는 아무것도 지워지지 않아요.</p>
{error}
<form method="post" action="/account/delete">
<label for="email">가입한 이메일 주소</label>
<input id="email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="254" required>
<button type="submit">삭제 요청 보내기</button>
</form>
<p class="note">메일 확인 서비스를 준비하고 있어요. 그동안은 요청이 접수 순서대로 처리되고, 확인이 필요하면 적어 주신 이메일로 연락드려요.</p>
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
<p>계정 주인인지 확인한 뒤에 삭제해요. 확인이 끝나기 전에는 아무것도 지워지지 않아요.</p>
<p>같은 이메일로 하루에 여러 번 보내지 않아도 돼요.</p>
<p><a href="/account/delete">처음 화면으로</a></p>
</section>"""

_CSS = """:root{--ground:#f3f5f4;--surface:#ffffff;--ink:#121417;--ink-2:#4b5058;--border:#dfe3e5;--control:#767d85;--primary:#14171a;--primary-hover:#262b31;--accent-ink:#0a5560;--focus:#0f6b78;--retry-ink:#121417;--retry-bg:#f7f8f8}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--ground);color:var(--ink);font-family:"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;font-size:1.125rem;line-height:1.6;font-weight:400}
main{max-width:40rem;margin:0 auto;padding:1.5rem 1rem 3rem}
header{padding:1rem 0 .5rem}
.brand{margin:0;font-weight:760;font-size:1.125rem;letter-spacing:-.01em}
h1{margin:.25rem 0 0;font-size:1.75rem;line-height:1.3;font-weight:760;letter-spacing:-.01em}
section{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:1.25rem;margin:1rem 0}
h2{margin:0 0 .5rem;font-size:1.25rem;line-height:1.4;font-weight:650}
p{margin:.5rem 0}
ul{margin:.5rem 0;padding-left:1.25rem}
li{margin:.25rem 0}
label{display:block;margin:1rem 0 .5rem;font-weight:500}
input{display:block;width:100%;min-height:3.5rem;padding:.5rem .875rem;font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--control);border-radius:8px}
button{display:block;width:100%;min-height:3.5rem;margin-top:1rem;padding:.5rem 1rem;font:inherit;font-weight:650;color:#fff;background:var(--primary);border:0;border-radius:8px;cursor:pointer}
button:hover{background:var(--primary-hover)}
a{color:var(--accent-ink);text-underline-offset:.2em}
a,input,button{outline-offset:2px}
a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid var(--focus)}
.note{color:var(--ink-2);font-size:1rem}
.error{padding:.75rem 1rem;border:1px solid var(--control);border-radius:8px;background:var(--retry-bg);color:var(--retry-ink)}
@media (min-width:600px){main{padding:2.5rem 1.5rem 4rem}section{padding:1.5rem}h1{font-size:2rem}button{width:auto;min-width:14rem}}
@media (forced-colors:active){button,input,section{border:1px solid CanvasText}}
"""


def _page(body: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(_PAGE.format(body=body), status_code=status)


@page_router.get("/account/delete", response_class=HTMLResponse)
async def account_delete_page() -> HTMLResponse:
    return _page(_FORM.format(error=""))


@page_router.get("/account/delete.css")
async def account_delete_css() -> PlainTextResponse:
    return PlainTextResponse(_CSS, media_type="text/css; charset=utf-8")


@page_router.post("/account/delete", response_class=HTMLResponse, dependencies=[Depends(ip_limit("account.delete_request"))])
async def account_delete_submit(request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> HTMLResponse:
    check_origin_if_present(request, ctx.settings)
    raw = (await read_capped(request, 4096)).decode("utf-8", errors="ignore")
    email = (parse_qs(raw, keep_blank_values=True).get("email") or [""])[0]
    try:
        body = DeleteRequestIn(email=email)
    except ValueError:
        err = '<p class="error" role="alert">이메일 주소를 다시 확인해 주세요. 예: name@example.com</p>'
        return _page(_FORM.format(error=err), 422)
    try:
        await record_request(ctx, body.email)
    except AppError as exc:
        if exc.status != 429:
            raise
        err = '<p class="error" role="alert">요청이 많아요. 잠시 뒤에 다시 보내 주세요.</p>'
        return _page(_FORM.format(error=err), 429)
    return _page(_DONE)

