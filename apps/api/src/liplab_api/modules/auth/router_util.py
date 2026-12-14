"""Response builders shared by the cookie routes (router.py) and the app token routes (app_login.py)."""
from __future__ import annotations

import uuid

from sqlalchemy import select

from ...deps import Ctx
from .models import AuthIdentity, AuthSession, User
from .schemas import SessionOut, UserOut
from .service import is_placeholder_email, user_display_name


def session_out(s: AuthSession, current_id: uuid.UUID | None = None) -> SessionOut:
    return SessionOut(
        id=s.id, client=s.client, device_name=s.device_name, created_at=s.created_at, last_seen_at=s.last_seen_at,
        expires_at=s.expires_at, current=s.id == current_id,
    )


async def user_out(ctx: Ctx, user: User, email: str) -> UserOut:
    return UserOut(
        id=user.id,
        kind=user.kind,
        email="" if is_placeholder_email(email) else email,
        status=user.status,
        display_name=await user_display_name(ctx, user),
        has_password=bool(user.password_hash),
        email_verified=user.email_verified_at is not None,
        providers=list(
            (
                await ctx.db.execute(
                    select(AuthIdentity.provider).where(AuthIdentity.user_id == user.id).order_by(AuthIdentity.created_at.asc())
                )
            ).scalars()
        ),
    )
