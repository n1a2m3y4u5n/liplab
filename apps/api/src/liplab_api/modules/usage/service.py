from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...ids import utcnow
from ..learners.models import LearnerProfile
from .catalog import ERROR_EVENTS, EVENTS, fit_props, fit_screen
from .models import UsageEvent
from .schemas import EventsIn

MAX_AGE = timedelta(days=7)  # an offline device may hold events this long; older ones are not worth believing
FUTURE_SKEW = timedelta(minutes=5)
MAX_PROPS_BYTES = 600


async def self_learner_id(db: AsyncSession, user_id: uuid.UUID) -> uuid.UUID | None:
    return (
        await db.execute(select(LearnerProfile.id).where(LearnerProfile.owner_user_id == user_id, LearnerProfile.kind == "self"))
    ).scalar_one_or_none()


async def ingest(db: AsyncSession, body: EventsIn, learner_id: uuid.UUID | None) -> tuple[int, int]:
    """Store what fits the catalog. Returns (accepted, rejected)."""
    now = utcnow()
    rows: list[UsageEvent] = []
    rejected = 0
    for ev in body.events:
        if ev.n not in EVENTS or (body.level == "errors" and ev.n not in ERROR_EVENTS):
            rejected += 1
            continue
        try:
            props = fit_props(ev.n, ev.p)
            screen = fit_screen(ev.sc)
        except ValueError:
            rejected += 1
            continue
        if len(json.dumps(props, ensure_ascii=False)) > MAX_PROPS_BYTES:
            rejected += 1
            continue
        t = datetime.fromtimestamp(ev.t / 1000, tz=UTC)
        if t < now - MAX_AGE:
            rejected += 1
            continue
        if t > now + FUTURE_SKEW:
            t = now  # a wrong clock: keep the event, at the time it arrived
        rows.append(UsageEvent(
            t=t, received_at=now, name=ev.n, screen=screen, props=props, session_id=ev.s, device_id=body.device_id,
            level=body.level, learner_id=learner_id,
        ))
    db.add_all(rows)
    await db.flush()
    return len(rows), rejected


async def clear_mine(db: AsyncSession, device_id: str, learner_id: uuid.UUID | None) -> int:
    """'Delete my usage records': this device's rows, and the signed-in learner's rows from any device."""
    cond = UsageEvent.device_id == device_id
    if learner_id is not None:
        cond = or_(cond, UsageEvent.learner_id == learner_id)
    res = await db.execute(delete(UsageEvent).where(cond))
    await db.flush()
    return res.rowcount or 0


async def purge_for_learners(db: AsyncSession, learner_ids: list[uuid.UUID]) -> int:
    """Account deletion: the learners' events, and the events of every device that ever signed in as them (the same
    device's earlier, not-signed-in events would otherwise stay linkable through the device id)."""
    if not learner_ids:
        return 0
    devices = (await db.execute(select(UsageEvent.device_id).where(UsageEvent.learner_id.in_(learner_ids)).distinct())).scalars().all()
    cond = UsageEvent.learner_id.in_(learner_ids)
    if devices:
        cond = or_(cond, UsageEvent.device_id.in_(devices))
    res = await db.execute(delete(UsageEvent).where(cond))
    return res.rowcount or 0
