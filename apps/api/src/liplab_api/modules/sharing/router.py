"""Therapist / guardian sharing (decision 0010).

Learner side (the learner's own account; a guardian for a child profile) — never behind a paywall, it is control over
one's own data: make a code, approve a request with scopes, change scopes, cut a link.
Viewer side (any other account): redeem a code, list one's links, read the scoped view, leave a link.
"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Response

from ...deps import Ctx, get_ctx, user_limit, user_rate_limit
from ...errors import AppError
from ...ids import utcnow
from ...security.ratelimit import ip_limit
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from .models import CareLink
from .schemas import ApproveIn, LearnerLinkOut, LinkCodeOut, RedeemIn, ScopesIn, SharedView, SharingOut, ViewerLinkOut
from .service import (
    create_code, learner_link, learner_link_out, overview, redeem, require_guardian_consent, revoke_codes, set_shown_label,
    shared_view, viewer_link_out, viewer_links,
)

router = APIRouter(tags=["sharing"], dependencies=[Depends(user_rate_limit)])


# ---- learner side ----------------------------------------------------------------------------------------------------
@router.get("/learners/{learner_id}/sharing", response_model=SharingOut)
async def sharing_overview(learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)) -> SharingOut:
    """The live code (its id and expiry, never the code) and every link: pending requests and approved ones."""
    return await overview(ctx, learner)


@router.post("/learners/{learner_id}/link-codes", response_model=LinkCodeOut, status_code=201)
async def sharing_code_create(learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)) -> LinkCodeOut:
    """A new 8-character code, valid 24 hours, single use. Replaces the previous code. Returned only here."""
    out = await create_code(ctx, learner)
    await ctx.audit("share.code_create", target=f"learner:{learner.id}", learner_id=learner.id)
    return out


@router.delete("/learners/{learner_id}/link-codes", status_code=204)
async def sharing_code_revoke(learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)) -> Response:
    n = await revoke_codes(ctx, learner.id)
    await ctx.db.commit()
    await ctx.audit("share.code_revoke", target=f"learner:{learner.id}", learner_id=learner.id, detail={"codes": n})
    return Response(status_code=204)


@router.post("/learners/{learner_id}/links/{link_id}/approve", response_model=LearnerLinkOut)
async def sharing_link_approve(
    link_id: uuid.UUID, body: ApproveIn, learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)
) -> LearnerLinkOut:
    """Nothing is visible to the viewer before this. For a child profile the guardian's consent is required."""
    link = await learner_link(ctx, learner, link_id)
    if link.status != "pending":
        raise AppError(409, "CONFLICT")
    consent = require_guardian_consent(learner, body.guardian_consent)
    link.status = "active"
    link.scopes = list(body.scopes)
    link.approved_at = utcnow()
    link.guardian_consent = consent
    await set_shown_label(ctx, link, body.shown_name)
    await ctx.db.commit()
    await ctx.audit("share.approve", target=f"link:{link.id}", learner_id=learner.id,
                    detail={"role": link.role, "scopes": link.scopes, "guardian_consent": consent})
    return await learner_link_out(ctx, link)


@router.patch("/learners/{learner_id}/links/{link_id}", response_model=LearnerLinkOut)
async def sharing_link_update(
    link_id: uuid.UUID, body: ScopesIn, learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)
) -> LearnerLinkOut:
    """Change what an approved viewer sees; takes effect on their next request. Widening a child's scopes needs the
    guardian's consent again."""
    link = await learner_link(ctx, learner, link_id)
    if link.status != "active":
        raise AppError(409, "CONFLICT")
    before = list(link.scopes or [])
    if set(body.scopes) - set(before):
        link.guardian_consent = require_guardian_consent(learner, body.guardian_consent) or link.guardian_consent
    link.scopes = list(body.scopes)
    await set_shown_label(ctx, link, body.shown_name)
    await ctx.db.commit()
    await ctx.audit("share.scopes", target=f"link:{link.id}", learner_id=learner.id,
                    detail={"from": before, "to": link.scopes})
    return await learner_link_out(ctx, link)


@router.delete("/learners/{learner_id}/links/{link_id}", status_code=204)
async def sharing_link_cut(
    link_id: uuid.UUID, learner: LearnerProfile = Depends(require_learner()), ctx: Ctx = Depends(get_ctx)
) -> Response:
    """Cut an approved link or decline a request. The row is deleted: the viewer's next request is refused."""
    link = await learner_link(ctx, learner, link_id)
    status, role = link.status, link.role
    await ctx.db.delete(link)
    await ctx.db.commit()
    await ctx.audit("share.cut", target=f"link:{link_id}", learner_id=learner.id, detail={"status": status, "role": role})
    return Response(status_code=204)


# ---- viewer side -----------------------------------------------------------------------------------------------------
@router.post(
    "/shared/redeem",
    response_model=ViewerLinkOut,
    status_code=201,
    dependencies=[Depends(ip_limit("share.redeem.ip")), Depends(user_limit("share.redeem"))],
)
async def sharing_redeem(body: RedeemIn, ctx: Ctx = Depends(get_ctx)) -> ViewerLinkOut:
    """Turn a learner's code into a *pending* request. Every attempt counts against per-user and per-IP limits.
    Unknown, expired and used codes all answer LINK_CODE_INVALID."""
    return await viewer_link_out(ctx, await redeem(ctx, body.code, body.name))


@router.get("/shared", response_model=list[ViewerLinkOut])
async def sharing_viewer_links(ctx: Ctx = Depends(get_ctx)) -> list[ViewerLinkOut]:
    return [await viewer_link_out(ctx, link) for link in await viewer_links(ctx)]


@router.get("/shared/{learner_id}", response_model=SharedView)
async def sharing_view(learner_id: uuid.UUID, ctx: Ctx = Depends(get_ctx)) -> SharedView:
    """Read-only, derived on the server, only the granted scopes. 404 unless there is an approved link."""
    view = await shared_view(ctx, learner_id)
    await ctx.audit("share.view", target=f"learner:{learner_id}", learner_id=learner_id,
                    detail={"scopes": view.scopes, "locked": view.locked})
    return view


@router.delete("/shared/links/{link_id}", status_code=204)
async def sharing_leave(link_id: uuid.UUID, ctx: Ctx = Depends(get_ctx)) -> Response:
    """The viewer withdraws a request or stops viewing (frees a therapist seat)."""
    link = await ctx.db.get(CareLink, link_id)
    if link is None or link.viewer_user_id != ctx.user.id:
        raise AppError(404, "NOT_FOUND")
    learner_id = link.learner_id
    await ctx.db.delete(link)
    await ctx.db.commit()
    await ctx.audit("share.leave", target=f"link:{link_id}", learner_id=learner_id)
    return Response(status_code=204)
