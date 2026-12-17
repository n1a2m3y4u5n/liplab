"""Public "delete my account" page (``GET/POST /account/delete``) for people who no longer have the app (Google Play).

No mail is sent anywhere (사장님 결정 2026-12-14). The person signs in on the web first (카카오·네이버·구글, or the
email account's own password) through the web app's login screen, which brings them back here; then one confirmation,
typing ``삭제``, locks the account at once — the same server flow as ``DELETE /me``: every session is revoked, and
after the grace period (``deletion_grace_days``) every row and key is purged. Signing in again within the grace period
restores the account.

The form is plain HTML (no script, CSP ``default-src 'self'``). It carries a token bound to the web session
(HMAC of the session id), and the Origin header is checked when present, so another site cannot post it.
"""
from __future__ import annotations

import hashlib
import hmac
from urllib.parse import parse_qs, quote

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse
from sqlalchemy import select

from ...deps import Ctx, get_anon_ctx, resolve_session
from ...security.csrf import check_origin_if_present
from ...security.edge import read_capped
from ...security.ratelimit import ip_limit
from ...webpages import page
from ..auth.exhibit import is_demo_user
from ..auth.models import AuthIdentity, AuthSession, User
from ..auth.service import DELETE_CONFIRM_WORD, is_placeholder_email, user_email
from .models import DeletionRequest
from .service import request_deletion

page_router = APIRouter(include_in_schema=False)

PROVIDER_NAMES = {"kakao": "카카오", "naver": "네이버", "google": "구글", "apple": "Apple"}
HERE = "/account/delete"


def _form_token(ctx: Ctx, session: AuthSession) -> str:
    return hmac.new(ctx.settings.ip_hmac_key_bytes, f"account-delete:{session.id}".encode(), hashlib.sha256).hexdigest()


async def _signed_in(ctx: Ctx, request: Request) -> tuple[AuthSession, User] | None:
    token = request.cookies.get(ctx.settings.cookie_name)
    if not token:
        return None
    session = await resolve_session(ctx.db, token)
    if session is None or session.client != "web":
        return None
    user = await ctx.db.get(User, session.user_id)
    if user is None or user.status != "active":
        return None
    return session, user


async def _account_label(ctx: Ctx, user: User) -> str:
    providers = (await ctx.db.execute(select(AuthIdentity.provider).where(AuthIdentity.user_id == user.id))).scalars().all()
    names = [PROVIDER_NAMES.get(p, p) for p in providers]
    email = await user_email(ctx, user)
    if email and not is_placeholder_email(email):
        local, _, domain = email.partition("@")
        masked = f"{local[:2]}***@{domain}" if len(local) > 2 else f"{local[:1]}*@{domain}"
        return f"{'·'.join(names) + ' 계정 ' if names else ''}{masked}"
    return f"{'·'.join(names)} 계정" if names else "이 계정"


_WHAT = """<section>
<h2>지워지는 것</h2>
<ul>
<li>계정과 이메일, 소셜 로그인 연결</li>
<li>연습 기록, 복습 카드, 청각 관련으로 입력한 내용</li>
<li>보호자·선생님과의 공유 연결과 숙제</li>
<li>문의·의견 내용과 첨부한 그림</li>
<li>내용을 풀어 주는 암호 키(키가 지워지면 남은 사본이 있어도 읽을 수 없어요)</li>
</ul>
<p>보안 점검을 위한 접속 기록은 이름과 이메일 없이, 암호로 가린 식별값만 1년 동안 남을 수 있어요.</p>
</section>"""

_NEXT = quote(HERE, safe="")
_SIGNED_OUT = f"""<section>
<h2>먼저 로그인해 주세요</h2>
<p>본인 계정인지 확인하려고 로그인을 한 번 거쳐요. 가입할 때 쓴 방법으로 로그인하면 이 화면으로 돌아와요.</p>
<p><a class="button" href="/#/auth?next={_NEXT}">카카오·네이버·구글로 로그인</a></p>
<p><a href="/#/auth/email?mode=login&amp;next={_NEXT}">이메일 계정으로 로그인</a></p>
<p class="note">앱에 로그인할 수 있다면 앱의 <strong>나 &gt; 설정 &gt; 내 계정 &gt; 탈퇴하기</strong>에서도 같은 방법으로 지울 수 있어요.
로그인이 안 되면 <a href="/contact?category=account">문의하기</a>로 알려 주세요.</p>
</section>
{_WHAT}"""

