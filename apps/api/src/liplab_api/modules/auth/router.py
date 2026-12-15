from __future__ import annotations

import uuid
from urllib.parse import parse_qs, urlencode

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse

from ...config import Settings
from ...deps import Ctx, current_principal, get_anon_ctx, get_ctx, resolve_session, user_rate_limit
from ...errors import AppError
from ...ids import utcnow
from ...schemas import OkOut
from ...security.csrf import check_origin_if_present, csrf_token
from ...security.edge import read_capped
from ...security.ratelimit import ip_limit
from ..privacy.service import cancel_deletion
from .models import AuthSession, User
from .router_util import session_out, user_out
from .tokens import make_app_code
from .oauth import (
    DEV_STYLE_CSS,
    complete_oauth_link,
    complete_oauth_login,
    consume_oauth_state,
    dev_provider_active,
    exchange_code,
    issue_dev_code,
    list_providers,
    oauth_cookie_name,
    parse_and_verify_state,
    render_dev_authorize_html,
    start_oauth,
)
from .schemas import (
    AuthIdentityOut,
    AuthOut,
    CurrentSessionOut,
    IdentitiesOut,
    LoginIn,
    OAuthProvider,
    OAuthProviderInfo,
    OAuthProvidersOut,
    OAuthStartIn,
    OAuthStartOut,
    PasswordChangeIn,
    PasswordChangeOut,
    PasswordResetCheckIn,
    PasswordResetConfirmIn,
    PasswordResetRequestIn,
    RestoreIn,
    SessionOut,
    SignupIn,
    UserOut,
)
from .service import (
    change_password,
    list_identities,
    list_sessions,
    login,
    reset_password,
    reset_user,
    revoke_all,
    signup,
    unlink_identity,
    user_display_name,
    user_email,
    verify_credentials,
)

router = APIRouter(prefix="/auth", tags=["auth"])
from .exhibit import forbid_demo, router as exhibit_router  # noqa: E402

router.include_router(exhibit_router)
from .app_login import router as app_login_router  # noqa: E402

router.include_router(app_login_router)


