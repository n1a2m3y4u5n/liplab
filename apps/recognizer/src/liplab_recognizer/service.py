"""One recognition request end to end (in memory) + the bounded queue in front of the GPU.

decode WAV → measure → refuse early if there is nothing to read → read it freely → (with expected sentences) read it again
with them as context → judge. Audio and text are local variables only; nothing is written anywhere, nothing is logged.
"""
from __future__ import annotations

import threading
import time
from collections import Counter, deque
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Protocol

import numpy as np

from . import __version__, audio, match

MIN_ACTIVE_S = 0.15
MIN_SPEECH_S = 0.2
MAX_COMPRESSION = 2.4  # repeated-text hallucination ("굿굿굿…") compresses far better than speech


@dataclass(frozen=True)
class Transcript:
    text: str
    no_speech_prob: float | None = None
    avg_logprob: float | None = None
    compression_ratio: float | None = None


class Engine(Protocol):
    name: str

    def transcribe(self, samples: np.ndarray, prompt: str | None = None) -> Transcript: ...


class Busy(Exception):
    """The queue is full; the caller answers 503 and the API shows the abstain copy."""


def unreliable(t: Transcript) -> bool:
    if not match.norm(t.text):
        return True
    if t.compression_ratio is not None and t.compression_ratio > MAX_COMPRESSION:
        return True
    return bool(t.no_speech_prob is not None and t.no_speech_prob > 0.6 and t.avg_logprob is not None and t.avg_logprob < -1.0)


def recognize_wav(engine: Engine, data: bytes, expected: list[str] | None = None, rule: match.Rule = match.DEFAULT) -> dict:
    """Never raises for bad audio or text. Raises only on engine failure."""
    t0 = time.perf_counter()
    out: dict = {"engine": engine.name, "recognizerVersion": __version__}

    def done(result: dict, infer_ms: int | None = None, passes: int = 0) -> dict:
        result.update(out)
        result["timing"] = {"inferMs": infer_ms, "totalMs": int((time.perf_counter() - t0) * 1000), "passes": passes}
        return result

    try:
        y = audio.decode_wav(data)
    except audio.AudioError:
        return done({"status": "abstain", "abstain": "bad_audio", "quality": {}})
    stats = audio.measure(y)
    quality = stats.as_dict()
    if stats.snr_db is None or stats.active_s < MIN_ACTIVE_S:
        return done({"status": "abstain", "abstain": "no_speech", "quality": quality})
    if stats.speech_s < MIN_SPEECH_S:
        return done({"status": "abstain", "abstain": "too_short", "quality": quality})
    cands = match.clean_expected(expected or [])
    t1 = time.perf_counter()
    free = engine.transcribe(y, None)
    passes = 1
    if unreliable(free):
        return done({"status": "abstain", "abstain": "unclear", "quality": quality}, int((time.perf_counter() - t1) * 1000), passes)
    verdict = None
    if cands:
        primed = engine.transcribe(y, match.prompt_for(cands))
        passes = 2
        verdict = match.judge(free.text, primed.text, cands, rule)
    infer_ms = int((time.perf_counter() - t1) * 1000)
    conf = None if free.avg_logprob is None else round(min(1.0, max(0.0, float(np.exp(free.avg_logprob)))), 3)
    text = " ".join(free.text.split())
    heard = {"text": text, "syllables": len(match.norm(text)), "dropped": 0, "confidence": conf, "form": "spelled"}
    return done({"status": "heard", "heard": heard, "expected": verdict, "quality": quality}, infer_ms, passes)


class Pool:
    """``workers`` GPU threads + at most ``queue`` waiting requests; anything beyond is refused at once (Busy).
    Keeps counts and recent latencies for /health — never audio, text or the content of a verdict."""

    def __init__(self, engine: Engine, workers: int = 1, queue: int = 4, rule: match.Rule = match.DEFAULT):
        self.engine = engine
        self.rule = rule
        self.workers = max(1, min(2, workers))
        self.capacity = self.workers + max(0, queue)
        self._exec = ThreadPoolExecutor(max_workers=self.workers, thread_name_prefix="asr")
        self._lock = threading.Lock()
        self._inside = 0
        self.counts: Counter[str] = Counter()
        self._lat_ms: deque[int] = deque(maxlen=500)

    def submit(self, data: bytes, expected: list[str] | None = None, timeout_s: float = 20.0) -> dict:
        with self._lock:
            if self._inside >= self.capacity:
                self.counts["busy"] += 1
                raise Busy()
            self._inside += 1
        t0 = time.perf_counter()
        try:
            fut = self._exec.submit(recognize_wav, self.engine, data, expected, self.rule)
        except Exception:
            self._release(None)
            raise
        fut.add_done_callback(self._release)  # a timed-out job still holds its slot until it really ends
        try:
            result = fut.result(timeout=timeout_s)
        except Exception:
            with self._lock:
                self.counts["error"] += 1
            raise
        ms = int((time.perf_counter() - t0) * 1000)
        with self._lock:
            key = "heard" if result["status"] == "heard" else f"abstain:{result['abstain']}"
            if result.get("expected"):
                key += f":{result['expected']['verdict']}"
            self.counts[key] += 1
            self._lat_ms.append(ms)
        result["timing"]["queuedMs"] = max(0, ms - result["timing"]["totalMs"])
        return result

    def _release(self, _fut: object) -> None:
        with self._lock:
            self._inside -= 1

    def stats(self) -> dict:
        with self._lock:
            lat = sorted(self._lat_ms)
            counts = dict(self.counts)
            inside = self._inside

        def pct(q: float) -> int | None:
            return lat[min(len(lat) - 1, int(q * len(lat)))] if lat else None

        return {"inFlight": inside, "capacity": self.capacity, "workers": self.workers, "counts": counts,
                "latencyMs": {"n": len(lat), "p50": pct(0.5), "p95": pct(0.95)}}

    def close(self) -> None:
        self._exec.shutdown(wait=False, cancel_futures=True)
