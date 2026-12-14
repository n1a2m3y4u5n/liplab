"""Feedback rows: create, add words later, export, purge. Free text and device note are sealed; logs get ids and kinds only."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...deps import Ctx
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.keyring import OWNER_FEEDBACK, KeyRing
from .models import Feedback
from .schemas import FeedbackIn


async def create_feedback(ctx: Ctx, data: FeedbackIn) -> Feedback:
    now = utcnow()
    fid = uuid7()
    device = None
    if data.include_device and data.device is not None:
        device = {k: v for k, v in data.device.model_dump().items() if v}
    body_enc = device_enc = context_enc = None
    if data.body is not None or device or data.context is not None:
        await ctx.keys.create(OWNER_FEEDBACK, fid)
        if data.context is not None:
            context_enc = await ctx.keys.seal(OWNER_FEEDBACK, fid, "feedback", "context_enc", fid, data.context)
        if data.body is not None:
            body_enc = await ctx.keys.seal(OWNER_FEEDBACK, fid, "feedback", "body_enc", fid, data.body)
        if device:
            device_enc = await ctx.keys.seal_json(OWNER_FEEDBACK, fid, "feedback", "device_enc", fid, device)
    row = Feedback(
        id=fid,
        user_id=ctx.user.id,
        kind=data.kind,
        mood=data.mood,
        reason=data.reason,
        screen=data.screen,
        item_id=data.item_id,
        practice_kind=data.practice_kind,
        entry=data.entry,
        app_build=data.app_build,
        body_enc=body_enc,
        device_enc=device_enc,
        context_enc=context_enc,
        retention_until=now + timedelta(days=ctx.settings.feedback_retention_days),
        created_at=now,
        updated_at=now,
    )
    ctx.db.add(row)
    await ctx.db.commit()
    await ctx.audit(
        "feedback.create",
        target=f"feedback:{fid}",
        detail={"kind": data.kind, "body": body_enc is not None, "device": device_enc is not None},
    )
    return row


async def set_body(ctx: Ctx, feedback_id: uuid.UUID, body: str) -> Feedback:
    row = await ctx.db.get(Feedback, feedback_id)
    if row is None or row.user_id != ctx.user.id:
        raise AppError(404, "NOT_FOUND")
    await ctx.keys.get_or_create(OWNER_FEEDBACK, row.id)
    row.body_enc = await ctx.keys.seal(OWNER_FEEDBACK, row.id, "feedback", "body_enc", row.id, body)
    row.updated_at = utcnow()
    await ctx.db.commit()
    await ctx.audit("feedback.body_set", target=f"feedback:{row.id}", detail={"kind": row.kind})
    return row


async def export_user_feedback(db: AsyncSession, keys: KeyRing, user_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = (
        await db.execute(select(Feedback).where(Feedback.user_id == user_id).order_by(Feedback.created_at, Feedback.id))
    ).scalars().all()
    out: list[dict[str, Any]] = []
    for r in rows:
        out.append({
            "id": str(r.id),
            "kind": r.kind,
            "mood": r.mood,
            "reason": r.reason,
            "screen": r.screen,
            "item_id": r.item_id,
            "practice_kind": r.practice_kind,
            "entry": r.entry,
            "app_build": r.app_build,
            "context": None if r.context_enc is None else await keys.open(OWNER_FEEDBACK, r.id, "feedback", "context_enc", r.id, r.context_enc),
            "body": None if r.body_enc is None else await keys.open(OWNER_FEEDBACK, r.id, "feedback", "body_enc", r.id, r.body_enc),
            "device": (
                None
                if r.device_enc is None
                else await keys.open_json(OWNER_FEEDBACK, r.id, "feedback", "device_enc", r.id, r.device_enc)
            ),
            "created_at": r.created_at.isoformat(),
            "updated_at": r.updated_at.isoformat(),
        })
    return out


async def purge_expired_feedback(db: AsyncSession, keys: KeyRing, now: datetime | None = None) -> int:
    """보관 기간(retention_until)이 지난 피드백을 지우고 행마다 키도 파기한다. 지운 건수를 돌려준다(호출한 쪽이 commit)."""
    now = now or utcnow()
    rows = (
        await db.execute(select(Feedback.id, Feedback.body_enc, Feedback.device_enc, Feedback.context_enc).where(Feedback.retention_until <= now))
    ).all()
    for fid, body_enc, device_enc, context_enc in rows:
        if body_enc is not None or device_enc is not None or context_enc is not None:
            await keys.destroy(OWNER_FEEDBACK, fid)
    ids = [r[0] for r in rows]
    for i in range(0, len(ids), 500):
        await db.execute(delete(Feedback).where(Feedback.id.in_(ids[i : i + 500])))
    await db.flush()
    return len(ids)


async def purge_user_feedback(db: AsyncSession, keys: KeyRing, user_id: uuid.UUID) -> None:
    """Account deletion: drop the rows and destroy each row's key (the rows would also go with the user by FK cascade)."""
    sealed = (
        await db.execute(
            select(Feedback.id).where(
                Feedback.user_id == user_id,
                Feedback.body_enc.is_not(None) | Feedback.device_enc.is_not(None) | Feedback.context_enc.is_not(None),
            )
        )
    ).scalars().all()
    for fid in sealed:
        await keys.destroy(OWNER_FEEDBACK, fid)
    await db.execute(delete(Feedback).where(Feedback.user_id == user_id))
    await db.flush()