def _set_cookie(response: Response, settings: Settings, token: str) -> None:
    response.set_cookie(
        settings.cookie_name,
        token,
        max_age=settings.session_absolute_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def _clear_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(settings.cookie_name, path="/", secure=settings.cookie_secure, httponly=True, samesite="lax")


def _set_oauth_cookie(response: Response, settings: Settings, nonce: str, ttl: int, *, cross_site_post: bool = False) -> None:
    # Apple Sign In uses cross-site form_post; SameSite=None; Secure lets the browser send the nonce cookie back.
    samesite = "none" if (cross_site_post and settings.cookie_secure) else "lax"
    response.set_cookie(
        oauth_cookie_name(settings),
        nonce,
        max_age=ttl,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=samesite,
        path="/",
    )


def _clear_oauth_cookie(response: Response, settings: Settings, *, cross_site_post: bool = False) -> None:
    samesite = "none" if (cross_site_post and settings.cookie_secure) else "lax"
    response.delete_cookie(
        oauth_cookie_name(settings), path="/", secure=settings.cookie_secure, httponly=True, samesite=samesite
    )


_session_out = session_out
_user_out = user_out


async def _auth_out(
    ctx: Ctx, user: User, email: str, session: AuthSession, token: str, response: Response, settings: Settings
) -> AuthOut:
    out = AuthOut(
        user=await _user_out(ctx, user, email),
        session=_session_out(session, session.id),
    )
    if session.client == "web":
        _set_cookie(response, settings, token)
        out.csrf_token = csrf_token(session.csrf_secret, session.id)
    else:
        out.token = token
    return out


def _wants_html(request: Request) -> bool:
    return "text/html" in request.headers.get("accept", "").lower()


@router.post("/signup", response_model=AuthOut, status_code=201, dependencies=[Depends(ip_limit("auth.signup"))])
async def auth_signup(body: SignupIn, request: Request, response: Response, ctx: Ctx = Depends(get_anon_ctx)) -> AuthOut:
    check_origin_if_present(request, ctx.settings)
    user, session, token, email = await signup(ctx, body.email, body.password, body.kind, body.client, body.display_name)
    return await _auth_out(ctx, user, email, session, token, response, ctx.settings)


@router.post("/login", response_model=AuthOut, dependencies=[Depends(ip_limit("auth.login"))])
async def auth_login(body: LoginIn, request: Request, response: Response, ctx: Ctx = Depends(get_anon_ctx)) -> AuthOut:
    check_origin_if_present(request, ctx.settings)
    user, session, token = await login(ctx, body.email, body.password, body.client)
    return await _auth_out(ctx, user, await user_email(ctx, user), session, token, response, ctx.settings)


@router.post("/restore", response_model=OkOut, dependencies=[Depends(ip_limit("auth.login"))])
async def auth_restore(body: RestoreIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> OkOut:
    """Cancel a pending account deletion during the 7-day grace period (then log in as usual)."""
    check_origin_if_present(request, ctx.settings)
    user = await verify_credentials(ctx, body.email, body.password)
    if user.status != "deleting" or user.delete_after is None or user.delete_after <= utcnow():
        await ctx.db.commit()
        raise AppError(409, "CONFLICT")
    await cancel_deletion(ctx.db, user)
    await ctx.db.commit()
    await ctx.audit("privacy.delete_cancel", actor_id=user.id, target=f"user:{user.id}")
    return OkOut()


@router.post("/password-reset/request", response_model=OkOut, dependencies=[Depends(ip_limit("auth.reset"))])
async def auth_password_reset_request(
    body: PasswordResetRequestIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)
) -> OkOut:
    """Kept for older app builds; sends nothing (the server sends no mail). The app now sends people to 문의하기, and
    the operator answers with a one-time link (``tools.account reset-link``) that ``/password-reset/confirm`` spends."""
    check_origin_if_present(request, ctx.settings)
    await ctx.audit("auth.password_reset_request", target="email:redacted")
    return OkOut()


@router.post("/password-reset/check", response_model=OkOut, dependencies=[Depends(ip_limit("auth.login"))])
async def auth_password_reset_check(body: PasswordResetCheckIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> OkOut:
    """Is this reset link still good? (so the page can say so before the person types a new password)"""
    check_origin_if_present(request, ctx.settings)
    await reset_user(ctx.db, ctx.settings, body.token)
    return OkOut()


@router.post("/password-reset/confirm", response_model=OkOut, dependencies=[Depends(ip_limit("auth.login"))])
async def auth_password_reset_confirm(
    body: PasswordResetConfirmIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)
) -> OkOut:
    """Set a new password from a reset link. Every device is logged out; the person then logs in with the new one."""
    check_origin_if_present(request, ctx.settings)
    await reset_password(ctx, body.token, body.new_password)
    return OkOut()


@router.get("/session", response_model=CurrentSessionOut, dependencies=[Depends(user_rate_limit)])
async def auth_current(ctx: Ctx = Depends(get_ctx)) -> CurrentSessionOut:
    """Who am I; also re-issues the CSRF token after a page reload (web)."""
    p = ctx.principal
    assert p is not None
    return CurrentSessionOut(
        user=await _user_out(ctx, p.user, await user_email(ctx, p.user)),
        session=_session_out(p.session, p.session.id),
        csrf_token=csrf_token(p.session.csrf_secret, p.session.id) if p.via == "cookie" else None,
    )


@router.post("/logout", response_model=OkOut, dependencies=[Depends(user_rate_limit)])
async def auth_logout(response: Response, ctx: Ctx = Depends(get_ctx)) -> OkOut:
    p = ctx.principal
    assert p is not None
    p.session.revoked_at = utcnow()
    await ctx.db.commit()
    _clear_cookie(response, ctx.settings)
    await ctx.audit("auth.logout", target=f"session:{p.session.id}")
    return OkOut()


@router.post("/logout-all", response_model=OkOut, dependencies=[Depends(user_rate_limit)])
async def auth_logout_all(response: Response, ctx: Ctx = Depends(get_ctx)) -> OkOut:
    forbid_demo(ctx)
    n = await revoke_all(ctx.db, ctx.user.id)
    await ctx.db.commit()
    _clear_cookie(response, ctx.settings)
    await ctx.audit("auth.logout_all", target=f"user:{ctx.user.id}", detail={"revoked": n})
    return OkOut()


@router.post("/password", response_model=PasswordChangeOut, dependencies=[Depends(user_rate_limit)])
async def auth_change_password(body: PasswordChangeIn, response: Response, ctx: Ctx = Depends(get_ctx)) -> PasswordChangeOut:
    """Change the password while signed in; every other device is logged out (see service.change_password)."""
    forbid_demo(ctx)
    revoked, session, token = await change_password(ctx, body.current_password, body.new_password)
    out = PasswordChangeOut(signed_out_others=revoked)
    if session is not None and token is not None:
        _set_cookie(response, ctx.settings, token)
        out.csrf_token = csrf_token(session.csrf_secret, session.id)
    return out


@router.get("/sessions", response_model=list[SessionOut], dependencies=[Depends(user_rate_limit)])
async def auth_sessions(ctx: Ctx = Depends(get_ctx)) -> list[SessionOut]:
    current = ctx.principal.session.id if ctx.principal else None
    return [_session_out(s, current) for s in await list_sessions(ctx.db, ctx.user.id)]


@router.delete("/sessions/{session_id}", response_model=OkOut, dependencies=[Depends(user_rate_limit)])
async def auth_revoke_session(session_id: uuid.UUID, ctx: Ctx = Depends(get_ctx)) -> OkOut:
    row = await ctx.db.get(AuthSession, session_id)
    if row is None or row.user_id != ctx.user.id or row.revoked_at is not None:
        raise AppError(404, "NOT_FOUND")
    row.revoked_at = utcnow()
    await ctx.db.commit()
    await ctx.audit("auth.session_revoke", target=f"session:{session_id}")
    return OkOut()


# ---- social OAuth 2.0 + PKCE + identities --------------------------------------------------------------------------
@router.get("/providers", response_model=OAuthProvidersOut)
async def auth_providers(ctx: Ctx = Depends(get_anon_ctx)) -> OAuthProvidersOut:
    items = [OAuthProviderInfo(**p) for p in list_providers(ctx.settings)]
    return OAuthProvidersOut(dev_provider_enabled=dev_provider_active(ctx.settings), providers=items)


@router.get("/identities", response_model=IdentitiesOut, dependencies=[Depends(user_rate_limit)])
async def auth_identities(ctx: Ctx = Depends(get_ctx)) -> IdentitiesOut:
    rows = await list_identities(ctx, ctx.user.id)
    return IdentitiesOut(
        has_password=bool(ctx.user.password_hash),
        identities=[
            AuthIdentityOut(provider=row.provider, email=em, linked_at=row.created_at)  # type: ignore[arg-type]
            for row, em in rows
        ],
    )


@router.delete("/identities/{provider}", response_model=OkOut, dependencies=[Depends(user_rate_limit)])
async def auth_unlink_identity(provider: OAuthProvider, ctx: Ctx = Depends(get_ctx)) -> OkOut:
    await unlink_identity(ctx, ctx.user, provider)
    return OkOut()


@router.post("/oauth/{provider}/start", response_model=OAuthStartOut, dependencies=[Depends(ip_limit("auth.oauth"))])
async def auth_oauth_start(
    provider: OAuthProvider,
    body: OAuthStartIn,
    request: Request,
    response: Response,
    ctx: Ctx = Depends(get_anon_ctx),
) -> OAuthStartOut:
    if body.mode == "link":
        ctx.principal = await current_principal(request, ctx.db)
        forbid_demo(ctx)
    else:
        check_origin_if_present(request, ctx.settings)
    url, state, challenge, nonce, ttl = await start_oauth(
        ctx, provider, body.mode, body.next, body.app_path, body.app_challenge
    )
    _set_oauth_cookie(response, ctx.settings, nonce, ttl, cross_site_post=(provider == "apple"))
    return OAuthStartOut(
        provider=provider,
        mode=body.mode,
        authorize_url=url,
        state=state,
        code_challenge=challenge,
        expires_in=ttl,
    )


def _app_redirect(settings: Settings, **params: str) -> Response:
    """303 to the app's deep link (fixed in settings, never taken from the request)."""
    return RedirectResponse(f"{settings.app_deeplink}?{urlencode(params)}", status_code=303)


async def _finish_app_login(ctx: Ctx, provider: str, code: str, verifier: str, app_challenge: str) -> Response:
    """Social login started by the app: resolve the account, hand back a one-time code (the app exchanges it)."""
    try:
        info = await exchange_code(ctx, provider, code, verifier)
        user, _, _, _, is_new = await complete_oauth_login(ctx, info, web_session=False)
    except AppError as exc:
        return _app_redirect(ctx.settings, error=exc.code, provider=provider)
    app_code = await make_app_code(ctx.db, user.id, app_challenge)
    await ctx.audit("auth.app_code", actor_id=user.id, target=f"user:{user.id}", detail={"provider": provider})
    return _app_redirect(ctx.settings, code=app_code, provider=provider, new="1" if is_new else "0")


async def _handle_oauth_callback(
    ctx: Ctx,
    request: Request,
    provider: str,
    code: str | None,
    state: str | None,
    error: str | None,
    *,
    check_nonce_cookie: bool,
) -> Response:
    wants_html = _wants_html(request)
    if error:
        app_path = ctx.settings.oauth_app_base
        next_path = "/today"
        if state:
            try:
                st_row, _ = await consume_oauth_state(ctx, provider, state, check_nonce_cookie=check_nonce_cookie)
                app_path = st_row.app_path
                next_path = st_row.next_path
                if st_row.app_challenge:
                    return _app_redirect(ctx.settings, error="cancelled", provider=provider)
            except AppError:
                pass
        if wants_html:
            q = urlencode({"oauth_error": "cancelled", "provider": provider, "next": next_path})
            resp: Response = RedirectResponse(f"{app_path}#/auth?{q}", status_code=303)
            _clear_oauth_cookie(resp, ctx.settings)
            return resp
        raise AppError(400, "OAUTH_EXCHANGE_FAILED", "소셜 로그인이 취소됐어요.")

    if not state or not code:
        raise AppError(400, "OAUTH_STATE_INVALID")

    state_row, verifier = await consume_oauth_state(ctx, provider, state, check_nonce_cookie=check_nonce_cookie)

    link_user: User | None = None
    if state_row.mode == "link":
        token = request.cookies.get(ctx.settings.cookie_name)
        session = await resolve_session(ctx.db, token) if token else None
        if session is None or session.client != "web" or session.user_id != state_row.user_id:
            raise AppError(401, "UNAUTHENTICATED")
        link_user = await ctx.db.get(User, session.user_id)
        if link_user is None or link_user.status != "active":
            raise AppError(401, "UNAUTHENTICATED")

    if state_row.app_challenge:
        return await _finish_app_login(ctx, provider, code, verifier, state_row.app_challenge)

    info = await exchange_code(ctx, provider, code, verifier)

    if state_row.mode == "link":
        assert link_user is not None
        try:
            await complete_oauth_link(ctx, link_user, info)
        except AppError as exc:
            if wants_html:
                q = urlencode({"oauth_error": exc.code, "provider": provider})
                resp = RedirectResponse(f"{state_row.app_path}#/settings/account?{q}", status_code=303)
                _clear_oauth_cookie(resp, ctx.settings)
                return resp
            raise
        if wants_html:
            q = urlencode({"linked": provider})
            resp = RedirectResponse(f"{state_row.app_path}#/settings/account?{q}", status_code=303)
            _clear_oauth_cookie(resp, ctx.settings)
            return resp
        resp = JSONResponse(OkOut().model_dump(by_alias=True), status_code=200)
        _clear_oauth_cookie(resp, ctx.settings)
        return resp

    try:
        user, session, raw_token, email, is_new = await complete_oauth_login(ctx, info)
    except AppError as exc:
        if wants_html:
            if exc.code == "OAUTH_EMAIL_EXISTS":
                q = urlencode({
                    "mode": "login",
                    "reason": "link_existing",
                    "provider": provider,
                    "next": state_row.next_path,
                })
                resp = RedirectResponse(f"{state_row.app_path}#/auth/email?{q}", status_code=303)
            elif exc.code == "ACCOUNT_PENDING_DELETION":
                resp = RedirectResponse(f"{state_row.app_path}#/auth/reset?mode=restore", status_code=303)
            else:
                q = urlencode({"oauth_error": exc.code, "provider": provider, "next": state_row.next_path})
                resp = RedirectResponse(f"{state_row.app_path}#/auth?{q}", status_code=303)
            _clear_oauth_cookie(resp, ctx.settings)
            return resp
        raise

    if wants_html:
        q = urlencode({"next": state_row.next_path, "provider": provider, "new": "1" if is_new else "0"})
        resp = RedirectResponse(f"{state_row.app_path}#/auth/done?{q}", status_code=303)
        _set_cookie(resp, ctx.settings, raw_token)
        _clear_oauth_cookie(resp, ctx.settings)
        return resp

    json_resp = JSONResponse({}, status_code=201 if is_new else 200)
    out = await _auth_out(ctx, user, email, session, raw_token, json_resp, ctx.settings)
    json_resp = JSONResponse(out.model_dump(mode="json", by_alias=True), status_code=201 if is_new else 200)
    _set_cookie(json_resp, ctx.settings, raw_token)
    _clear_oauth_cookie(json_resp, ctx.settings)
    return json_resp


@router.get("/oauth/{provider}/callback", dependencies=[Depends(ip_limit("auth.oauth"))])
async def auth_oauth_callback(
    provider: OAuthProvider,
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    ctx: Ctx = Depends(get_anon_ctx),
) -> Response:
    return await _handle_oauth_callback(ctx, request, provider, code, state, error, check_nonce_cookie=True)


@router.post("/oauth/apple/callback", dependencies=[Depends(ip_limit("auth.oauth"))])
async def auth_oauth_apple_callback(request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> Response:
    if not dev_provider_active(ctx.settings) and getattr(ctx.state, "oauth_exchanger", None) is None:
        origin = (request.headers.get("origin") or "").rstrip("/")
        if origin and origin != "https://appleid.apple.com":
            raise AppError(403, "CSRF_FAILED")
    raw = (await read_capped(request, 16_384)).decode("utf-8", errors="ignore")
    form = {k: v[0] for k, v in parse_qs(raw, keep_blank_values=True).items() if v}
    return await _handle_oauth_callback(
        ctx,
        request,
        "apple",
        form.get("code"),
        form.get("state"),
        form.get("error"),
        check_nonce_cookie=True,
    )


# ---- dev-only test OAuth provider (strictly disabled outside LIPLAB_ENV=dev) ---------------------------------------
@router.get("/oauth/dev/style.css", include_in_schema=False)
async def auth_oauth_dev_style(ctx: Ctx = Depends(get_anon_ctx)) -> Response:
    if not dev_provider_active(ctx.settings):
        raise AppError(404, "NOT_FOUND")
    return PlainTextResponse(DEV_STYLE_CSS, media_type="text/css; charset=utf-8")


@router.get("/oauth/dev/{provider}/authorize", include_in_schema=False, dependencies=[Depends(ip_limit("auth.oauth"))])
async def auth_oauth_dev_authorize(
    provider: OAuthProvider,
    state: str,
    code_challenge: str,
    code_challenge_method: str = "S256",
    mode: str = "login",
    ctx: Ctx = Depends(get_anon_ctx),
) -> Response:
    if not dev_provider_active(ctx.settings):
        raise AppError(404, "NOT_FOUND")
    if code_challenge_method != "S256" or not code_challenge or not state:
        raise AppError(400, "BAD_REQUEST")
    return HTMLResponse(render_dev_authorize_html(provider, state, code_challenge, mode))


@router.post("/oauth/dev/{provider}/approve", include_in_schema=False, dependencies=[Depends(ip_limit("auth.oauth"))])
async def auth_oauth_dev_approve(
    provider: OAuthProvider,
    request: Request,
    ctx: Ctx = Depends(get_anon_ctx),
) -> Response:
    if not dev_provider_active(ctx.settings):
        raise AppError(404, "NOT_FOUND")
    origin = request.headers.get("origin")
    if not (origin == "null" and request.headers.get("sec-fetch-site") == "same-origin"):
        check_origin_if_present(request, ctx.settings)
    raw = (await read_capped(request, 16_384)).decode("utf-8", errors="ignore")
    form = {k: v[0].strip() for k, v in parse_qs(raw, keep_blank_values=True).items() if v}
    state = form.get("state", "")
    challenge = form.get("code_challenge", "")
    method = form.get("code_challenge_method", "")
    if not state or not challenge or method != "S256":
        raise AppError(400, "BAD_REQUEST")
    parse_and_verify_state(ctx.settings, state, provider)
    email = form.get("email") or None
    display_name = (form.get("display_name") or "")[:40] or None
    subject = (form.get("subject") or f"dev-{provider}-user-1")[:64]
    code = issue_dev_code(
        ctx, provider, subject=subject, email=email, display_name=display_name, code_challenge=challenge
    )
    q = urlencode({"code": code, "state": state})
    return RedirectResponse(f"/api/v1/auth/oauth/{provider}/callback?{q}", status_code=303)
