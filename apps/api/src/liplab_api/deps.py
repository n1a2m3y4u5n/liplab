"""Request-scoped dependencies: who is calling (cookie or Bearer session), the request context, user rate limits."""
from __future__ import annotations

import hashlib
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings
from .db import get_db
from .errors import AppError
from .ids import utcnow
from .modules.auth.models import AuthSession, User
from .security.csrf import SAFE_METHODS, check_cookie_request
from .security.keyring import KeyRing
from .security.ratelimit import client_ip, ip_subject
from .modules.auth.tokens import ACCESS_PREFIX, parse_access_token

NATIVE_CLIENTS = frozenset({"ios", "android"})
TOUCH_EVERY = timedelta(minutes=5)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@dataclass
class Principal:
    user: User
    session: AuthSession
    via: str  # "cookie" | "bearer"


@dataclass
class Ctx:
    request: Request
    db: AsyncSession
    settings: Settings
    principal: Principal | None = None
    _keys: KeyRing | None = field(default=None, repr=False)

    @property
    def keys(self) -> KeyRing:
        if self._keys is None:
            self._keys = KeyRing(self.db, self.request.app.state.key_provider)
        return self._keys

    @property
    def user(self) -> User:
        if self.principal is None:
            raise AppError(401, "UNAUTHENTICATED")
        return self.principal.user

    @property
    def ip(self) -> str:
        return client_ip(self.request, self.settings)

    @property
    def state(self) -> Any:
        return self.request.app.state

    async def audit(self, action: str, **kwargs: Any) -> None:
        if "actor_id" not in kwargs and self.principal is not None:
            kwargs["actor_id"] = self.principal.user.id
        await self.state.audit.write(action, ip=self.ip, **kwargs)


async def resolve_session(db: AsyncSession, token: str) -> AuthSession | None:
    now = utcnow()
    row = (await db.execute(select(AuthSession).where(AuthSession.token_hash == token_hash(token)))).scalar_one_or_none()
    if row is None or row.revoked_at is not None or row.idle_expires_at <= now or row.expires_at <= now:
        return None
    return row


async def current_principal(request: Request, db: AsyncSession = Depends(get_db)) -> Principal:
    settings: Settings = request.app.state.settings
    authorization = request.headers.get("authorization")
    idle_days = settings.session_idle_days
    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            raise AppError(401, "UNAUTHENTICATED")
        token = token.strip()
        if token.startswith(ACCESS_PREFIX):  # app access token: signed, short; the device session must still be alive
            sid = parse_access_token(settings, token)
            session = await db.get(AuthSession, sid) if sid is not None else None
            # idle expiry too (T2): a fresh 15-min access token must not outlive an idle-expired session, same as the
            # cookie path (resolve_session) and the refresh path (rotate).
            if session is None or session.revoked_at is not None or session.expires_at <= utcnow() or session.idle_expires_at <= utcnow():
                raise AppError(401, "UNAUTHENTICATED")
            idle_days = settings.refresh_idle_days
        else:
            session = await resolve_session(db, token)
            idle_days = settings.session_idle_days
        # Bearer is for native apps only; a web session token is never accepted outside its cookie.
        if session is None or session.client not in NATIVE_CLIENTS:
            raise AppError(401, "UNAUTHENTICATED")
        via = "bearer"
    else:
        token = request.cookies.get(settings.cookie_name)
        if not token:
            raise AppError(401, "UNAUTHENTICATED")
        session = await resolve_session(db, token)
        if session is None or session.client != "web":
            raise AppError(401, "UNAUTHENTICATED")
        via = "cookie"
        check_cookie_request(request, settings, session.csrf_secret, session.id)

    user = await db.get(User, session.user_id)
    if user is None or user.status != "active":
        raise AppError(401, "UNAUTHENTICATED")

    now = utcnow()
    if now - session.last_seen_at >= TOUCH_EVERY:
        session.last_seen_at = now
        session.idle_expires_at = min(session.expires_at, now + timedelta(days=idle_days))
        await db.commit()
    principal = Principal(user=user, session=session, via=via)
    request.state.principal = principal
    activity = getattr(request.app.state, "ip_activity", None)
    if activity is not None:  # per-IP limits grow with the verified accounts behind one address (config.DEFAULT_IP_SHARES)
        activity.seen(ip_subject(client_ip(request, settings)), str(user.id), user.created_at, now)
    return principal


async def user_rate_limit(request: Request, principal: Principal = Depends(current_principal)) -> None:
    """api.read for safe methods, api.write otherwise, keyed by user."""
    scope = "api.read" if request.method in SAFE_METHODS else "api.write"
    request.app.state.limiter.check(scope, str(principal.user.id))


def user_limit(scope: str) -> Callable:
    """Extra per-user bucket for an expensive route (privacy.export, speaking.score …)."""

    async def _dep(request: Request, principal: Principal = Depends(current_principal)) -> None:
        request.app.state.limiter.check(scope, str(principal.user.id))

    return _dep


async def get_ctx(
    request: Request, db: AsyncSession = Depends(get_db), principal: Principal = Depends(current_principal)
) -> Ctx:
    return Ctx(request=request, db=db, settings=request.app.state.settings, principal=principal)


async def get_anon_ctx(request: Request, db: AsyncSession = Depends(get_db)) -> Ctx:
    return Ctx(request=request, db=db, settings=request.app.state.settings)
