from __future__ import annotations

from fastapi import APIRouter, Depends

from ...deps import Ctx, get_ctx, user_rate_limit
from ...security.ratelimit import check_ip
from .schemas import SituationIn, SituationOut
from .service import GenCache, cache_key, generate, get_client, normalize

router = APIRouter(prefix="/gen", tags=["gen"], dependencies=[Depends(user_rate_limit)])


def _cache(ctx: Ctx) -> GenCache:
    cache = getattr(ctx.state, "gen_cache", None)
    if cache is None:
        cache = GenCache(ctx.settings.gen_cache_ttl_s)
        ctx.state.gen_cache = cache
    return cache


@router.post("/situation", response_model=SituationOut)
async def gen_situation(body: SituationIn, ctx: Ctx = Depends(get_ctx)) -> SituationOut:
    """내 상황 글로 생활 대화 대본을 만든다. 로그인 필수. 새로 만들 때만 분당 3·하루 30회로 센다(캐시는 공짜)."""
    norm = normalize(body)
    cache = _cache(ctx)
    key = cache_key(norm)
    hit = cache.get(key)
    if hit is not None:
        await ctx.audit("gen.situation", outcome="cached", detail={"turns": len(hit.turns)})
        return hit
    client = get_client(ctx.request.app, ctx.settings)  # 키 없으면 503 GEN_UNAVAILABLE
    limiter = ctx.state.limiter
    # 전시 데모 계정은 여러 기기가 함께 쓰므로 넉넉한 한도(분당 20·하루 exhibit_gen_daily_limit)
    from ..auth.exhibit import is_demo_user

    if ctx.settings.exhibit_demo and is_demo_user(ctx.settings, ctx.user):
        limiter.check("gen.minute.exhibit", str(ctx.user.id))
        limiter.check("gen.day.exhibit", str(ctx.user.id))
    else:
        limiter.check("gen.minute", str(ctx.user.id))
        limiter.check("gen.day", str(ctx.user.id))
        # 계정을 여러 개 만들어 피하지 못하게 IP로도 센다(같은 와이파이의 기관은 확인된 계정 수만큼 늘어남)
        check_ip(ctx.request.app.state, ctx.settings, "gen.ip", ctx.ip)
        check_ip(ctx.request.app.state, ctx.settings, "gen.ip.day", ctx.ip)
    try:
        out, usage, first_error = await generate(client, ctx.settings, norm)
    except Exception as exc:
        await ctx.audit("gen.situation", outcome="failed", detail={"code": getattr(exc, "code", "error")})
        raise
    cache.put(key, out)
    await ctx.audit(
        "gen.situation",
        detail={**usage, "turns": len(out.turns), "fallback": out.fallback, "first_error": first_error},
    )
    return out
