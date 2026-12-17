"""One scoring request end to end (in memory) + the bounded queue in front of the models.

decode WAV → measure (speech span, SNR) → abstain early if the signal can't carry a score → trim silence →
normalise → aligner + scorer → align, score, abstain on alignment/mismatch → result dict. The audio and its features
are local variables only; nothing is written anywhere, and the response never echoes the target text.
"""
from __future__ import annotations

import threading
import time
from collections import Counter, deque
from concurrent.futures import ThreadPoolExecutor
from typing import Protocol

import numpy as np

from . import __version__, calibration, heard as heard_mod, jamo, recheck as recheck_mod, scoring, signal

MAX_TEXT_CHARS = 80


class Busy(Exception):
    """The queue is full; the caller answers 503 and the API shows the abstain copy."""


class LogProbEngine(Protocol):
    def log_probs(self, normalized: np.ndarray): ...  # -> (aligner_lp, scorer_lp)


def scorer_version(engine: object) -> str:
    info = getattr(engine, "info", None)
    if info is None:
        return f"dgop-ours-2026-09-25/int8 · scorer {__version__} · test-engine"
    return f"dgop-ours-2026-09-25/int8 aligner {info.aligner_sha256[:8]} scorer {info.scorer_sha256[:8]} · scorer {__version__}"


def score_wav(engine: LogProbEngine, data: bytes, text: str, lead_trim: bool = True,
              th: scoring.Thresholds = scoring.DEFAULT, table: calibration.Isotonic = calibration.PLACEHOLDER,
              recheck_params: recheck_mod.Params | None = None, extra: object | None = None) -> dict:
    """Never raises for bad audio or text: returns an abstain result. Raises only on engine failure.
    extra: 세 번째 모델(w2vbert.W2vBert, SCORER3). 기준표 v2 문장이면 '다시 들어 볼 소리'를 v2 로, 실패하면 v1 로."""
    t0 = time.perf_counter()
    out: dict = {"scorerVersion": scorer_version(engine), "calibration": table.version}
    extra_ms: list[int] = []  # 세 번째 모델 시간(timing.recheckModelMs)

    def done(result: dict, infer_ms: int | None = None) -> dict:
        result.update(out)
        result["timing"] = {"inferMs": infer_ms, "totalMs": int((time.perf_counter() - t0) * 1000)}
        if extra_ms:
            result["timing"]["recheckModelMs"] = extra_ms[0]
        return result

    text = (text or "").strip()
    if not text or len(text) > MAX_TEXT_CHARS or jamo.unsupported_chars(text):
        return done({"status": "abstain", "abstain": "unsupported_text", "quality": {}})
    tokens = jamo.text_to_tokens(text)
    if not tokens:
        return done({"status": "abstain", "abstain": "unsupported_text", "quality": {}})
    try:
        y = signal.decode_wav(data)
    except signal.AudioError:
        return done({"status": "abstain", "abstain": "bad_audio", "quality": {}})
    stats = signal.measure(y)
    quality = stats.as_dict()
    reason = scoring.pre_inference_abstain(stats.speech_s, stats.active_s, stats.snr_db, jamo.syllable_count(tokens), th)
    if reason:
        return done({"status": "abstain", "abstain": reason, "quality": quality})
    trimmed, offset = signal.trim(y, lead_s=signal.LEAD_MARGIN_S if lead_trim else None)
    del y
    t1 = time.perf_counter()
    norm = signal.normalize(trimmed)
    del trimmed
    a_lp, s_lp = engine.log_probs(norm)
    infer_ms = int((time.perf_counter() - t1) * 1000)
    result = scoring.score_log_probs(tokens, a_lp, s_lp, offset / signal.SR, set(jamo.silent_linking_h(text)), th, table)
    # '이렇게 들렸어요': the same aligner pass read freely (no target). Costs one argmax; goes out with every result
    # that got as far as the model, abstentions included (mismatch is exactly when the learner wants to know what was heard).
    result["heard"] = heard_mod.decode(a_lp).as_dict()
    near = False
    if result["status"] == "scored" and recheck_params is not None and stats.snr_db is not None and stats.snr_db >= recheck_mod.MIN_SNR_DB:
        # 별도 신호('다시 들어 볼 소리', 결정 0030): 점수·칸은 그대로, 문턱을 넘은 글자 하나만. 실패해도 채점 결과는 그대로 나간다
        new_lp = None
        v2 = recheck_params.refs.v2 if recheck_params.refs is not None else None
        if extra is not None and v2 is not None and recheck_mod.sentence_key(tokens) in v2.sentences:
            t2 = time.perf_counter()
            try:
                new_lp = extra.log_probs(norm)
            except Exception:  # noqa: BLE001 - 새 모델이 실패해도 v1 로 낸다
                new_lp = None
            extra_ms.append(int((time.perf_counter() - t2) * 1000))
        try:
            result["recheck"], near = recheck_mod.scan(a_lp, s_lp, tokens, text, result["therapist"]["phones"], recheck_params, new_lp)
        except Exception:  # noqa: BLE001
            result["recheck"] = []
    del norm
    result["quality"] = {**quality, **result.get("quality", {})}
    if result["status"] == "abstain":
        shown = scoring.noise_reason(result["abstain"], stats.snr_db)
        if shown != result["abstain"]:
            result["quality"]["abstainWas"] = result["abstain"]  # for the therapist/log view; the learner sees the room's reason
            result["abstain"] = shown
    if result["status"] == "scored":
        result["quality"]["noisy"] = stats.snr_db is not None and stats.snr_db < scoring.NOISY_DB
        band, why = scoring.cap_band(result["band"], result["quality"].get("mismatch"), bool(result.get("recheck")), near)
        if why:  # 점수 숫자(therapist)는 그대로, 학습자가 보는 칸만 낮춘다(QAPROD 12-17)
            result["quality"]["bandWas"] = result["band"]
            result["quality"]["bandCap"] = why
            result["band"] = band
        result["score"] = scoring.learner_score(result["therapist"]["display"], result["quality"].get("mismatch"), result["band"], why)
    elif result.get("abstain") == "mismatch":
        result["score"] = scoring.learner_score(None, result["quality"].get("mismatch"), None, None, "mismatch")
    return done(result, infer_ms)


