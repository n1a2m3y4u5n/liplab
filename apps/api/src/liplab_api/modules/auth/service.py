"""Sign-up, login (with the ported DB-atomic account lock), sessions, logout."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import uuid
from datetime import timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from ...config import Settings
from ...deps import Ctx, token_hash
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.crypto import blind_index
from ...security.device import request_device
from ...security.keyring import OWNER_LEARNER, OWNER_USER
from ...security.passwords import check_policy
from ...security.ratelimit import ip_subject
from ..learners.models import LearnerProfile
from ..learners.service import create_learner
from ..privacy.service import record_consent
from .models import AuthIdentity, AuthSession, LoginAttempt, User

TERMS_VERSION = "2026-12-15-3"  # 이용약관·개인정보 처리방침 판(modules/legal/pages.py VERSIONS 의 key 와 같게)

# A social sign-in that returns no email (Kakao without the email consent) still needs a unique, never-mailed address for
# the account row. It is shown to nobody: user_out hides it and account deletion asks for DELETE_CONFIRM_WORD instead.
PLACEHOLDER_EMAIL_DOMAIN = "social.liplab.local"
DELETE_CONFIRM_WORD = "삭제"


def is_placeholder_email(email: str | None) -> bool:
    return bool(email) and email.strip().lower().endswith("@" + PLACEHOLDER_EMAIL_DOMAIN)


async def create_session(
    db: AsyncSession, settings: Settings, user_id: uuid.UUID, client: str, request: Request | None = None
) -> tuple[AuthSession, str]:
    """256-bit opaque token; only its SHA-256 is stored. Keeps at most N live sessions (oldest revoked)."""
    token = secrets.token_urlsafe(32)
    now = utcnow()
    session = AuthSession(
        id=uuid7(),
        token_hash=token_hash(token),
        user_id=user_id,
        client=client,
        csrf_secret=os.urandom(32),
        last_seen_at=now,
        idle_expires_at=now + timedelta(days=settings.session_idle_days),
        expires_at=now + timedelta(days=settings.session_absolute_days),
        device_name=request_device(request, client),
    )
    db.add(session)
    await db.flush()
    live = (
        await db.execute(
            select(AuthSession)
            .where(
                AuthSession.user_id == user_id,
                AuthSession.revoked_at.is_(None),
                AuthSession.expires_at > now,
                AuthSession.idle_expires_at > now,
            )
            .order_by(AuthSession.created_at.desc(), AuthSession.id.desc())
        )
    ).scalars().all()
    for old in live[settings.max_sessions_per_user:]:
        old.revoked_at = now
    return session, token


async def reserve_attempt(db: AsyncSession, key: str, limit: int, window_s: int) -> None:
    """Ported from the old login_guard: an atomic UPDATE … WHERE attempts < limit shared by every worker."""
    now = utcnow()
    await db.execute(delete(LoginAttempt).where(LoginAttempt.expires_at <= now))
    dialect = db.get_bind().dialect.name
    if dialect == "sqlite":
        from sqlalchemy.dialects.sqlite import insert
    elif dialect == "postgresql":
        from sqlalchemy.dialects.postgresql import insert
    else:  # pragma: no cover
        raise RuntimeError("unsupported database for the login lock")
    await db.execute(
        insert(LoginAttempt)
        .values(key=key, attempts=0, expires_at=now + timedelta(seconds=window_s))
        .on_conflict_do_nothing(index_elements=["key"])
    )
    result = await db.execute(
        update(LoginAttempt).where(LoginAttempt.key == key, LoginAttempt.attempts < limit).values(attempts=LoginAttempt.attempts + 1)
    )
    await db.commit()
    if result.rowcount != 1:
        row = await db.get(LoginAttempt, key)
        retry = max(1, int((row.expires_at - now).total_seconds())) if row else window_s
        raise AppError(429, "ACCOUNT_LOCKED", headers={"Retry-After": str(retry)})


async def clear_attempts(db: AsyncSession, key: str) -> None:
    await db.execute(delete(LoginAttempt).where(LoginAttempt.key == key))


async def find_user(db: AsyncSession, bidx: str) -> User | None:
    return (await db.execute(select(User).where(User.email_bidx == bidx))).scalar_one_or_none()


async def signup(ctx: Ctx, email: str, password: str, kind: str, client: str, display_name: str | None):
    settings = ctx.settings
    check_policy(password, email)
    bidx = blind_index(settings.bidx_key_bytes, email)
    password_hash = await ctx.state.passwords.hash(password)  # before any database work: no connection held while it queues
    exists = await find_user(ctx.db, bidx) is not None
    await ctx.db.commit()
    if exists:  # the hash above already cost the same as a real sign-up
        raise AppError(409, "EMAIL_UNAVAILABLE")
    user_id = uuid7()
    await ctx.keys.create(OWNER_USER, user_id)
    user = User(
        id=user_id,
        email_bidx=bidx,
        email_enc=await ctx.keys.seal(OWNER_USER, user_id, "users", "email_enc", user_id, email.strip()),
        password_hash=password_hash,
        kind=kind,
        status="active",
    )
    ctx.db.add(user)
    await ctx.db.flush()
    for consent_kind in ("terms", "privacy"):
        await record_consent(ctx.db, user_id, consent_kind, TERMS_VERSION, True)
    if kind == "self":
        await create_learner(ctx.db, ctx.keys, user_id, "self", display_name or "나")
    session, token = await create_session(ctx.db, settings, user_id, client, request=ctx.request)
    try:
        await ctx.db.commit()
    except IntegrityError as exc:  # concurrent sign-up with the same email
        await ctx.db.rollback()
        raise AppError(409, "EMAIL_UNAVAILABLE") from exc
    await ctx.audit("auth.signup", actor_id=user_id, target=f"user:{user_id}", detail={"client": client, "kind": kind})
    return user, session, token, email.strip()


def lock_keys(settings: Settings, bidx: str, ip: str) -> tuple[str, str]:
    """The two login-lock counters for an attempt (security review L5).

    ``(account, network)``: ``login_lock_attempts`` (5) per window, so a stranger guessing from their own network locks
    only themselves out. ``account``: a higher backstop, ``login_lock_account_attempts`` (50) per window, against
    guessing spread over many networks. The network is an IPv4 address or an IPv6 /64 (``ip_subject``), stored only as
    an HMAC with the IP key, like the audit log's IPs."""
    pair = hmac.new(settings.ip_hmac_key_bytes, f"login-lock|{bidx}|{ip_subject(ip)}".encode(), hashlib.sha256).hexdigest()
    return pair, bidx


