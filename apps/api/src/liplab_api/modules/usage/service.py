from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError

from ...ids import utcnow
from ..learners.models import LearnerProfile
from .catalog import ERROR_EVENTS, EVENTS, fit_props, fit_screen
from .models import UsageDevice, UsageEvent
from .schemas import EventsIn


def key_digest(device_key: str) -> str:
    """Stored proof of a trial device's key: SHA-256 hex. The key itself (high-entropy, from secrets.token_urlsafe) is
    never stored, so a database leak does not reveal it."""
    return hashlib.sha256(device_key.encode("ascii")).hexdigest()


def device_limit_subject(device_id: str, device_key: str | None) -> str:
    """Rate-limit subject for the per-device budget. Keyed by the key hash when present, so rotating device_id without
    the (secret) key does not buy a fresh budget (U4); falls back to device_id for older clients that send no key."""
    return key_digest(device_key) if device_key else device_id


async def register_device(db: AsyncSession, device_id: str, device_key: str | None) -> None:
    """Trust on first use: record the key hash the first time a device presents one. A later, different key for the same
    device is ignored (never overwrites) so an attacker cannot re-key someone else's device by guessing its id."""
    if not device_key:
        return
    if await db.get(UsageDevice, device_id) is not None:
        return
    try:
        async with db.begin_nested():  # a savepoint so a concurrent first-use (duplicate PK) does not poison the batch
            db.add(UsageDevice(device_id=device_id, key_hash=key_digest(device_key), first_seen=utcnow()))
            await db.flush()
    except IntegrityError:
        pass

MAX_AGE = timedelta(days=7)  # an offline device may hold events this long; older ones are not worth believing
FUTURE_SKEW = timedelta(minutes=5)
MAX_PROPS_BYTES = 600


async def self_learner_id(db: AsyncSession, user_id: uuid.UUID) -> uuid.UUID | None:
    return (
        await db.execute(select(LearnerProfile.id).where(LearnerProfile.owner_user_id == user_id, LearnerProfile.kind == "self"))
    ).scalar_one_or_none()


async def ingest(db: AsyncSession, body: EventsIn, learner_id: uuid.UUID | None) -> tuple[int, int]:
    """Store what fits the catalog. Returns (accepted, rejected)."""
    await register_device(db, body.device_id, body.device_key)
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


async def clear_mine(
    db: AsyncSession,
    device_id: str,
    learner_id: uuid.UUID | None,
    device_key: str | None,
    keyless_until: datetime | None,
) -> int:
    """'Delete my usage records'. The signed-in learner's rows (from any device) always go — the account is the proof.
    A trial device's rows go only with proof of ownership (U1): if the device has a registered key, the request must
    carry the matching key; if it has none (an old client that never sent one), it is allowed during the grace window
    (``keyless_until``) and refused after. A device_id alone, after the window, can no longer delete anyone's records."""
    now = utcnow()
    conds = []
    if learner_id is not None:
        conds.append(UsageEvent.learner_id == learner_id)

    dev = await db.get(UsageDevice, device_id)
    if dev is not None:
        device_ok = bool(device_key) and hmac.compare_digest(key_digest(device_key), dev.key_hash)
    else:
        device_ok = keyless_until is None or now < keyless_until
    if device_ok:
        conds.append(UsageEvent.device_id == device_id)

    if not conds:
        return 0
    res = await db.execute(delete(UsageEvent).where(or_(*conds)))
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
