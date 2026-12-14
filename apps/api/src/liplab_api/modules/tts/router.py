from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, Field

from ...deps import Ctx, get_ctx, user_rate_limit
from ...errors import AppError
from .service import MAX_CHARS, TtsCache, cache_name, clean, release_slot, synthesize, wait_slot

router = APIRouter(prefix="/tts", tags=["tts"], dependencies=[Depends(user_rate_limit)])


class TtsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=400)
    voice: str = "F"


def _cache(ctx: Ctx) -> TtsCache:
    c = getattr(ctx.state, "tts_cache", None)
    if c is None:
        c = TtsCache(Path(ctx.settings.tts_cache_dir), ctx.settings.tts_cache_max_mb * 1024 * 1024)
        ctx.state.tts_cache = c
    return c


@router.post("", response_class=Response, responses={200: {"content": {"audio/mpeg": {}}}})
async def speak(body: TtsIn, ctx: Ctx = Depends(get_ctx)) -> Response:
    """사전 음원에 없는 문장을 실시간으로 음성(mp3)으로 만든다. 로그인 필수. 문장 200자 이하. 같은 문장은 캐시에서 바로(한도에 안 센다)."""
    text = clean(body.text)
    voice = body.voice if body.voice in ("F", "M") else "F"
    if not text or len(text) > MAX_CHARS:
        raise AppError(422, "VALIDATION_FAILED")
    cache = _cache(ctx)
    name = cache_name(text, voice)
    hit = cache.get(name)
    headers = {"Cache-Control": "private, max-age=86400"}
    if hit is not None:
        return Response(hit, media_type="audio/mpeg", headers={**headers, "X-TTS-Cache": "hit"})
    if not ctx.settings.tts_url:
        raise AppError(503, "TTS_UNAVAILABLE")
    limiter = ctx.state.limiter
    limiter.check("tts.minute", str(ctx.user.id))
    limiter.check("tts.day", str(ctx.user.id))
    await wait_slot(ctx.settings.tts_wait_s)
    try:
        data = cache.get(name)  # 기다리는 사이 같은 문장이 만들어졌을 수 있다
        if data is None:
            data = await synthesize(ctx.settings.tts_url, text, voice, ctx.settings.tts_timeout_s)
            cache.put(name, data)
    finally:
        release_slot()
    await ctx.audit("tts.speak", detail={"chars": len(text)})  # 문장 원문은 남기지 않는다
    return Response(data, media_type="audio/mpeg", headers={**headers, "X-TTS-Cache": "miss"})
