"""Server-side entitlement decisions (06-monetization §6.2). Clients only get a 60-second display snapshot."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from fastapi import Depends
from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ...deps import Ctx, get_ctx
from ...errors import AppError
from ...ids import kst_day, utcnow
from ..auth.models import User
from .keys import ALL_KEYS, UNLIMITED, Value, everything, is_unlocked, union
from .models import EntitlementGrant, EntitlementWouldBlock, FeatureFlag, UsageCount

BETA_FLAG = "beta_all_free"
LAUNCH_GRACE_DAYS = 30


async def get_flag(db: AsyncSession, key: str, default: Any = None) -> Any:
    row = await db.get(FeatureFlag, key)
    return default if row is None else row.value


async def set_flag(db: AsyncSession, key: str, value: Any) -> None:
    row = await db.get(FeatureFlag, key)
    if row is None:
        db.add(FeatureFlag(key=key, value=value, updated_at=utcnow()))
    else:
        row.value = value
        row.updated_at = utcnow()


async def seed_flags(db: AsyncSession, beta_all_free: bool) -> None:
    """First start only: the DB flag is the source of truth afterwards."""
    if await db.get(FeatureFlag, BETA_FLAG) is None:
        db.add(FeatureFlag(key=BETA_FLAG, value=beta_all_free, updated_at=utcnow()))
        await db.commit()


@dataclass
class Resolved:
    beta: bool
    plans: list[str]
    sources: list[str]
    values: dict[str, Value]  # what the user gets now
    base: dict[str, Value]  # what the user would get without beta_all_free


async def active_grants(db: AsyncSession, user_id: uuid.UUID, now: datetime) -> list[EntitlementGrant]:
    return list(
        (
            await db.execute(
                select(EntitlementGrant).where(
                    EntitlementGrant.user_id == user_id,
                    EntitlementGrant.status == "active",
                    EntitlementGrant.starts_at <= now,
                    or_(EntitlementGrant.ends_at.is_(None), EntitlementGrant.ends_at > now),
                )
            )
        ).scalars()
    )


async def resolve(db: AsyncSession, user_id: uuid.UUID, now: datetime | None = None) -> Resolved:
    now = now or utcnow()
    beta = bool(await get_flag(db, BETA_FLAG, False))
    grants = await active_grants(db, user_id, now)
    plans = sorted({g.plan for g in grants})
    base = union(plans)
    sources = sorted({g.source for g in grants} | ({"beta"} if beta else set()))
    return Resolved(beta=beta, plans=plans or ["basic"], sources=sources, values=everything() if beta else base, base=base)


async def record_would_block(db: AsyncSession, user_id: uuid.UUID, feature: str) -> None:
    day = kst_day(utcnow())
    result = await db.execute(
        update(EntitlementWouldBlock)
        .where(EntitlementWouldBlock.user_id == user_id, EntitlementWouldBlock.feature == feature, EntitlementWouldBlock.day == day)
        .values(n=EntitlementWouldBlock.n + 1)
    )
    if result.rowcount == 0:
        db.add(EntitlementWouldBlock(user_id=user_id, feature=feature, day=day, n=1))
    await db.flush()


async def used_today(db: AsyncSession, user_id: uuid.UUID, feature: str) -> int:
    """Today's (KST) count for a quota key tracked in UsageCount."""
    row = await db.get(UsageCount, (user_id, feature, kst_day(utcnow())))
    return row.n if row else 0


async def count_use(db: AsyncSession, user_id: uuid.UUID, feature: str) -> None:
    """Add one use for today (KST). The caller commits."""
    day = kst_day(utcnow())
    result = await db.execute(
        update(UsageCount)
        .where(UsageCount.user_id == user_id, UsageCount.feature == feature, UsageCount.day == day)
        .values(n=UsageCount.n + 1)
    )
    if result.rowcount == 0:
        db.add(UsageCount(user_id=user_id, feature=feature, day=day, n=1))
    await db.flush()


