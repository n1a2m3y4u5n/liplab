from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy.exc import IntegrityError

from ...deps import Ctx, get_ctx, user_rate_limit
from ...errors import AppError
from ..entitlements.service import check_limit
from ..privacy.service import has_consent, purge_learner, record_consent
from .models import LearnerProfile
from .schemas import LearnerCreate, LearnerOut, LearnerUpdate
from .service import (
    count_learners, create_learner, has_self_learner, list_learners, require_learner, set_comm_mode, set_display_name, to_out,
)

router = APIRouter(tags=["learners"], dependencies=[Depends(user_rate_limit)])
GUARDIAN_CONSENT_VERSION = "2026-12"


@router.get("/learners", response_model=list[LearnerOut])
async def learners_list(ctx: Ctx = Depends(get_ctx)) -> list[LearnerOut]:
    return [await to_out(ctx.keys, row) for row in await list_learners(ctx.db, ctx.user.id)]


@router.post("/learners", response_model=LearnerOut, status_code=201)
async def learners_create(body: LearnerCreate, ctx: Ctx = Depends(get_ctx)) -> LearnerOut:
    if body.comm_mode is not None:
        # How someone communicates (speech/sign) hints at a hearing disability: only with the health-data consent, which
        # is given per learner, so never at creation. The app sends it later through PATCH (or keeps it on the device).
        raise AppError(403, "CONSENT_REQUIRED", extra={"consent": "health_data", "fields": ["commMode"]})
    if body.kind != "self" and not body.guardian_consent:
        # Children (incl. everyone under 14) only exist under a guardian account, with the guardian's consent.
        raise AppError(403, "CONSENT_REQUIRED", extra={"consent": "guardian_child"})
    # Count and insert as one step per account (security review L3: two requests at once both passed the count).
    # The partial unique index on (owner, kind='self') is the database backstop for the 'self' profile.
    async with ctx.state.user_locks.get(ctx.user.id):
        if body.kind == "self" and await has_self_learner(ctx.db, ctx.user.id):
            raise AppError(409, "LEARNER_LIMIT")
        await check_limit(ctx, "profiles.max_learners", await count_learners(ctx.db, ctx.user.id))
        row = await create_learner(ctx.db, ctx.keys, ctx.user.id, body.kind, body.display_name, body.comm_mode, body.settings)
        try:
            await ctx.db.flush()
            if body.kind == "child":
                await record_consent(ctx.db, ctx.user.id, "guardian_child", GUARDIAN_CONSENT_VERSION, True, row.id)
            await ctx.db.commit()
        except IntegrityError as exc:
            await ctx.db.rollback()
            raise AppError(409, "LEARNER_LIMIT") from exc
    if body.kind == "child":
        await ctx.audit("consent.change", learner_id=row.id, detail={"kind": "guardian_child", "granted": True})
    return await to_out(ctx.keys, row)


@router.get("/learners/{learner_id}", response_model=LearnerOut)
async def learners_get(learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)) -> LearnerOut:
    return await to_out(ctx.keys, learner)


@router.patch("/learners/{learner_id}", response_model=LearnerOut)
async def learners_update(
    body: LearnerUpdate, learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)
) -> LearnerOut:
    if body.display_name is not None:
        await set_display_name(ctx.keys, learner, body.display_name)
    if "comm_mode" in body.model_fields_set:
        if body.comm_mode is not None and not await has_consent(ctx.db, ctx.user.id, "health_data", learner.id):
            raise AppError(403, "CONSENT_REQUIRED", extra={"consent": "health_data", "fields": ["commMode"]})
        await set_comm_mode(ctx.keys, learner, body.comm_mode)
    if body.settings is not None:
        learner.settings = dict(body.settings)
    await ctx.db.commit()
    return await to_out(ctx.keys, learner)


@router.delete("/learners/{learner_id}", status_code=204)
async def learners_delete(learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)) -> Response:
    """Immediate: rows deleted and the learner's DEK destroyed (any copy of the ciphertext becomes unreadable)."""
    learner_id = learner.id
    await purge_learner(ctx.db, ctx.keys, learner_id)
    await ctx.db.commit()
    await ctx.audit("learner.delete", target=f"learner:{learner_id}", learner_id=learner_id)
    return Response(status_code=204)
