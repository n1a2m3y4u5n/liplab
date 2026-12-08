"""Recording check (05 §6.6) and the speaking 참고 점수, behind the global scoring gate (§6.3).

Validates a 16 kHz mono 16-bit WAV (≤ 1 MB, ≤ 15 s, RIFF signature), measures it in memory and discards it.
With ``?text=<target sentence>`` the same bytes go to the local D-GOP scorer (apps/scorer, decision 0008) inside the
gate slot; the result is a band or an abstention, never an error. Without ``text``, ``scorer`` is null.
The sentence travels in the query string because the access-log filter drops request targets (security/logging.py).
"""
from __future__ import annotations

import asyncio
import io
import math
import wave
from array import array
from typing import Any

from fastapi import APIRouter, Depends, Query, Request

from ...deps import Ctx, get_ctx, user_limit, user_rate_limit
from ...errors import AppError
from ..entitlements.service import check_limit, count_use, used_today
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from .schemas import SpeakingCheckOut
from .scorer_client import scorer_for

router = APIRouter(tags=["speaking"], dependencies=[Depends(user_rate_limit)])
MAX_BYTES = 1024 * 1024
MAX_SECONDS = 15.0
MAX_TEXT_CHARS = 80
MIN_FRAMES = 1600  # 0.1 s
SAMPLE_RATE = 16000
FRAME = 160  # 10 ms
ACTIVE_FLOOR_DBFS = -50.0


def _dbfs(x: float) -> float:
    return round(20 * math.log10(x), 2) if x > 0 else -120.0


def analyze(data: bytes) -> dict[str, Any]:
    if len(data) < 44 or data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise AppError(422, "INVALID_AUDIO", extra={"reason": "not a RIFF/WAVE file"})
    try:
        with wave.open(io.BytesIO(data), "rb") as w:
            if w.getnchannels() != 1 or w.getframerate() != SAMPLE_RATE or w.getsampwidth() != 2 or w.getcomptype() != "NONE":
                raise AppError(422, "INVALID_AUDIO", extra={"reason": "need 16 kHz mono 16-bit PCM"})
            n = w.getnframes()
            if n / SAMPLE_RATE > MAX_SECONDS:
                raise AppError(422, "INVALID_AUDIO", extra={"reason": "longer than 15 s"})
            if n < MIN_FRAMES:
                raise AppError(422, "INVALID_AUDIO", extra={"reason": "shorter than 0.1 s"})
            raw = w.readframes(n)
            if len(raw) != n * 2:
                raise AppError(422, "INVALID_AUDIO", extra={"reason": "truncated"})
    except (wave.Error, EOFError) as exc:
        raise AppError(422, "INVALID_AUDIO", extra={"reason": "unreadable WAV"}) from exc
    samples = array("h")
    samples.frombytes(raw[: len(raw) - len(raw) % 2])
    if not samples:
        raise AppError(422, "INVALID_AUDIO", extra={"reason": "empty"})
    full = 32768.0
    peak = max(abs(s) for s in samples) / full
    active_sq, active_n = 0.0, 0
    for i in range(0, len(samples), FRAME):
        frame = samples[i : i + FRAME]
        sq = sum(s * s for s in frame) / len(frame) / (full * full)
        if _dbfs(math.sqrt(sq)) > ACTIVE_FLOOR_DBFS:
            active_sq += sq * len(frame)
            active_n += len(frame)
    return {
        "durationMs": int(len(samples) * 1000 / SAMPLE_RATE),
        "peakDbfs": _dbfs(peak),
        "activeLevelDbfs": _dbfs(math.sqrt(active_sq / active_n)) if active_n else None,
        "activeRatio": round(active_n / len(samples), 3),
        "clipped": peak >= 0.999,
    }


QUOTA = "speaking.precise_scores_per_day"


@router.post(
    "/learners/{learner_id}/speaking/check",
    dependencies=[Depends(user_limit("speaking.score")), Depends(user_limit("speaking.score.day"))],
    response_model=SpeakingCheckOut,
    openapi_extra={"requestBody": {"content": {"audio/wav": {"schema": {"type": "string", "format": "binary"}}}, "required": True}},
)
async def speaking_check(
    request: Request,
    text: str | None = Query(
        default=None, max_length=MAX_TEXT_CHARS, description="Target sentence the learner read (Hangul). Omit for the check only."
    ),
    learner: LearnerProfile = Depends(require_learner("speaking")),
    ctx: Ctx = Depends(get_ctx),
) -> SpeakingCheckOut:
    media = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if media not in ("audio/wav", "audio/x-wav", "audio/wave"):
        raise AppError(415, "UNSUPPORTED_MEDIA")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_BYTES:
        raise AppError(413, "PAYLOAD_TOO_LARGE")
    data = await request.body()
    if len(data) > MAX_BYTES:
        raise AppError(413, "PAYLOAD_TOO_LARGE")
    sentence = (text or "").strip()
    if sentence:
        # the reference score is the metered part (06-monetization: speaking.precise_scores_per_day); the graph is free.
        # In beta this only records what the free plan would have blocked.
        await check_limit(ctx, QUOTA, await used_today(ctx.db, ctx.user.id, QUOTA))
    async with ctx.state.scoring_gate.slot():
        stats = await asyncio.to_thread(ctx.state.speaking_analyzer, data)
        scored = await scorer_for(ctx.state).score(data, sentence) if sentence else None
    del data  # processed in memory and discarded; nothing is stored
    if scored is not None and scored.status == "scored":
        await count_use(ctx.db, ctx.user.id, QUOTA)  # only a score counts: abstains (noise, wrong sentence) are free
        await ctx.db.commit()
    return SpeakingCheckOut(**stats, scorer=scored, reference_only=True)