def recognize_wav(engine: LogProbEngine, data: bytes, lead_trim: bool = True,
                  th: scoring.Thresholds = scoring.DEFAULT) -> dict:
    """No target sentence: what did the aligner hear? -> {"status":"heard","heard":{...},"quality":{...}} or an abstain for
    the signal reasons (no_speech/too_short/too_long/low_snr/bad_audio). Runs the aligner only (no scorer pass)."""
    t0 = time.perf_counter()
    out: dict = {"scorerVersion": scorer_version(engine)}

    def done(result: dict, infer_ms: int | None = None) -> dict:
        result.update(out)
        result["timing"] = {"inferMs": infer_ms, "totalMs": int((time.perf_counter() - t0) * 1000)}
        return result

    try:
        y = signal.decode_wav(data)
    except signal.AudioError:
        return done({"status": "abstain", "abstain": "bad_audio", "quality": {}})
    stats = signal.measure(y)
    quality = stats.as_dict()
    reason = scoring.pre_inference_abstain(stats.speech_s, stats.active_s, stats.snr_db, 0, th)
    if reason:
        return done({"status": "abstain", "abstain": reason, "quality": quality})
    trimmed, _offset = signal.trim(y, lead_s=signal.LEAD_MARGIN_S if lead_trim else None)
    del y
    t1 = time.perf_counter()
    only = getattr(engine, "aligner_log_probs", None)
    a_lp = only(signal.normalize(trimmed)) if only else engine.log_probs(signal.normalize(trimmed))[0]
    infer_ms = int((time.perf_counter() - t1) * 1000)
    del trimmed
    h = heard_mod.decode(a_lp)
    quality["noisy"] = stats.snr_db is not None and stats.snr_db < scoring.NOISY_DB
    return done({"status": "heard", "heard": h.as_dict(), "quality": quality}, infer_ms)


class Pool:
    """``workers`` inference threads + at most ``queue`` waiting requests; anything beyond is refused at once (Busy).
    Keeps counts and recent latencies for /health — never audio, text or scores."""

    def __init__(self, engine: LogProbEngine, workers: int = 1, queue: int = 4, lead_trim: bool = True,
                 table: calibration.Isotonic = calibration.PLACEHOLDER, recheck_params: recheck_mod.Params | None = None,
                 extra: object | None = None):
        self.engine = engine
        self.extra = extra
        self.recheck_params = recheck_params
        self.workers = max(1, min(2, workers))
        self.capacity = self.workers + max(0, queue)
        self.lead_trim = lead_trim
        self.table = table
        self._exec = ThreadPoolExecutor(max_workers=self.workers, thread_name_prefix="dgop")
        self._lock = threading.Lock()
        self._inside = 0
        self.counts: Counter[str] = Counter()
        self._lat_ms: deque[int] = deque(maxlen=500)

    def submit(self, data: bytes, text: str, timeout_s: float = 30.0, recognize: bool = False) -> dict:
        with self._lock:
            if self._inside >= self.capacity:
                self.counts["busy"] += 1
                raise Busy()
            self._inside += 1
        t0 = time.perf_counter()
        try:
            if recognize:
                fut = self._exec.submit(recognize_wav, self.engine, data, self.lead_trim)
            else:
                fut = self._exec.submit(score_wav, self.engine, data, text, self.lead_trim, scoring.DEFAULT, self.table, self.recheck_params,
                                         self.extra)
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
            self.counts[result["status"] if result["status"] in ("scored", "heard") else f"abstain:{result['abstain']}"] += 1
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
