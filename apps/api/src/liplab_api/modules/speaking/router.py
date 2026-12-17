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
from ...security.edge import read_capped
from ...security.ratelimit import ip_limit
from ..entitlements.service import release_use, reserve_use
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from .schemas import SpeakingCheckOut, SpeakingHeardOut
from ...health import wait_for_scorer
from .recognizer_client import recognizer_for
from .scorer_client import UNAVAILABLE, UNAVAILABLE_HEARD, scorer_for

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
MAX_EXPECTED = 5


def clean_expected(items: list[str]) -> list[str]:
    """Candidate sentences as sent on: whitespace squeezed, blanks/duplicates dropped, ≤ 5, each ≤ 80 characters."""
    out: list[str] = []
    for t in items:
        t = " ".join((t or "").split())[:MAX_TEXT_CHARS]
        if any("가" <= c <= "힣" for c in t) and t not in out:
            out.append(t)
        if len(out) == MAX_EXPECTED:
            break
    return out


@router.post(
    "/learners/{learner_id}/speaking/check",
    dependencies=[
        Depends(ip_limit("speaking.score.ip")), Depends(user_limit("speaking.score")), Depends(user_limit("speaking.score.day"))
    ],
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
    data = await read_capped(request, MAX_BYTES)  # declared or chunked
    sentence = (text or "").strip()
    # The reference score is the metered part (06-monetization: speaking.precise_scores_per_day); the graph is free.
    # A use is reserved before scoring (atomic, security review L3) and given back unless a score came out: abstains
    # (noise, wrong sentence) and errors are free. In beta this only records what the free plan would have blocked.
    reserved = False
    if sentence:
        await reserve_use(ctx, QUOTA)
        reserved = True
    scored = None
    try:
        async with ctx.state.scoring_gate.slot(ctx.settings.scoring_wait_s):
            stats = await asyncio.to_thread(ctx.state.speaking_analyzer, data)
            if sentence:
                # A scorer that is still reading its models gets a few seconds (it is usually ready by then); after that
                # the learner gets "no reference score right now" at once instead of a hung screen.
                if await wait_for_scorer(request, ctx.settings.scorer_ready_wait_s) == "loading":
                    scored = UNAVAILABLE
                else:
                    scored = await scorer_for(ctx.state).score(data, sentence)
    finally:
        del data  # processed in memory and discarded; nothing is stored
        if reserved and (scored is None or scored.status != "scored"):
            await release_use(ctx, QUOTA)
    return SpeakingCheckOut(**stats, scorer=scored, reference_only=True)


@router.post(
    "/learners/{learner_id}/speaking/heard",
    dependencies=[Depends(user_limit("speaking.score")), Depends(user_limit("speaking.score.day"))],
    response_model=SpeakingHeardOut,
    openapi_extra={"requestBody": {"content": {"audio/wav": {"schema": {"type": "string", "format": "binary"}}}, "required": True}},
)
async def speaking_heard(
    request: Request,
    expected: list[str] = Query(
        default=[], max_length=5,
        description="Sentences the learner was expected to say (the answer, or the likely answers; up to 5, each ≤ 80 characters).",
    ),
    learner: LearnerProfile = Depends(require_learner("speaking")),
    ctx: Ctx = Depends(get_ctx),
) -> SpeakingHeardOut:
    """'이렇게 들렸어요' (conversation answers, free repetition): what was said, and with ``?expected=…`` (repeatable, ≤ 5) whether
    it matches one of those sentences (``recognition.expected``: match / differ / unsure).

    With the GPU recognizer configured (LIPLAB_RECOGNIZER_URL) the text is normal spelled Korean (``engine: "whisper"``) and the
    verdict comes from reading the recording twice, freely and with the sentences as context. Without it the scorer's own CTC
    reading is returned (``engine: "ctc"``, written as pronounced, **not reliable: do not show it**, no verdict). If a configured
    recognizer is down the answer is ``abstain: "unavailable"``, never the CTC text. Same recording rules, gate, rate limits and daily
    cap as ``/speaking/check``; not metered as a precise score. The text is derived from speech: returned here only, never
    logged or stored; the expected sentences come in the query string, which the access-log filter drops."""
    media = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if media not in ("audio/wav", "audio/x-wav", "audio/wave"):
        raise AppError(415, "UNSUPPORTED_MEDIA")
    data = await read_capped(request, MAX_BYTES)
    try:
        async with ctx.state.scoring_gate.slot(ctx.settings.scoring_wait_s):
            stats = await asyncio.to_thread(ctx.state.speaking_analyzer, data)
            recognizer = recognizer_for(ctx.state)
            if getattr(recognizer, "configured", False):
                result = await recognizer.recognize(data, clean_expected(expected))
            elif await wait_for_scorer(request, ctx.settings.scorer_ready_wait_s) == "loading":
                result = UNAVAILABLE_HEARD
            else:
                result = await scorer_for(ctx.state).recognize(data)
    finally:
        del data
    return SpeakingHeardOut(**stats, recognition=result)
