from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, Response

from ...config import Settings
from ...deps import Ctx, get_anon_ctx, get_ctx, user_rate_limit
from ...errors import AppError
from ...ids import utcnow
from ...schemas import OkOut
from ...security.csrf import check_origin_if_present, csrf_token
from ...security.ratelimit import ip_limit
from ..privacy.service import cancel_deletion
from .models import AuthSession, User
from .schemas import AuthOut, CurrentSessionOut, LoginIn, RestoreIn, SessionOut, SignupIn, UserOut
from .service import list_sessions, login, revoke_all, signup, user_email, verify_credentials

router = APIRouter(prefix="/auth", tags=["auth"])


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


def _session_out(s: AuthSession, current_id: uuid.UUID | None = None) -> SessionOut:
    return SessionOut(
        id=s.id, client=s.client, created_at=s.created_at, last_seen_at=s.last_seen_at, expires_at=s.expires_at,
        current=s.id == current_id,
    )


def _auth_out(user: User, email: str, session: AuthSession, token: str, response: Response, settings: Settings) -> AuthOut:
    out = AuthOut(
        user=UserOut(id=user.id, kind=user.kind, email=email, status=user.status),
        session=_session_out(session, session.id),
    )
    if session.client == "web":
        _set_cookie(response, settings, token)
        out.csrf_token = csrf_token(session.csrf_secret, session.id)
    else:
        out.token = token
    return out


@router.post("/signup", response_model=AuthOut, status_code=201, dependencies=[Depends(ip_limit("auth.signup"))])
async def auth_signup(body: SignupIn, request: Request, response: Response, ctx: Ctx = Depends(get_anon_ctx)) -> AuthOut:
    check_origin_if_present(request, ctx.settings)
    user, session, token, email = await signup(ctx, body.email, body.password, body.kind, body.client, body.display_name)
    return _auth_out(user, email, session, token, response, ctx.settings)


@router.post("/login", response_model=AuthOut, dependencies=[Depends(ip_limit("auth.login"))])
async def auth_login(body: LoginIn, request: Request, response: Response, ctx: Ctx = Depends(get_anon_ctx)) -> AuthOut:
    check_origin_if_present(request, ctx.settings)
    user, session, token = await login(ctx, body.email, body.password, body.client)
    return _auth_out(user, await user_email(ctx, user), session, token, response, ctx.settings)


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


@router.get("/session", response_model=CurrentSessionOut, dependencies=[Depends(user_rate_limit)])
async def auth_current(ctx: Ctx = Depends(get_ctx)) -> CurrentSessionOut:
    """Who am I; also re-issues the CSRF token after a page reload (web)."""
    p = ctx.principal
    assert p is not None
    return CurrentSessionOut(
        user=UserOut(id=p.user.id, kind=p.user.kind, email=await user_email(ctx, p.user), status=p.user.status),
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
    n = await revoke_all(ctx.db, ctx.user.id)
    await ctx.db.commit()
    _clear_cookie(response, ctx.settings)
    await ctx.audit("auth.logout_all", target=f"user:{ctx.user.id}", detail={"revoked": n})
    return OkOut()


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
