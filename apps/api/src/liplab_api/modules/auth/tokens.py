"""App (Capacitor) token login: a short access token plus a rotating refresh token, one pair per device.

The web keeps its cookie session untouched. An app device is an ``AuthSession`` row (``client`` ios/android) that
carries a device name; the tokens hang off it:

* access token ``lpa1.<session>.<expiry>.<mac>``: stateless HMAC (15 minutes). Every request still loads the session
  row, so revoking the session (logout, per-device revoke, logout-all, account deletion) kills the access token too.
* refresh token ``lpr1_<random>``: only its SHA-256 is stored, one row per rotation. Using it returns a new pair and
  marks the old row used. Presenting a used token again means it was copied, so the whole device session is revoked.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ...config import Settings
from ...errors import AppError
from ...security.device import clean
from ...ids import utcnow, uuid7
from ...security.crypto import b64e
from .models import AppAuthCode, AuthSession, RefreshToken, User

ACCESS_PREFIX = "lpa1."
REFRESH_PREFIX = "lpr1_"
APP_CODE_PREFIX = "lpc1_"
APP_CODE_TTL_S = 60


def token_hash(token: str) -> str:  # same as deps.token_hash (not imported: deps imports this module)
    return hashlib.sha256(token.encode()).hexdigest()


@dataclass
class TokenPair:
    access_token: str
    refresh_token: str
    expires_in: int
    refresh_expires_in: int


def _access_key(settings: Settings) -> bytes:
    return hmac.new(settings.bidx_key_bytes, b"liplab:app-access-token", hashlib.sha256).digest()


def _mac(settings: Settings, session_id: uuid.UUID, exp: int) -> str:
    return b64e(hmac.new(_access_key(settings), f"{session_id.hex}.{exp}".encode("ascii"), hashlib.sha256).digest())


def make_access_token(settings: Settings, session_id: uuid.UUID, now: datetime | None = None) -> tuple[str, int]:
    exp = int(((now or utcnow()) + timedelta(seconds=settings.access_token_ttl_s)).timestamp())
    return f"{ACCESS_PREFIX}{session_id.hex}.{exp}.{_mac(settings, session_id, exp)}", settings.access_token_ttl_s


def parse_access_token(settings: Settings, token: str) -> uuid.UUID | None:
    """The session id a valid, unexpired access token names; None for anything else."""
    if not token.startswith(ACCESS_PREFIX):
        return None
    parts = token[len(ACCESS_PREFIX):].split(".")
    if len(parts) != 3:
        return None
    sid_hex, exp_raw, mac = parts
    try:
        sid = uuid.UUID(hex=sid_hex)
        exp = int(exp_raw)
    except ValueError:
        return None
    if not hmac.compare_digest(mac, _mac(settings, sid, exp)):
        return None
    if exp <= int(utcnow().timestamp()):
        return None
    return sid


def promote_app_session(settings: Settings, session: AuthSession, device_name: str | None) -> None:
    """Turn a freshly created native session into a device session: longer absolute life, idle set by refresh use."""
    now = utcnow()
    session.device_name = clean(device_name, 64) or session.device_name  # the name the app typed, else the one read from the request
    session.expires_at = now + timedelta(days=settings.app_session_days)
    session.idle_expires_at = min(session.expires_at, now + timedelta(days=settings.refresh_idle_days))


async def issue_pair(db: AsyncSession, settings: Settings, session: AuthSession) -> TokenPair:
    """New refresh row + access token for ``session`` (not committed)."""
    now = utcnow()
    refresh = REFRESH_PREFIX + secrets.token_urlsafe(32)
    expires = min(session.expires_at, now + timedelta(days=settings.refresh_idle_days))
    db.add(
        RefreshToken(
            id=uuid7(), session_id=session.id, user_id=session.user_id, token_hash=token_hash(refresh),
            created_at=now, expires_at=expires,
        )
    )
    session.last_seen_at = now
    session.idle_expires_at = expires
    access, ttl = make_access_token(settings, session.id, now)
    return TokenPair(access, refresh, ttl, max(0, int((expires - now).total_seconds())))


async def rotate(db: AsyncSession, settings: Settings, refresh_token: str) -> tuple[AuthSession, TokenPair, bool]:
    """Exchange a refresh token for a new pair. Returns (session, pair, reuse_detected=False) or raises.

    A token that was already used revokes its whole device session (the audit trail is the caller's job: it gets the
    ``AppError`` with ``extra={"reuse": True}``)."""
    unauthenticated = AppError(401, "UNAUTHENTICATED")
    if not refresh_token.startswith(REFRESH_PREFIX):
        raise unauthenticated
    now = utcnow()
    row = (
        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash(refresh_token)))
    ).scalar_one_or_none()
    if row is None:
        raise unauthenticated
    session = await db.get(AuthSession, row.session_id)
    if session is None or session.revoked_at is not None or session.client == "web":
        raise unauthenticated
    if row.used_at is not None:
        session.revoked_at = now
        await db.commit()
        raise AppError(401, "UNAUTHENTICATED", extra={"reuse": True, "session": str(session.id)})
    if row.expires_at <= now or session.expires_at <= now or session.idle_expires_at <= now:
        raise unauthenticated
    user = await db.get(User, session.user_id)
    if user is None or user.status != "active":
        raise unauthenticated
    claimed = await db.execute(
        update(RefreshToken).where(RefreshToken.id == row.id, RefreshToken.used_at.is_(None)).values(used_at=now)
    )
    if claimed.rowcount != 1:  # a concurrent request spent it first: same as a replay
        await db.rollback()
        session = await db.get(AuthSession, row.session_id)
        if session is not None:
            session.revoked_at = now
            await db.commit()
        raise AppError(401, "UNAUTHENTICATED", extra={"reuse": True, "session": str(row.session_id)})
    await db.execute(delete(RefreshToken).where(RefreshToken.session_id == session.id, RefreshToken.expires_at < now))
    pair = await issue_pair(db, settings, session)
    await db.commit()
    return session, pair, False


async def revoke_by_refresh(db: AsyncSession, refresh_token: str) -> uuid.UUID | None:
    """Log a device out from its refresh token alone (the access token may already be gone)."""
    if not refresh_token.startswith(REFRESH_PREFIX):
        return None
    row = (
        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash(refresh_token)))
    ).scalar_one_or_none()
    if row is None:
        return None
    now = utcnow()
    # Only the device's *current* refresh token can log it out. A rotated-away (used) or expired token must not: an
    # attacker who got hold of one stale token could otherwise force-log-out the live session (griefing). Reuse of a
    # token to *authenticate* is still caught in rotate() (that path revokes, as it signals theft).
    if row.used_at is not None or row.expires_at <= now:
        return None
    session = await db.get(AuthSession, row.session_id)
    if session is None or session.revoked_at is not None:
        return None
    session.revoked_at = now
    await db.commit()
    return session.id


async def make_app_code(db: AsyncSession, user_id: uuid.UUID, code_challenge: str) -> str:
    """One-time code for the deep link back into the app (stored as a hash, bound to the app's PKCE challenge)."""
    now = utcnow()
    code = APP_CODE_PREFIX + secrets.token_urlsafe(32)
    await db.execute(delete(AppAuthCode).where(AppAuthCode.expires_at < now - timedelta(hours=1)))
    db.add(
        AppAuthCode(
            id=uuid7(), user_id=user_id, code_hash=token_hash(code), code_challenge=code_challenge,
            expires_at=now + timedelta(seconds=APP_CODE_TTL_S), created_at=now,
        )
    )
    await db.commit()
    return code


async def redeem_app_code(db: AsyncSession, code: str, verifier: str) -> uuid.UUID:
    """Spend a deep-link code; returns the user id. Any failure is the same ``APP_CODE_INVALID``."""
    from .oauth import verify_pkce  # local: oauth imports this module's neighbours

    invalid = AppError(400, "APP_CODE_INVALID")
    now = utcnow()
    row = (await db.execute(select(AppAuthCode).where(AppAuthCode.code_hash == token_hash(code)))).scalar_one_or_none()
    if row is None or row.used_at is not None or row.expires_at <= now:
        raise invalid
    claimed = await db.execute(
        update(AppAuthCode).where(AppAuthCode.id == row.id, AppAuthCode.used_at.is_(None)).values(used_at=now)
    )
    await db.commit()
    if claimed.rowcount != 1 or not verify_pkce(verifier, row.code_challenge):
        raise invalid
    return row.user_id