async def reserve_use(ctx: Ctx, key: str) -> None:
    """Take one of today's (KST) uses of a quota key *before* the work, atomically (security review L3): the count is
    raised only while it is under the limit, in one UPDATE, so concurrent requests can't all pass a read-then-check.
    ``release_use`` gives it back when the work didn't count (an abstention, an error). Commits."""
    if key not in ALL_KEYS:
        raise ValueError(f"unknown entitlement key {key}")
    r = await resolve(ctx.db, ctx.user.id)
    base, limit = r.base[key], r.values[key]
    day = kst_day(utcnow())
    if r.beta and base is not UNLIMITED and await used_today(ctx.db, ctx.user.id, key) >= base:
        await record_would_block(ctx.db, ctx.user.id, key)
    dialect = ctx.db.get_bind().dialect.name
    if dialect == "sqlite":
        from sqlalchemy.dialects.sqlite import insert
    elif dialect == "postgresql":
        from sqlalchemy.dialects.postgresql import insert
    else:  # pragma: no cover
        raise RuntimeError("unsupported database for usage counts")
    await ctx.db.execute(
        insert(UsageCount).values(user_id=ctx.user.id, feature=key, day=day, n=0)
        .on_conflict_do_nothing(index_elements=["user_id", "feature", "day"])
    )
    q = update(UsageCount).where(UsageCount.user_id == ctx.user.id, UsageCount.feature == key, UsageCount.day == day)
    if limit is not UNLIMITED:
        q = q.where(UsageCount.n < limit)
    taken = (await ctx.db.execute(q.values(n=UsageCount.n + 1))).rowcount == 1
    await ctx.db.commit()
    if not taken:
        raise AppError(403, "QUOTA_EXCEEDED", extra={"feature": key, "limit": limit})


async def release_use(ctx: Ctx, key: str) -> None:
    """Give back a use taken by ``reserve_use`` today. Commits."""
    day = kst_day(utcnow())
    await ctx.db.execute(
        update(UsageCount)
        .where(UsageCount.user_id == ctx.user.id, UsageCount.feature == key, UsageCount.day == day, UsageCount.n > 0)
        .values(n=UsageCount.n - 1)
    )
    await ctx.db.commit()


async def require(ctx: Ctx, key: str) -> Value:
    if key not in ALL_KEYS:
        raise ValueError(f"unknown entitlement key {key}")
    r = await resolve(ctx.db, ctx.user.id)
    if r.beta and not is_unlocked(key, r.base[key]):
        await record_would_block(ctx.db, ctx.user.id, key)
        await ctx.db.commit()
    if not is_unlocked(key, r.values[key]):
        raise AppError(403, "ENTITLEMENT_REQUIRED", extra={"feature": key})
    return r.values[key]


async def check_limit(ctx: Ctx, key: str, used: int) -> None:
    """Quota keys (daily sessions, max learners …): ``used`` is what the user already has/consumed."""
    if key not in ALL_KEYS:
        raise ValueError(f"unknown entitlement key {key}")
    r = await resolve(ctx.db, ctx.user.id)
    base, limit = r.base[key], r.values[key]
    if r.beta and base is not UNLIMITED and used >= base:
        await record_would_block(ctx.db, ctx.user.id, key)
    if limit is not UNLIMITED and used >= limit:
        await ctx.db.commit()
        raise AppError(403, "QUOTA_EXCEEDED", extra={"feature": key, "limit": limit})


def require_entitlement(key: str):
    """Route dependency. Never attach to ALWAYS_FREE features (a test walks the routes to enforce this)."""
    if key not in ALL_KEYS:
        raise ValueError(f"unknown entitlement key {key}")

    async def _dep(ctx: Ctx = Depends(get_ctx)) -> Value:
        return await require(ctx, key)

    _dep.__name__ = f"require_entitlement_{key.replace('.', '_')}"
    _dep.liplab_entitlement = key  # type: ignore[attr-defined]
    return _dep


async def end_beta(db: AsyncSession, now: datetime | None = None, grace_days: int = LAUNCH_GRACE_DAYS) -> int:
    """Turn beta_all_free off and give every active account a beta_grace grant until D+30 (06 §4, §6.2)."""
    now = now or utcnow()
    users = (await db.execute(select(User.id).where(User.status == "active"))).scalars().all()
    until = now + timedelta(days=grace_days)
    for user_id in users:
        db.add(EntitlementGrant(user_id=user_id, plan="beta", source="beta_grace", starts_at=now, ends_at=until))
    await set_flag(db, BETA_FLAG, False)
    await set_flag(db, "launch_grace_until", until.isoformat())
    await db.commit()
    return len(users)
