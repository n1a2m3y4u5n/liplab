from __future__ import annotations

from fastapi import APIRouter, Depends

from ...deps import Ctx, get_ctx, user_rate_limit
from ...schemas import ApiModel
from .keys import ALL_KEYS, ALWAYS_FREE, BOOL_KEYS, is_unlocked
from .service import resolve

router = APIRouter(tags=["entitlements"], dependencies=[Depends(user_rate_limit)])


class EntitlementValue(ApiModel):
    unlocked: bool
    limit: int | None  # None = unlimited (limit keys) or not applicable (feature keys)


class EntitlementsOut(ApiModel):
    beta_all_free: bool
    plans: list[str]
    sources: list[str]
    entitlements: dict[str, EntitlementValue]
    always_free: list[str]
    cache_seconds: int = 60


@router.get("/me/entitlements", response_model=EntitlementsOut)
async def entitlements_get(ctx: Ctx = Depends(get_ctx)) -> EntitlementsOut:
    r = await resolve(ctx.db, ctx.user.id)
    out = {
        key: EntitlementValue(
            unlocked=is_unlocked(key, r.values[key]),
            limit=None if key in BOOL_KEYS else r.values[key],  # type: ignore[arg-type]
        )
        for key in ALL_KEYS
    }
    return EntitlementsOut(
        beta_all_free=r.beta, plans=r.plans, sources=r.sources, entitlements=out, always_free=list(ALWAYS_FREE)
    )
