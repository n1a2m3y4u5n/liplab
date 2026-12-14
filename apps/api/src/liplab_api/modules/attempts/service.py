"""Question-record sync: append-only, idempotent per (learner, record id), sealed with the learner DEK (like the practice log)."""
from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ...deps import Ctx
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.keyring import OWNER_LEARNER
from ..learners.models import LearnerProfile
from .models import AttemptRecord
from .schemas import AttemptIn, AttemptResult, AttemptsIn, AttemptsOut, AttemptsPage

TABLE = "attempt_records"
EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
FUTURE_SKEW_MS = 5 * 60 * 1000
MAX_AGE_MS = 400 * 86400 * 1000


def to_dt(ms: int) -> datetime:
    return EPOCH + timedelta(milliseconds=ms)


def to_ms(dt: datetime) -> int:
    return (dt.astimezone(UTC) - EPOCH) // timedelta(milliseconds=1)


def mac_of(dek: bytes, doc: dict[str, Any]) -> str:
    key = hmac.new(dek, b"liplab:attempts:mac:v1", hashlib.sha256).digest()
    canon = json.dumps(doc, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    return hmac.new(key, canon, hashlib.sha256).hexdigest()


def doc_of(a: AttemptIn) -> dict[str, Any]:
    return a.model_dump(mode="json", by_alias=True, exclude_none=True)


async def upload(ctx: Ctx, learner: LearnerProfile, body: AttemptsIn) -> AttemptsOut:
    now = to_ms(utcnow())
    for a in body.attempts:  # a record from the future or far past is a broken clock, not a record
        if a.t > now + FUTURE_SKEW_MS or a.t < now - MAX_AGE_MS:
            raise AppError(422, "VALIDATION_FAILED", "t out of range")
    dek = await ctx.keys.get(OWNER_LEARNER, learner.id)
    docs = [doc_of(a) for a in body.attempts]
    results: list[AttemptResult] = []
    async with ctx.state.practice_locks.get(learner.id):
        ids = list({d["id"] for d in docs})
        known: dict[str, str] = dict(
            (
                await ctx.db.execute(
                    select(AttemptRecord.client_id, AttemptRecord.payload_mac).where(
                        AttemptRecord.learner_id == learner.id, AttemptRecord.client_id.in_(ids)
                    )
                )
            ).all()
        )
        for doc in docs:
            cid, mac = doc["id"], mac_of(dek, doc)
            if cid in known:
                status = "duplicate" if hmac.compare_digest(known[cid], mac) else "conflict"
            else:
                row_id = uuid7()
                ctx.db.add(AttemptRecord(
                    id=row_id, learner_id=learner.id, client_id=cid, t=to_dt(doc["t"]), payload_mac=mac,
                    payload_enc=await ctx.keys.seal_json(OWNER_LEARNER, learner.id, TABLE, "payload_enc", row_id, doc),
                ))
                known[cid] = mac
                status = "created"
            results.append(AttemptResult(id=cid, status=status))
        try:
            await ctx.db.commit()
        except IntegrityError as exc:
            await ctx.db.rollback()
            raise AppError(409, "CONFLICT") from exc
    count = {k: sum(1 for r in results if r.status == k) for k in ("created", "duplicate", "conflict")}
    return AttemptsOut(results=results, **count)


async def open_row(ctx: Ctx, row: AttemptRecord) -> AttemptIn:
    doc = await ctx.keys.open_json(OWNER_LEARNER, row.learner_id, TABLE, "payload_enc", row.id, row.payload_enc)
    return AttemptIn.model_validate(doc)


async def page(
    ctx: Ctx, learner_id: uuid.UUID, *, after: uuid.UUID | None, since: int | None, until: int | None, limit: int
) -> AttemptsPage:
    """Oldest-received first; ``since``/``until`` (epoch ms, since inclusive, until exclusive) pick a date range."""
    q = select(AttemptRecord).where(AttemptRecord.learner_id == learner_id)
    if after is not None:
        q = q.where(AttemptRecord.id > after)
    if since is not None:
        q = q.where(AttemptRecord.t >= to_dt(since))
    if until is not None:
        q = q.where(AttemptRecord.t < to_dt(until))
    rows = (await ctx.db.execute(q.order_by(AttemptRecord.id).limit(limit + 1))).scalars().all()
    more = len(rows) > limit
    rows = rows[:limit]
    items = [await open_row(ctx, r) for r in rows]
    cursor = str(rows[-1].id) if rows else (str(after) if after is not None else None)
    return AttemptsPage(items=items, next_cursor=cursor, has_more=more)


async def learner_rows(db: AsyncSession, learner_id: uuid.UUID) -> list[AttemptRecord]:
    q = select(AttemptRecord).where(AttemptRecord.learner_id == learner_id).order_by(AttemptRecord.t, AttemptRecord.client_id)
    return list((await db.execute(q)).scalars())


async def export_rows(ctx_keys: Any, db: AsyncSession, learner_id: uuid.UUID) -> list[dict[str, Any]]:
    out = []
    for r in await learner_rows(db, learner_id):
        out.append(json.loads(json.dumps(
            await ctx_keys.open_json(OWNER_LEARNER, r.learner_id, TABLE, "payload_enc", r.id, r.payload_enc))))
    return out