async def verify_credentials(ctx: Ctx, email: str, password: str, *, lock: bool = True) -> User:
    """``lock=False`` is for nothing in the API today: every password check, including the re-check before deleting an
    account (security review M1), counts toward the lock."""
    settings = ctx.settings
    bidx = blind_index(settings.bidx_key_bytes, email)
    pair, account = lock_keys(settings, bidx, ctx.ip)
    if lock:
        try:
            await reserve_attempt(ctx.db, pair, settings.login_lock_attempts, settings.login_lock_window_s)
            await reserve_attempt(ctx.db, account, settings.login_lock_account_attempts, settings.login_lock_window_s)
        except AppError:
            await ctx.audit("auth.lock", outcome="denied", target=f"bidx:{bidx[:12]}")
            raise
    user = await find_user(ctx.db, bidx)
    # Give the connection back before the password hash: it waits in a queue of 4 and takes ~100 ms, and 200 people
    # logging in together would otherwise sit on every pooled connection doing nothing (found by the load test).
    await ctx.db.commit()
    if user is None or not user.password_hash:
        await ctx.state.passwords.burn(password)
        await ctx.audit("auth.login", outcome="fail", target=f"bidx:{bidx[:12]}")
        raise AppError(401, "INVALID_CREDENTIALS")
    ok, needs_rehash = await ctx.state.passwords.verify(user.password_hash, password)
    if not ok:
        await ctx.audit("auth.login", outcome="fail", actor_id=user.id, target=f"user:{user.id}")
        raise AppError(401, "INVALID_CREDENTIALS")
    if lock:
        await clear_attempts(ctx.db, pair)
        await clear_attempts(ctx.db, account)
    if needs_rehash:
        user.password_hash = await ctx.state.passwords.hash(password)
    return user


