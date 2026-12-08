"""Apply provider events to the grant ledger, once each (06-monetization §6.2–6.3)."""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ...ids import utcnow
from ..auth.models import User
from ..entitlements.models import EntitlementGrant
from .catalog import PAID_PLANS
from .models import BillingEvent
from .providers import EventIn

# A failed renewal keeps the features for 7 days while the provider retries on days 1, 3 and 7 (§6.2).
RETRY_GRACE = timedelta(days=7)


def _later(a: datetime | None, b: datetime | None) -> datetime | None:
    if a is None:
        return None  # an open-ended grant stays open-ended
    return a if b is None else max(a, b)


async def _grant_for(db: AsyncSession, provider: str, ref: str) -> EntitlementGrant | None:
    gid = (
        await db.execute(
            select(BillingEvent.grant_id)
            .where(BillingEvent.provider == provider, BillingEvent.ref == ref, BillingEvent.grant_id.is_not(None))
            .limit(1)
        )
    ).scalar_one_or_none()
    return await db.get(EntitlementGrant, gid) if gid else None


async def apply_events(db: AsyncSession, provider: str, events: list[EventIn]) -> list[str]:
    """One outcome per event: applied | orphan | duplicate. Commits."""
    outcomes: list[str] = []
    for ev in events:
        seen = (
            await db.execute(select(BillingEvent.id).where(BillingEvent.provider == provider, BillingEvent.event_key == ev.id))
        ).scalar_one_or_none()
        if seen is not None:
            outcomes.append("duplicate")
            continue
        now = utcnow()
        grant = await _grant_for(db, provider, ev.ref)
        if ev.kind == "purchased" and grant is None:
            user = await db.get(User, ev.user_id) if ev.user_id else None
            if user is not None and ev.plan in PAID_PLANS and ev.period_end is not None and ev.period_end > now:
                grant = EntitlementGrant(user_id=user.id, plan=ev.plan, source=provider, starts_at=now, ends_at=ev.period_end)
                db.add(grant)
                await db.flush()
        elif grant is not None and ev.kind in ("purchased", "renewed"):
            grant.ends_at, grant.status = _later(grant.ends_at, ev.period_end), "active"
        elif grant is not None and ev.kind == "payment_failed":
            grant.ends_at = _later(grant.ends_at, (ev.period_end or now) + RETRY_GRACE)
        elif grant is not None and ev.kind == "expired":
            grant.status, grant.ends_at = "ended", min(grant.ends_at or now, now)
        elif grant is not None and ev.kind == "refunded":
            grant.status, grant.ends_at = "revoked", now
        # canceled: nothing changes, the paid period runs out on its own
        outcome = "applied" if grant is not None else "orphan"
        db.add(
            BillingEvent(
                provider=provider, event_key=ev.id, kind=ev.kind, ref=ev.ref, plan=ev.plan, period_end=ev.period_end,
                user_id=grant.user_id if grant is not None else None, grant_id=grant.id if grant is not None else None,
                outcome=outcome,
            )
        )
        await db.flush()
        outcomes.append(outcome)
    await db.commit()
    return outcomes
