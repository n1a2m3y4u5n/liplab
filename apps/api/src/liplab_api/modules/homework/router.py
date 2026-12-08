"""Homework (decision 0010 addendum).

Viewer side, under ``/shared/{learner_id}/homework``: a teacher or guardian with an *approved* link assigns, edits and
removes their own items. Assigning is free (06-monetization §2.4: a free teacher account assigns and checks homework).
Learner side, under ``/learners/{learner_id}/homework``: the learner (a guardian for a child profile) lists everything
assigned to them and can decline or hide an item. Doing homework is always free (06 §1.1, ``homework.do``).
"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Response

from ...deps import Ctx, get_ctx, user_rate_limit
from ...ids import utcnow
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from ..sharing.service import active_link
from .schemas import HomeworkIn, HomeworkPatch, LearnerHomeworkOut, LearnerHomeworkPatch, ViewerHomeworkOut
from .service import (
    create, learner_item, learner_items, learner_out, link_items, update, viewer_item, viewer_out,
)

router = APIRouter(tags=["homework"], dependencies=[Depends(user_rate_limit)])


# ---- viewer side -----------------------------------------------------------------------------------------------------
@router.get("/shared/{learner_id}/homework", response_model=list[ViewerHomeworkOut])
async def homework_viewer_list(learner_id: uuid.UUID, ctx: Ctx = Depends(get_ctx)) -> list[ViewerHomeworkOut]:
    """The caller's own assignments for this learner. Progress only with the 'summary' or 'sessions' scope."""
    link, _ = await active_link(ctx, learner_id)
    return await viewer_out(ctx, link, await link_items(ctx, link))


@router.post("/shared/{learner_id}/homework", response_model=ViewerHomeworkOut, status_code=201)
async def homework_create(learner_id: uuid.UUID, body: HomeworkIn, ctx: Ctx = Depends(get_ctx)) -> ViewerHomeworkOut:
    link, _ = await active_link(ctx, learner_id)
    hw = await create(ctx, link, body)
    await ctx.audit("homework.create", target=f"homework:{hw.id}", learner_id=link.learner_id,
                    detail={"link": str(link.id), "target": hw.target, "per_week": hw.per_week})
    return (await viewer_out(ctx, link, [hw]))[0]


@router.patch("/shared/{learner_id}/homework/{homework_id}", response_model=ViewerHomeworkOut)
async def homework_update(
    learner_id: uuid.UUID, homework_id: uuid.UUID, body: HomeworkPatch, ctx: Ctx = Depends(get_ctx)
) -> ViewerHomeworkOut:
    link, _ = await active_link(ctx, learner_id)
    hw = await viewer_item(ctx, link, homework_id)
    fields = await update(ctx, hw, body)
    await ctx.audit("homework.update", target=f"homework:{hw.id}", learner_id=link.learner_id, detail={"fields": fields})
    return (await viewer_out(ctx, link, [hw]))[0]


@router.delete("/shared/{learner_id}/homework/{homework_id}", status_code=204)
async def homework_delete(learner_id: uuid.UUID, homework_id: uuid.UUID, ctx: Ctx = Depends(get_ctx)) -> Response:
    link, _ = await active_link(ctx, learner_id)
    hw = await viewer_item(ctx, link, homework_id)
    await ctx.db.delete(hw)
    await ctx.db.commit()
    await ctx.audit("homework.delete", target=f"homework:{homework_id}", learner_id=link.learner_id)
    return Response(status_code=204)


# ---- learner side ----------------------------------------------------------------------------------------------------
@router.get("/learners/{learner_id}/homework", response_model=list[LearnerHomeworkOut])
async def homework_learner_list(
    learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)
) -> list[LearnerHomeworkOut]:
    """Everything assigned to this learner, with who gave it and how far along it is this week."""
    return await learner_out(ctx, learner, await learner_items(ctx, learner))


@router.patch("/learners/{learner_id}/homework/{homework_id}", response_model=LearnerHomeworkOut)
async def homework_learner_update(
    homework_id: uuid.UUID, body: LearnerHomeworkPatch, learner: LearnerProfile = Depends(require_learner()),
    ctx: Ctx = Depends(get_ctx),
) -> LearnerHomeworkOut:
    """Decline (the viewer sees 'declined') or hide (only the learner's own screens change); both can be taken back."""
    hw, link = await learner_item(ctx, learner, homework_id)
    if body.declined is not None:
        hw.declined_at = (hw.declined_at or utcnow()) if body.declined else None
    if body.hidden is not None:
        hw.hidden = body.hidden
    await ctx.db.commit()
    await ctx.db.refresh(hw)
    await ctx.audit("homework.learner_update", target=f"homework:{hw.id}", learner_id=learner.id,
                    detail={"declined": hw.declined_at is not None, "hidden": hw.hidden})
    return (await learner_out(ctx, learner, [(hw, link)]))[0]