async def login(ctx: Ctx, email: str, password: str, client: str):
    user = await verify_credentials(ctx, email, password)
    if user.status != "active":
        await ctx.db.commit()
        raise AppError(403, "ACCOUNT_PENDING_DELETION")
    session, token = await create_session(ctx.db, ctx.settings, user.id, client, request=ctx.request)
    await ctx.db.commit()
    await ctx.audit("auth.login", actor_id=user.id, target=f"user:{user.id}", detail={"client": client})
    return user, session, token


async def user_email(ctx: Ctx, user: User) -> str:
    return await ctx.keys.open(OWNER_USER, user.id, "users", "email_enc", user.id, user.email_enc)


async def user_display_name(ctx: Ctx, user: User) -> str | None:
    learner = (
        await ctx.db.execute(
            select(LearnerProfile).where(LearnerProfile.owner_user_id == user.id, LearnerProfile.kind == "self")
        )
    ).scalar_one_or_none()
    if learner is None:
        return None
    return await ctx.keys.open(OWNER_LEARNER, learner.id, "learner_profiles", "display_name_enc", learner.id, learner.display_name_enc)


async def list_identities(ctx: Ctx, user_id: uuid.UUID) -> list[tuple[AuthIdentity, str | None]]:
    rows = (
        await ctx.db.execute(
            select(AuthIdentity).where(AuthIdentity.user_id == user_id).order_by(AuthIdentity.created_at.asc())
        )
    ).scalars().all()
    out: list[tuple[AuthIdentity, str | None]] = []
    for row in rows:
        em = None
        if row.email_enc is not None:
            em = await ctx.keys.open(OWNER_USER, user_id, "auth_identities", "email_enc", row.id, row.email_enc)
        out.append((row, em))
    return out


async def unlink_identity(ctx: Ctx, user: User, provider: str) -> None:
    async with ctx.state.user_locks.get(user.id):
        rows = (
            await ctx.db.execute(select(AuthIdentity).where(AuthIdentity.user_id == user.id))
        ).scalars().all()
        target = next((r for r in rows if r.provider == provider), None)
        if target is None:
            raise AppError(404, "NOT_FOUND")
        total_methods = (1 if user.password_hash else 0) + len(rows)
        if total_methods <= 1:
            raise AppError(409, "LAST_LOGIN_METHOD")
        await ctx.db.delete(target)
        await ctx.db.commit()
    await ctx.audit("auth.identity_unlink", target=f"user:{user.id}", detail={"provider": provider})


async def list_sessions(db: AsyncSession, user_id: uuid.UUID) -> list[AuthSession]:
    now = utcnow()
    return list(
        (
            await db.execute(
                select(AuthSession)
                .where(
                    AuthSession.user_id == user_id,
                    AuthSession.revoked_at.is_(None),
                    AuthSession.expires_at > now,
                    AuthSession.idle_expires_at > now,
                )
                .order_by(AuthSession.created_at.desc())
            )
        ).scalars()
    )


async def revoke_all(db: AsyncSession, user_id: uuid.UUID) -> int:
    result = await db.execute(
        update(AuthSession).where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None)).values(revoked_at=utcnow())
    )
    return result.rowcount or 0


async def change_password(ctx: Ctx, current_password: str, new_password: str) -> tuple[int, AuthSession | None, str | None]:
    """Signed-in password change. Returns (other sessions revoked, new web session or None, its raw token or None).

    The current password goes through ``verify_credentials`` so it counts toward the same login lock (5 per network,
    50 per account per window) as a login: a stolen session cannot be used to guess the password here. The new password
    follows the sign-up policy. Every other session of the user is revoked, which also kills their refresh tokens (rotate
    refuses a revoked session) and access tokens (every request loads the session row). A web cookie session is replaced
    by a fresh one (a copied cookie dies too); an app device keeps its session and tokens."""
    p = ctx.principal
    assert p is not None
    user = p.user
    if not user.password_hash:  # social-only account: the row is hidden in the app, nothing to change
        raise AppError(409, "NO_PASSWORD")
    email = await user_email(ctx, user)
    # The policy is public, so check it before spending a lock attempt on the current password.
    check_policy(new_password, None if is_placeholder_email(email) else email)
    try:
        await verify_credentials(ctx, email, current_password)
    except AppError as exc:
        if exc.code == "INVALID_CREDENTIALS":
            raise AppError(403, "REAUTH_FAILED") from exc
        raise
    await ctx.db.commit()  # keep the cleared lock counters even if the change stops below
    if hmac.compare_digest(current_password.encode(), new_password.encode()):
        raise AppError(422, "SAME_PASSWORD")
    new_hash = await ctx.state.passwords.hash(new_password)
    now = utcnow()
    async with ctx.state.user_locks.get(user.id):
        user = await ctx.db.get(User, user.id)
        assert user is not None
        user.password_hash = new_hash
        keep = p.session.id if p.session.client != "web" else None
        q = update(AuthSession).where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
        if keep is not None:
            q = q.where(AuthSession.id != keep)
        result = await ctx.db.execute(q.values(revoked_at=now))
        revoked = result.rowcount or 0
        new_session: AuthSession | None = None
        token: str | None = None
        if keep is None:  # web: the old cookie is revoked above, hand this browser a fresh one
            revoked = max(0, revoked - 1)
            new_session, token = await create_session(ctx.db, ctx.settings, user.id, "web", request=ctx.request)
        await ctx.db.commit()
    await ctx.audit(
        "auth.password_change", actor_id=user.id, target=f"user:{user.id}",
        detail={"client": p.session.client, "revoked_others": revoked},
    )
    # No notice mail: no flow sends mail (사장님 결정 2026-12-14, tests/test_log_privacy.py).
    return revoked, new_session, token


