from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends

from ...deps import Ctx, get_ctx, user_limit, user_rate_limit
from .schemas import FeedbackCreatedOut, FeedbackIdOut, FeedbackIn, FeedbackPatchIn
from .service import create_feedback, set_body

router = APIRouter(prefix="/feedback", tags=["feedback"], dependencies=[Depends(user_rate_limit)])


@router.post("", response_model=FeedbackCreatedOut, status_code=201, dependencies=[Depends(user_limit("feedback.create"))])
async def feedback_create(body: FeedbackIn, ctx: Ctx = Depends(get_ctx)) -> FeedbackCreatedOut:
    """An opinion that needs no answer: the mood tap after practice, a free note, or a problem report."""
    row = await create_feedback(ctx, body)
    return FeedbackCreatedOut(id=row.id, created_at=row.created_at)


@router.patch("/{feedback_id}", response_model=FeedbackIdOut, dependencies=[Depends(user_limit("feedback.edit"))])
async def feedback_add_words(feedback_id: uuid.UUID, body: FeedbackPatchIn, ctx: Ctx = Depends(get_ctx)) -> FeedbackIdOut:
    """Add (or replace) the words on feedback the caller already sent. Someone else's or a missing id is 404."""
    row = await set_body(ctx, feedback_id, body.body)
    return FeedbackIdOut(id=row.id)
