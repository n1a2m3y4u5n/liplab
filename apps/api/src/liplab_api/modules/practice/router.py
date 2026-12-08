"""On-device practice log backup and restore (decision 0006). Never behind a paywall: it is the learner's own data."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query

from ...config import MAX_BODY_BYTES
from ...deps import Ctx, get_ctx, user_limit, user_rate_limit
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from .schemas import PracticeLogIn, PracticeLogOut, PracticeLogPage
from .service import check_batch, now_ms, page, upload

router = APIRouter(tags=["practice"], dependencies=[Depends(user_rate_limit)])


@router.post(
    "/learners/{learner_id}/practice-log",
    response_model=PracticeLogOut,
    dependencies=[Depends(user_limit("practice.sync"))],
    max_body_size=MAX_BODY_BYTES,  # also counts chunked bodies; the largest valid batch is ~1.5 MB, a real one < 0.5 MB
)
async def log_upload(
    body: PracticeLogIn, learner: LearnerProfile = Depends(require_learner("practice")), ctx: Ctx = Depends(get_ctx)
) -> PracticeLogOut:
    """Back up finished on-device sessions (≤ 20 per call). Idempotent per session id: a resend of the same session is
    ``duplicate``; the same id with different content is ``conflict`` and the stored copy is kept. The server keeps raw
    trials only and derives mastery itself."""
    check_batch(body, now_ms())
    ctx.state.limiter.check("practice.sync.sessions", str(ctx.user.id), cost=len(body.sessions))
    out = await upload(ctx, learner, body)
    await ctx.audit(
        "practice.sync",
        target=f"learner:{learner.id}",
        learner_id=learner.id,
        detail={"sessions": len(body.sessions), "trials": sum(len(s.trials) for s in body.sessions),
                "created": out.created, "duplicate": out.duplicate, "conflict": out.conflict},
    )
    return out


@router.get("/learners/{learner_id}/practice-log", response_model=PracticeLogPage)
async def log_list(
    learner: LearnerProfile = Depends(require_learner("practice")),
    ctx: Ctx = Depends(get_ctx),
    after: uuid.UUID | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> PracticeLogPage:
    """Restore: sessions in the order the server received them (newest last). Pass ``nextCursor`` back as ``after``;
    keep the last one to fetch only newer sessions next time."""
    return await page(ctx, learner.id, after, limit)