# ---- forgotten password: a one-time link the operator hands over (no mail is sent by the server) ----------------------
# The server sends no mail (사장님 결정 2026-12-14). Someone who forgot their password asks through 문의하기; the operator
# checks the request came from the account's address, runs ``python -m liplab_api.tools.account reset-link <email>`` and
# replies with the link from the support mailbox. The token needs no table: it is signed and bound to the current
# password hash, so it stops working the moment the password changes (one use) and after ``RESET_TTL_H`` hours.
RESET_PREFIX = "lpw1."
RESET_TTL_H = 24


def _reset_mac(settings: Settings, user: User, exp: int) -> str:
    key = hmac.new(settings.bidx_key_bytes, b"liplab:password-reset", hashlib.sha256).digest()
    bound = hashlib.sha256((user.password_hash or "").encode()).hexdigest()
    msg = f"{user.id.hex}.{exp}.{bound}".encode()
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:48]


def make_reset_token(settings: Settings, user: User, now=None) -> str:  # noqa: ANN001
    exp = int(((now or utcnow()) + timedelta(hours=RESET_TTL_H)).timestamp())
    return f"{RESET_PREFIX}{user.id.hex}.{exp}.{_reset_mac(settings, user, exp)}"


async def reset_user(db: AsyncSession, settings: Settings, token: str) -> User:
    """The account a reset token names, or ``RESET_LINK_INVALID`` (wrong, expired, used, or account not active)."""
    invalid = AppError(400, "RESET_LINK_INVALID")
    if not token.startswith(RESET_PREFIX):
        raise invalid
    parts = token[len(RESET_PREFIX):].split(".")
    if len(parts) != 3:
        raise invalid
    try:
        uid = uuid.UUID(hex=parts[0])
        exp = int(parts[1])
    except ValueError:
        raise invalid from None
    if exp <= int(utcnow().timestamp()):
        raise invalid
    user = await db.get(User, uid)
    if user is None or user.status != "active" or not user.password_hash:
        raise invalid
    if not hmac.compare_digest(parts[2], _reset_mac(settings, user, exp)):
        raise invalid
    return user


async def reset_password(ctx: Ctx, token: str, new_password: str) -> None:
    """Set a new password from a reset link; every session of the account is logged out."""
    user = await reset_user(ctx.db, ctx.settings, token)
    email = await user_email(ctx, user)
    await ctx.db.commit()
    check_policy(new_password, None if is_placeholder_email(email) else email)
    new_hash = await ctx.state.passwords.hash(new_password)
    async with ctx.state.user_locks.get(user.id):
        user = await reset_user(ctx.db, ctx.settings, token)  # again under the lock: two tabs can't both use one link
        user.password_hash = new_hash
        n = await revoke_all(ctx.db, user.id)
        bidx = user.email_bidx
        await clear_attempts(ctx.db, bidx)  # the per-account login lock; the new password should work right away
        await ctx.db.commit()
    await ctx.audit("auth.password_reset", actor_id=user.id, target=f"user:{user.id}", detail={"revoked": n})
