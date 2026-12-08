from __future__ import annotations

import uuid
from typing import Any

from fastapi import Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...deps import Ctx, get_ctx
from ...errors import AppError
from ...ids import uuid7
from ...security.keyring import OWNER_LEARNER, KeyRing
from .models import LearnerProfile
from .schemas import LearnerOut

TABLE = "learner_profiles"


async def create_learner(
    db: AsyncSession,
    keys: KeyRing,
    owner_user_id: uuid.UUID,
    kind: str,
    display_name: str,
    comm_mode: str | None = None,
    settings: dict[str, Any] | None = None,
) -> LearnerProfile:
    learner_id = uuid7()
    await keys.create(OWNER_LEARNER, learner_id)
    name_enc = await keys.seal(OWNER_LEARNER, learner_id, TABLE, "display_name_enc", learner_id, display_name)
    row = LearnerProfile(
        id=learner_id,
        owner_user_id=owner_user_id,
        kind=kind,
        display_name_enc=name_enc,
        settings=settings or {},
    )
    await set_comm_mode(keys, row, comm_mode)
    db.add(row)
    return row


async def set_comm_mode(keys: KeyRing, row: LearnerProfile, value: str | None) -> None:
    row.comm_mode_enc = None if value is None else await keys.seal(OWNER_LEARNER, row.id, TABLE, "comm_mode_enc", row.id, value)


async def comm_mode_of(keys: KeyRing, row: LearnerProfile) -> str | None:
    if row.comm_mode_enc is None:
        return None
    return await keys.open(OWNER_LEARNER, row.id, TABLE, "comm_mode_enc", row.id, row.comm_mode_enc)


async def count_learners(db: AsyncSession, owner_user_id: uuid.UUID) -> int:
    return (
        await db.execute(select(func.count()).select_from(LearnerProfile).where(LearnerProfile.owner_user_id == owner_user_id))
    ).scalar_one()


async def has_self_learner(db: AsyncSession, owner_user_id: uuid.UUID) -> bool:
    row = (
        await db.execute(
            select(LearnerProfile.id).where(LearnerProfile.owner_user_id == owner_user_id, LearnerProfile.kind == "self").limit(1)
        )
    ).scalar_one_or_none()
    return row is not None


async def list_learners(db: AsyncSession, owner_user_id: uuid.UUID) -> list[LearnerProfile]:
    return list(
        (
            await db.execute(
                select(LearnerProfile).where(LearnerProfile.owner_user_id == owner_user_id).order_by(LearnerProfile.id)
            )
        ).scalars()
    )


async def to_out(keys: KeyRing, row: LearnerProfile) -> LearnerOut:
    name = await keys.open(OWNER_LEARNER, row.id, TABLE, "display_name_enc", row.id, row.display_name_enc)
    return LearnerOut(
        id=row.id,
        kind=row.kind,
        display_name=name,
        comm_mode=await comm_mode_of(keys, row),
        settings=row.settings or {},
        created_at=row.created_at,
    )


async def set_display_name(keys: KeyRing, row: LearnerProfile, name: str) -> None:
    row.display_name_enc = await keys.seal(OWNER_LEARNER, row.id, TABLE, "display_name_enc", row.id, name)


def require_learner(scope: str = "owner"):
    """Dependency for every /learners/{learner_id}/… route.

    Another account's learner answers 404, not 403 (05 §3.2). ``scope`` names the permission a care link would need
    (e.g. "hearing:read"); until care links exist (M8) only the owning account passes.
    """

    async def _dep(learner_id: uuid.UUID, ctx: Ctx = Depends(get_ctx)) -> LearnerProfile:
        row = await ctx.db.get(LearnerProfile, learner_id)
        if row is None or row.owner_user_id != ctx.user.id:
            raise AppError(404, "NOT_FOUND")
        return row

    _dep.__name__ = f"require_learner_{scope.replace(':', '_')}"
    return _dep