_SIGNED_IN = """<section>
<h2>이 계정을 지울까요?</h2>
<p>로그인한 계정: <strong>{label}</strong></p>
<p>지우면 계정이 바로 잠기고 로그인한 모든 기기에서 로그아웃돼요. {days}일 안에 같은 방법으로 다시 로그인하면 되돌릴 수 있어요. {days}일이 지나면 모두 지워지고 되돌릴 수 없어요.</p>
{error}
<form method="post" action="/account/delete">
<input type="hidden" name="token" value="{token}">
<label for="confirm">확인을 위해 ‘{word}’를 적어 주세요</label>
<input id="confirm" name="confirm" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="10" required>
<button type="submit">계정 지우기</button>
</form>
<p class="note">다른 계정이라면 <a href="/#/settings/account">앱에서 로그아웃</a>한 뒤 다시 와 주세요.</p>
</section>
""" + _WHAT

_DONE = """<section>
<h2>계정을 잠갔어요</h2>
<p>로그인한 모든 기기에서 로그아웃했어요. {days}일 뒤 기록과 키를 모두 지워요.</p>
<p>마음이 바뀌면 {days}일 안에 같은 방법으로 다시 로그인해 주세요. 되돌리는 화면이 나와요.</p>
<p><a href="/privacy">개인정보 처리방침</a></p>
</section>"""

_DEMO = """<section>
<h2>둘러보기 계정은 지울 수 없어요</h2>
<p>둘러보기 계정은 여러 사람이 같이 쓰는 견본이라 지우지 않아요. 내 계정으로 로그인해 주세요.</p>
</section>"""


def _signed_in_page(ctx: Ctx, session: AuthSession, label: str, error: str = "", status: int = 200) -> HTMLResponse:
    from html import escape

    body = _SIGNED_IN.format(
        label=escape(label), days=ctx.settings.deletion_grace_days, error=error,
        token=_form_token(ctx, session), word=DELETE_CONFIRM_WORD,
    )
    return page(body, status)


@page_router.get("/account/delete", response_class=HTMLResponse)
async def account_delete_page(request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> HTMLResponse:
    who = await _signed_in(ctx, request)
    if who is None:
        return page(_SIGNED_OUT)
    session, user = who
    if is_demo_user(ctx.settings, user):
        return page(_DEMO, 403)
    return _signed_in_page(ctx, session, await _account_label(ctx, user))


@page_router.post("/account/delete", response_class=HTMLResponse, dependencies=[Depends(ip_limit("account.delete_request"))])
async def account_delete_submit(request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> HTMLResponse:
    check_origin_if_present(request, ctx.settings)
    who = await _signed_in(ctx, request)
    if who is None:
        return page(_SIGNED_OUT, 401)
    session, user = who
    if is_demo_user(ctx.settings, user):
        return page(_DEMO, 403)
    raw = (await read_capped(request, 4096)).decode("utf-8", errors="ignore")
    form = parse_qs(raw, keep_blank_values=True)
    token = (form.get("token") or [""])[0]
    typed = (form.get("confirm") or [""])[0].strip()
    if not hmac.compare_digest(token, _form_token(ctx, session)):
        return page(_SIGNED_OUT, 403)
    if typed != DELETE_CONFIRM_WORD:
        err = f'<p class="error" role="alert">‘{DELETE_CONFIRM_WORD}’ 두 글자를 그대로 적어 주세요.</p>'
        return _signed_in_page(ctx, session, await _account_label(ctx, user), err, 422)

    purge_after = await request_deletion(ctx.db, user, ctx.settings.deletion_grace_days)
    ip_hmac = hmac.new(ctx.settings.ip_hmac_key_bytes, ctx.ip.encode(), hashlib.sha256).hexdigest()
    ctx.db.add(DeletionRequest(email_bidx=user.email_bidx or "", user_id=user.id, status="confirmed", ip_hmac=ip_hmac))
    await ctx.db.commit()
    await ctx.audit(
        "privacy.delete_request", actor_id=user.id, target=f"user:{user.id}",
        detail={"purge_after": purge_after.isoformat(), "via": "web_page"},
    )
    resp = page(_DONE.format(days=ctx.settings.deletion_grace_days))
    resp.delete_cookie(ctx.settings.cookie_name, path="/", secure=ctx.settings.cookie_secure, httponly=True, samesite="lax")
    return resp

