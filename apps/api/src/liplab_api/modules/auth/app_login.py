"""Token login for the iOS / Android app (Capacitor). Cookies stay for the web; these routes never set one.

Flow (see docs/ops/app-token-login.md):
  1. ``POST /auth/token/login`` (or ``/token/signup``) -> access token (15 min) + refresh token.
  2. Every API call: ``Authorization: Bearer <access>``. On 401 call ``/auth/token/refresh`` once (single flight).
  3. ``/auth/token/refresh`` returns a NEW pair; the old refresh token is dead. Replaying an old one logs the device out.
  4. Social login: ``POST /auth/oauth/{provider}/start`` with ``appChallenge`` -> open the URL in the system browser ->
     the server redirects to ``kr.liplab.app://auth/callback?code=...`` -> ``POST /auth/token/exchange``.
  5. Logout: ``POST /auth/logout`` (Bearer) or ``POST /auth/token/revoke`` (refresh token only).
"""
from __future__ import annotations

from fastapi import APIRouter, Depends

from ...deps import Ctx, get_anon_ctx
from ...errors import AppError
from ...schemas import OkOut
from ...security.ratelimit import ip_limit
from .models import AuthSession, User
from .email_flow import send_verification
from .router_util import session_out, user_out
from .schemas import ExchangeIn, RefreshIn, TokenDemoIn, TokenLoginIn, TokenOut, TokenSignupIn
from .service import create_session, login, signup, user_email
from .tokens import TokenPair, issue_pair, promote_app_session, redeem_app_code, revoke_by_refresh, rotate

router = APIRouter(prefix="/token", tags=["auth"])


async def _out(ctx: Ctx, user: User, session: AuthSession, pair: TokenPair) -> TokenOut:
    return TokenOut(
        access_token=pair.access_token,
        refresh_token=pair.refresh_token,
        expires_in=pair.expires_in,
        refresh_expires_in=pair.refresh_expires_in,
        user=await user_out(ctx, user, await user_email(ctx, user)),
        session=session_out(session, session.id),
    )


@router.post("/login", response_model=TokenOut, dependencies=[Depends(ip_limit("auth.token"))])
async def token_login(body: TokenLoginIn, ctx: Ctx = Depends(get_anon_ctx)) -> TokenOut:
    user, session, _legacy = await login(ctx, body.email, body.password, body.client)
    promote_app_session(ctx.settings, session, body.device_name)
    pair = await issue_pair(ctx.db, ctx.settings, session)
    await ctx.db.commit()
    return await _out(ctx, user, session, pair)


@router.post("/demo", response_model=TokenOut, dependencies=[Depends(ip_limit("auth.demo"))])
async def token_demo(body: TokenDemoIn, ctx: Ctx = Depends(get_anon_ctx)) -> TokenOut:
    """전시 모드 앱의 데모 로그인: /auth/demo 와 같은 데모 계정, 쿠키 대신 토큰 한 쌍. 전시 모드가 꺼져 있으면 404."""
    if not ctx.settings.exhibit_demo:
        raise AppError(404, "NOT_FOUND")
    from .exhibit import ensure_demo_user  # exhibit 이 이 모듈을 부르지 않지만, 라우터 묶음 순서를 건드리지 않게 늦게 가져온다

    user = await ensure_demo_user(ctx)
    session, _legacy = await create_session(ctx.db, ctx.settings, user.id, body.client, request=ctx.request)
    promote_app_session(ctx.settings, session, body.device_name)
    pair = await issue_pair(ctx.db, ctx.settings, session)
    await ctx.db.commit()
    await ctx.audit("auth.demo", actor_id=user.id, target=f"user:{user.id}")
    return await _out(ctx, user, session, pair)


@router.post("/signup", response_model=TokenOut, status_code=201, dependencies=[Depends(ip_limit("auth.signup"))])
async def token_signup(body: TokenSignupIn, ctx: Ctx = Depends(get_anon_ctx)) -> TokenOut:
    user, session, _legacy, email = await signup(
        ctx, body.email, body.password, body.kind, body.client, body.display_name
    )
    await send_verification(ctx, user, email)
    promote_app_session(ctx.settings, session, body.device_name)
    pair = await issue_pair(ctx.db, ctx.settings, session)
    await ctx.db.commit()
    return await _out(ctx, user, session, pair)


@router.post("/refresh", response_model=TokenOut, dependencies=[Depends(ip_limit("auth.refresh"))])
async def token_refresh(body: RefreshIn, ctx: Ctx = Depends(get_anon_ctx)) -> TokenOut:
    try:
        session, pair, _ = await rotate(ctx.db, ctx.settings, body.refresh_token)
    except AppError as exc:
        if exc.extra and exc.extra.get("reuse"):
            await ctx.audit("auth.refresh_reuse", outcome="denied", target=f"session:{exc.extra.get('session')}")
        raise AppError(401, "UNAUTHENTICATED") from exc  # the reason is for the audit log, not the caller
    user = await ctx.db.get(User, session.user_id)
    assert user is not None
    return await _out(ctx, user, session, pair)


@router.post("/exchange", response_model=TokenOut, dependencies=[Depends(ip_limit("auth.token"))])
async def token_exchange(body: ExchangeIn, ctx: Ctx = Depends(get_anon_ctx)) -> TokenOut:
    """Spend the one-time code from the deep link (with the PKCE verifier the app kept) for a token pair."""
    from .service import create_session

    user_id = await redeem_app_code(ctx.db, body.code, body.code_verifier)
    user = await ctx.db.get(User, user_id)
    if user is None or user.status != "active":
        raise AppError(400, "APP_CODE_INVALID")
    session, _legacy = await create_session(ctx.db, ctx.settings, user.id, body.client, request=ctx.request)
    promote_app_session(ctx.settings, session, body.device_name)
    pair = await issue_pair(ctx.db, ctx.settings, session)
    await ctx.db.commit()
    await ctx.audit("auth.login", actor_id=user.id, target=f"user:{user.id}", detail={"client": body.client, "via": "app_code"})
    return await _out(ctx, user, session, pair)


@router.post("/revoke", response_model=OkOut, dependencies=[Depends(ip_limit("auth.refresh"))])
async def token_revoke(body: RefreshIn, ctx: Ctx = Depends(get_anon_ctx)) -> OkOut:
    """Log this device out using only its refresh token. Always 200 (it does not say whether the token was real)."""
    sid = await revoke_by_refresh(ctx.db, body.refresh_token)
    if sid is not None:
        await ctx.audit("auth.logout", target=f"session:{sid}")
    return OkOut()
