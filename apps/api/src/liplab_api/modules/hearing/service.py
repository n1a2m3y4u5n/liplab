from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import delete, func, select

from ...deps import Ctx
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.keyring import OWNER_LEARNER
from ..adaptive.engine.bands import estimate_band
from ..learners.models import LearnerProfile
from ..learners.service import set_comm_mode
from ..privacy.service import has_consent
from .models import HearingProfile, SoundCheck
from .schemas import HEALTH_FIELDS, HearingProfileIn

TABLE = "hearing_profiles"


def default_payload() -> dict[str, Any]:
    """``initialProfile`` from profile.ts, minus derived fields."""
    return HearingProfileIn().payload()


async def latest_row(ctx: Ctx, learner_id: uuid.UUID) -> HearingProfile | None:
    return (
        await ctx.db.execute(
            select(HearingProfile).where(HearingProfile.learner_id == learner_id).order_by(HearingProfile.version.desc()).limit(1)
        )
    ).scalar_one_or_none()


async def read_latest(ctx: Ctx, learner_id: uuid.UUID) -> tuple[HearingProfile | None, dict[str, Any], int | None]:
    row = await latest_row(ctx, learner_id)
    if row is None:
        return None, default_payload(), None
    payload = await ctx.keys.open_json(OWNER_LEARNER, learner_id, TABLE, "payload_enc", row.id, row.payload_enc)
    band = await ctx.keys.open_json(OWNER_LEARNER, learner_id, TABLE, "band_enc", row.id, row.band_enc)
    return row, payload, band


async def current_band(ctx: Ctx, learner_id: uuid.UUID) -> int | None:
    _, _, band = await read_latest(ctx, learner_id)
    return band


def has_health_values(payload: dict[str, Any]) -> bool:
    return any(payload.get(f) not in (None, [], "") for f in HEALTH_FIELDS)


async def write_version(ctx: Ctx, learner_id: uuid.UUID, payload: dict[str, Any]) -> tuple[HearingProfile, int]:
    current = (
        await ctx.db.execute(select(func.max(HearingProfile.version)).where(HearingProfile.learner_id == learner_id))
    ).scalar_one()
    row_id = uuid7()
    band = estimate_band(payload)
    row = HearingProfile(
        id=row_id,
        learner_id=learner_id,
        version=(current or 0) + 1,
        payload_enc=await ctx.keys.seal_json(OWNER_LEARNER, learner_id, TABLE, "payload_enc", row_id, payload),
        band_enc=await ctx.keys.seal_json(OWNER_LEARNER, learner_id, TABLE, "band_enc", row_id, band),
    )
    ctx.db.add(row)
    await ctx.db.flush()
    return row, band


async def put_profile(ctx: Ctx, learner: LearnerProfile, body: HearingProfileIn) -> tuple[HearingProfile, dict[str, Any], int]:
    payload = body.payload()
    if has_health_values(payload) and not await has_consent(ctx.db, ctx.user.id, "health_data", learner.id):
        raise AppError(403, "CONSENT_REQUIRED", extra={"consent": "health_data", "fields": list(HEALTH_FIELDS)})
    row, band = await write_version(ctx, learner.id, payload)
    await set_comm_mode(ctx.keys, learner, payload.get("comm"))  # sealed, like the profile it comes from
    return row, payload, band


async def strip_health_fields(ctx: Ctx, learner_id: uuid.UUID) -> bool:
    """Health consent withdrawn: rewrite the latest profile without health fields and drop older versions."""
    row, payload, _ = await read_latest(ctx, learner_id)
    if row is None:
        return False
    for f in HEALTH_FIELDS:
        payload[f] = [] if f == "goals" else None
    new_row, _ = await write_version(ctx, learner_id, payload)
    await ctx.db.execute(delete(HearingProfile).where(HearingProfile.learner_id == learner_id, HearingProfile.id != new_row.id))
    await ctx.db.flush()
    return True


def check_result(body: Any) -> dict[str, Any]:
    return body.model_dump(by_alias=True, mode="json", exclude_none=True)


async def record_sound_check(ctx: Ctx, learner: LearnerProfile, body: Any) -> tuple[SoundCheck, dict[str, Any], int]:
    """Store the check (encrypted) and fold it into the profile's check summary; the band is recomputed."""
    result = check_result(body)
    row_id = uuid7()
    row = SoundCheck(
        id=row_id,
        learner_id=learner.id,
        kind=body.kind,
        result_enc=await ctx.keys.seal_json(OWNER_LEARNER, learner.id, "sound_checks", "result_enc", row_id, result),
    )
    ctx.db.add(row)
    _, payload, _ = await read_latest(ctx, learner.id)
    check = dict(payload.get("check") or {})
    if body.kind == "ling6":
        check["detected"] = body.detected
    elif body.kind == "ax":
        check["discrimination"] = round(body.correct / body.total, 4)
    elif body.kind == "words":
        check["words"] = round(body.correct / body.total, 4)
    else:
        check["dinSrt"] = body.srt_db
    check["doneAt"] = utcnow().isoformat()
    payload["check"] = check
    _, band = await write_version(ctx, learner.id, payload)  # flushes the sound check row too
    return row, result, band


async def list_sound_checks(ctx: Ctx, learner_id: uuid.UUID) -> list[tuple[SoundCheck, dict[str, Any]]]:
    rows = (
        await ctx.db.execute(select(SoundCheck).where(SoundCheck.learner_id == learner_id).order_by(SoundCheck.created_at.desc()))
    ).scalars().all()
    return [
        (r, await ctx.keys.open_json(OWNER_LEARNER, learner_id, "sound_checks", "result_enc", r.id, r.result_enc))
        for r in rows
    ]
