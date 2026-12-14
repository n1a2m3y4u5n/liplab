"""Question-record backup and restore (docs/app/attempt-record.md). The learner's own data: never behind a paywall."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query

from ...config import MAX_BODY_BYTES
from ...deps import Ctx, get_ctx, user_limit, user_rate_limit
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from .schemas import AttemptsIn, AttemptsOut, AttemptsPage
from .service import page, upload

router = APIRouter(tags=["attempts"], dependencies=[Depends(user_rate_limit)])


@router.post(
    "/learners/{learner_id}/attempts",
    response_model=AttemptsOut,
    dependencies=[Depends(user_limit("practice.sync"))],
    max_body_size=MAX_BODY_BYTES,
)
async def attempts_upload(
    body: AttemptsIn, learner: LearnerProfile = Depends(require_learner("practice")), ctx: Ctx = Depends(get_ctx)
) -> AttemptsOut:
    """Back up finished questions (up to 100 per call). Idempotent per record id: a resend is ``duplicate``; the same id
    with different content is ``conflict`` and the stored copy is kept."""
    out = await upload(ctx, learner, body)
    await ctx.audit(
        "attempts.sync",
        target=f"learner:{learner.id}",
        learner_id=learner.id,
        detail={"records": len(body.attempts), "created": out.created, "duplicate": out.duplicate, "conflict": out.conflict},
    )
    return out


@router.get("/learners/{learner_id}/attempts", response_model=AttemptsPage)
async def attempts_list(
    learner: LearnerProfile = Depends(require_learner("practice")),
    ctx: Ctx = Depends(get_ctx),
    after: uuid.UUID | None = None,
    since: int | None = Query(default=None, ge=0, le=10**14),
    until: int | None = Query(default=None, ge=0, le=10**14),
    limit: int = Query(default=100, ge=1, le=200),
) -> AttemptsPage:
    """Restore: records in the order the server received them. ``since``/``until`` (epoch ms) pick a date range; pass
    ``nextCursor`` back as ``after`` for the next page."""
    return await page(ctx, learner.id, after=after, since=since, until=until, limit=limit)
