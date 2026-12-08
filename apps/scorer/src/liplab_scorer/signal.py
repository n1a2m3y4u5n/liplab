"""WAV decoding, speech span, silence trimming and SNR estimate. numpy only, everything in memory.

Trimming: the old app cut only the trailing silence (speech end + 50 ms), because the aligner otherwise puts the last
vowel on the final frame (docs/dgop-final-vowel-2026-10.md). We also cap the leading silence at 0.5 s, so a learner
who waits before reading does not cost inference time. Measured on TTS takes (scripts/bench.py, 2026-12-09): with a
1.0 s lead, capping at 0.5 s moves the display score by −0.45 on average (MDC95 is 20.9); a 0.15 s cap moved it −1.3,
so the cap stays generous. Takes with ≤ 0.5 s lead are untouched (identical to the validated tail-only path).
"""
from __future__ import annotations

import io
import math
import struct
import wave
from dataclasses import dataclass

import numpy as np

SR = 16000
WIN_S = 0.01
LEAD_MARGIN_S = 0.5
TAIL_MARGIN_S = 0.05  # old TAIL_TRIM_MARGIN_S
MIN_KEEP_S = 0.1
SNR_FRAME_S = 0.02
SNR_CAP_DB = 60.0


class AudioError(ValueError):
    pass


def decode_wav(data: bytes, max_seconds: float = 15.0) -> np.ndarray:
    """16 kHz mono 16-bit PCM WAV bytes → float32 in [-1, 1]. Anything else raises AudioError."""
    if len(data) < 44 or data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise AudioError("not a RIFF/WAVE file")
    try:
        with wave.open(io.BytesIO(data), "rb") as w:
            if w.getnchannels() != 1 or w.getframerate() != SR or w.getsampwidth() != 2 or w.getcomptype() != "NONE":
                raise AudioError("need 16 kHz mono 16-bit PCM")
            n = w.getnframes()
            if n / SR > max_seconds:
                raise AudioError("too long")
            raw = w.readframes(n)
    except AudioError:
        raise
    except (wave.Error, EOFError, RuntimeError, ValueError, struct.error) as exc:  # malformed chunks raise RuntimeError
        raise AudioError("unreadable WAV") from exc
    if len(raw) < 2:
        raise AudioError("empty")
    return np.frombuffer(raw[: len(raw) - len(raw) % 2], dtype="<i2").astype(np.float32) / 32768.0


def _window_db(y: np.ndarray, sr: int, win_s: float) -> np.ndarray:
    n = int(sr * win_s)
    m = len(y) // n if n > 0 else 0
    if m == 0:
        return np.zeros(0)
    frames = y[: m * n].astype(np.float64).reshape(m, n)
    return 20.0 * np.log10(np.sqrt(np.mean(frames**2, axis=1) + 1e-12))


def _speech_windows(y: np.ndarray, sr: int) -> np.ndarray | None:
    """Indices of 10 ms windows whose RMS dB is above max(p99 − 35 dB, p10 + 6 dB) (the old speech_end rule)."""
    db = _window_db(y, sr, WIN_S)
    if len(db) < 3:
        return None
    thr = max(np.percentile(db, 99) - 35.0, np.percentile(db, 10) + 6.0)
    idx = np.nonzero(db > thr)[0]
    return idx if len(idx) else None


def speech_end_seconds(y: np.ndarray | None, sr: int = SR) -> float | None:
    if y is None:
        return None
    idx = _speech_windows(np.asarray(y), sr)
    return None if idx is None else float((idx[-1] + 1) * WIN_S)


def speech_start_seconds(y: np.ndarray | None, sr: int = SR) -> float | None:
    if y is None:
        return None
    idx = _speech_windows(np.asarray(y), sr)
    return None if idx is None else float(idx[0] * WIN_S)


def trim(y: np.ndarray, sr: int = SR, lead_s: float | None = LEAD_MARGIN_S, tail_s: float = TAIL_MARGIN_S) -> tuple[np.ndarray, int]:
    """Cut silence before (speech start − lead_s) and after (speech end + tail_s). lead_s=None keeps the start
    (the old app's tail-only behaviour). Returns (samples, offset of the first kept sample). Never shorter than 0.1 s."""
    idx = _speech_windows(y, sr)
    if idx is None:
        return y, 0
    a = 0 if lead_s is None else max(0, int(round((idx[0] * WIN_S - lead_s) * sr)))
    b = min(len(y), int(round(((idx[-1] + 1) * WIN_S + tail_s) * sr)))
    b = max(b, a + int(MIN_KEEP_S * sr))
    return y[a:b], a


@dataclass(frozen=True)
class SignalStats:
    duration_s: float
    speech_s: float  # first to last speech window
    active_s: float  # speech windows only
    snr_db: float | None  # None when there is no speech to measure against
    peak: float
    clipped_ratio: float

    def as_dict(self) -> dict:
        return {
            "durationMs": int(self.duration_s * 1000),
            "speechMs": int(self.speech_s * 1000),
            "activeMs": int(self.active_s * 1000),
            "snrDb": None if self.snr_db is None else round(self.snr_db, 1),
            "clippedRatio": round(self.clipped_ratio, 4),
        }


def estimate_snr_db(y: np.ndarray, sr: int = SR) -> tuple[float | None, float]:
    """(SNR dB, active seconds). 20 ms frames; noise = mean power of the quietest 15 % of frames; speech = frames above
    max(p99 − 35 dB, noise + 6 dB). SNR = (P_speech − P_noise) / P_noise. A recording with no frame above the noise
    floor returns (None, 0). Assumes some pause (lead-in or gap) in the recording; a wall-to-wall utterance reads low."""
    n = int(sr * SNR_FRAME_S)
    m = len(y) // n
    if m < 5:
        return None, 0.0
    p = np.mean(y[: m * n].astype(np.float64).reshape(m, n) ** 2, axis=1) + 1e-12
    db = 10.0 * np.log10(p)
    quiet = p[db <= np.percentile(db, 15)]
    noise = float(np.mean(quiet)) if len(quiet) else float(np.min(p))
    thr = max(np.percentile(db, 99) - 35.0, 10.0 * math.log10(noise) + 6.0)
    active = p[db > thr]
    if not len(active):
        return None, 0.0
    sig = max(float(np.mean(active)) - noise, 1e-12)
    snr = min(SNR_CAP_DB, 10.0 * math.log10(sig / noise))
    return snr, len(active) * SNR_FRAME_S


def measure(y: np.ndarray, sr: int = SR) -> SignalStats:
    idx = _speech_windows(y, sr)
    speech_s = 0.0 if idx is None else float((idx[-1] + 1 - idx[0]) * WIN_S)
    snr, active_s = estimate_snr_db(y, sr)
    peak = float(np.max(np.abs(y))) if len(y) else 0.0
    return SignalStats(
        duration_s=len(y) / sr,
        speech_s=speech_s,
        active_s=active_s,
        snr_db=snr,
        peak=peak,
        clipped_ratio=float(np.mean(np.abs(y) >= 0.999)) if len(y) else 0.0,
    )


def normalize(y: np.ndarray) -> np.ndarray:
    """Wav2Vec2FeatureExtractor(do_normalize=True): zero mean, unit variance (eps 1e-7)."""
    y = np.asarray(y, dtype=np.float32)
    return ((y - y.mean()) / np.sqrt(y.var() + 1e-7)).astype(np.float32)
