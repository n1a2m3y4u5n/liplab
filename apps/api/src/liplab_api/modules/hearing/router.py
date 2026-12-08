"""Hearing profile and sound checks. Always free (06-monetization §1.1): no entitlement checks here."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from ...deps import Ctx, get_ctx, user_rate_limit
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from ..privacy.service import has_consent
from .schemas import BAND_NAME, HearingProfileIn, HearingProfileOut, SoundCheckIn, SoundCheckOut, SoundCheckRecorded
from .service import list_sound_checks, put_profile, read_latest, record_sound_check

router = APIRouter(tags=["hearing"], dependencies=[Depends(user_rate_limit)])


async def _out(ctx: Ctx, learner: LearnerProfile, row: Any, payload: dict[str, Any], band: int | None) -> HearingProfileOut:
    from ..adaptive.engine.bands import estimate_band

    band_value = band if band is not None else estimate_band(payload)
    return HearingProfileOut.model_validate({
        **payload,
        "learnerId": learner.id,
        "version": row.version if row is not None else 0,
        "healthConsent": await has_consent(ctx.db, ctx.user.id, "health_data", learner.id),
        "isChild": learner.kind == "child",
        "band": band_value,
        "bandName": BAND_NAME[band_value],
        "updatedAt": row.created_at if row is not None else None,
    })


@router.get("/learners/{learner_id}/hearing-profile", response_model=HearingProfileOut)
async def hearing_get_profile(
    learner: LearnerProfile = Depends(require_learner("hearing:read")), ctx: Ctx = Depends(get_ctx)
) -> HearingProfileOut:
    row, payload, band = await read_latest(ctx, learner.id)
    if learner.kind == "child":
        # Someone other than the learner is reading health data (05 §6.5).
        await ctx.audit("hearing.read", target=f"learner:{learner.id}", learner_id=learner.id)
    return await _out(ctx, learner, row, payload, band)


@router.put("/learners/{learner_id}/hearing-profile", response_model=HearingProfileOut)
async def hearing_put_profile(
    body: HearingProfileIn,
    learner: LearnerProfile = Depends(require_learner("hearing:write")),
    ctx: Ctx = Depends(get_ctx),
) -> HearingProfileOut:
    row, payload, band = await put_profile(ctx, learner, body)
    await ctx.db.commit()
    return await _out(ctx, learner, row, payload, band)


@router.post("/learners/{learner_id}/sound-checks", response_model=SoundCheckRecorded, status_code=201)
async def hearing_record_check(
    body: SoundCheckIn,
    learner: LearnerProfile = Depends(require_learner("hearing:write")),
    ctx: Ctx = Depends(get_ctx),
) -> SoundCheckRecorded:
    row, result, band = await record_sound_check(ctx, learner, body)
    await ctx.db.commit()
    return SoundCheckRecorded(
        sound_check=SoundCheckOut(id=row.id, kind=row.kind, result=result, created_at=row.created_at),
        band=band,
        band_name=BAND_NAME[band],
    )


@router.get("/learners/{learner_id}/sound-checks", response_model=list[SoundCheckOut])
async def hearing_list_checks(
    learner: LearnerProfile = Depends(require_learner("hearing:read")), ctx: Ctx = Depends(get_ctx)
) -> list[SoundCheckOut]:
    return [SoundCheckOut(id=r.id, kind=r.kind, result=res, created_at=r.created_at) for r, res in await list_sound_checks(ctx, learner.id)]
