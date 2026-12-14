"""Review list sync (복습 데이터): which wrong items a learner has, how often, and what they did with them.

Never behind a paywall: it is the learner's own data. Only item ids, counts and times, sealed per learner."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from ...deps import Ctx, get_ctx, user_limit, user_rate_limit
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from .schemas import ReviewStateIn, ReviewStateOut
from .service import read, save

router = APIRouter(tags=["review"], dependencies=[Depends(user_rate_limit)])


@router.get("/learners/{learner_id}/review-state", response_model=ReviewStateOut)
async def review_state_get(learner: LearnerProfile = Depends(require_learner("practice")), ctx: Ctx = Depends(get_ctx)) -> ReviewStateOut:
    rev, items = await read(ctx, learner.id)
    return ReviewStateOut(rev=rev, items=items)


@router.put("/learners/{learner_id}/review-state", response_model=ReviewStateOut, dependencies=[Depends(user_limit("practice.sync"))])
async def review_state_put(
    body: ReviewStateIn, learner: LearnerProfile = Depends(require_learner("practice")), ctx: Ctx = Depends(get_ctx)
) -> ReviewStateOut:
    """Send this device's list; the server merges it with what other devices sent (counts take the larger value, the
    newest status change wins) and answers with the merged list, which the device then keeps."""
    rev, items = await save(ctx, learner.id, body.items)
    await ctx.audit("review.sync", target=f"learner:{learner.id}", learner_id=learner.id, detail={"items": len(items)})
    return ReviewStateOut(rev=rev, items=items)
