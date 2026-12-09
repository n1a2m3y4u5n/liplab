"""Channel, speaker and room changes for the robustness battery (evaluation) and the training augmentation.

Everything is numpy/scipy and seeded. A recording is built as the app would get it: the spoken words at a fixed
level, 0.5 s before and 0.6 s after on a −55 dBFS noise floor; then the room/device, then background noise over the
whole take. Speaking-rate and pitch changes act on the words before padding.

None of these changes articulation: they are what a phone, a room or a different voice does to correct speech, so a
fair scorer should give the same reading the same score. Articulation errors are tested separately (substituted
targets, other sentences) so a candidate that becomes lenient is caught.
"""
from __future__ import annotations

from fractions import Fraction

import numpy as np
from scipy import signal as ss

SR = 16000
LEVEL_DBFS = -23.0
FLOOR_DBFS = -55.0
LEAD_S, TAIL_S = 0.5, 0.6


def db_to_amp(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def active_rms(y: np.ndarray, sr: int = SR) -> float:
    """RMS over 10 ms windows within 35 dB of the loudest (speech level, roughly ITU-T P.56 'active')."""
    n = int(0.01 * sr)
    m = len(y) // n
    if m == 0:
        return float(np.sqrt(np.mean(y.astype(np.float64) ** 2) + 1e-12))
    p = np.mean(y[: m * n].astype(np.float64).reshape(m, n) ** 2, axis=1) + 1e-12
    db = 10 * np.log10(p)
    act = p[db > db.max() - 35.0]
    return float(np.sqrt(act.mean()))


def set_level(y: np.ndarray, dbfs: float = LEVEL_DBFS) -> np.ndarray:
    return (y * (db_to_amp(dbfs) / max(active_rms(y), 1e-9))).astype(np.float32)


def pad_take(words: np.ndarray, rng: np.random.Generator, lead: float = LEAD_S, tail: float = TAIL_S) -> np.ndarray:
    """Words at LEVEL_DBFS with lead/tail on a white −55 dBFS floor (the floor runs under the words too)."""
    w = set_level(words)
    out = np.zeros(int(lead * SR) + len(w) + int(tail * SR), dtype=np.float32)
    out[int(lead * SR) : int(lead * SR) + len(w)] = w
    out += (rng.standard_normal(len(out)) * db_to_amp(FLOOR_DBFS)).astype(np.float32)
    return out


def fade(y: np.ndarray, ms: float = 10.0) -> np.ndarray:
    n = min(len(y) // 2, int(ms / 1000 * SR))
    if n <= 0:
        return y
    y = y.copy()
    r = np.linspace(0.0, 1.0, n, dtype=np.float32)
    y[:n] *= r
    y[-n:] *= r[::-1]
    return y


# ── speaking rate and pitch ──────────────────────────────────────────────────────────────────────────────────────

def resample(y: np.ndarray, ratio: float) -> np.ndarray:
    """Output length ≈ len(y) × ratio (polyphase, rational approximation)."""
    fr = Fraction(ratio).limit_denominator(200)
    return ss.resample_poly(y, fr.numerator, fr.denominator).astype(np.float32)


def wsola(y: np.ndarray, rate: float, frame: int = 512, tol: int = 160) -> np.ndarray:
    """Waveform-similarity overlap-add time stretch: duration × 1/rate, pitch unchanged (Verhelst & Roelands 1993)."""
    if abs(rate - 1.0) < 1e-6:
        return y.copy()
    hs = frame // 2
    ha = hs * rate
    win = np.hanning(frame).astype(np.float32)
    x = np.concatenate([np.zeros(frame + tol, np.float32), y.astype(np.float32), np.zeros(2 * frame + tol, np.float32)])
    n_out = int(np.ceil(len(y) / rate)) + frame
    out = np.zeros(n_out + 2 * frame, np.float32)
    norm = np.zeros_like(out)
    prev = frame + tol  # analysis start of the previous chosen frame (in x)
    k = 0
    while True:
        o = k * hs
        if o + frame > len(out):
            break
        ideal = int(round(frame + tol + k * ha))
        if k == 0:
            pos = ideal
        else:
            target = x[prev + hs : prev + hs + frame]
            lo, hi = max(0, ideal - tol), min(len(x) - frame, ideal + tol)
            if hi <= lo:
                break
            seg = x[lo : hi + frame]
            c = ss.correlate(seg, target, mode="valid")
            pos = lo + int(np.argmax(c))
        if pos + frame > len(x):
            break
        out[o : o + frame] += x[pos : pos + frame] * win
        norm[o : o + frame] += win
        prev = pos
        k += 1
    norm[norm < 1e-3] = 1.0
    out = out / norm
    start = frame + tol - (frame + tol)  # the zero lead maps to output 0
    return out[start : start + int(round(len(y) / rate))].astype(np.float32)


def tempo(y: np.ndarray, rate: float) -> np.ndarray:
    return wsola(y, rate)


def pitch(y: np.ndarray, semitones: float) -> np.ndarray:
    """Pitch and formants up/down by ``semitones`` at the same duration (resample, then WSOLA back)."""
    r = 2.0 ** (semitones / 12.0)
    z = resample(y, 1.0 / r)  # shorter by r → plays r× higher at SR
    out = wsola(z, 1.0 / r)
    n = len(y)
    return np.pad(out, (0, max(0, n - len(out))))[:n].astype(np.float32)


def speed(y: np.ndarray, factor: float) -> np.ndarray:
    """Kaldi-style speed perturbation: tempo and pitch change together (training only)."""
    return resample(y, 1.0 / factor)


# ── device and room ──────────────────────────────────────────────────────────────────────────────────────────────

def _peaking(f0: float, gain_db: float, q: float):
    a = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * f0 / SR
    alpha = np.sin(w0) / (2 * q)
    b = np.array([1 + alpha * a, -2 * np.cos(w0), 1 - alpha * a])
    aa = np.array([1 + alpha / a, -2 * np.cos(w0), 1 - alpha / a])
    return ss.tf2sos(b / aa[0], aa / aa[0])


def telephone(y: np.ndarray) -> np.ndarray:
    sos = ss.butter(4, [300, 3400], btype="bandpass", fs=SR, output="sos")
    return ss.sosfilt(sos, y).astype(np.float32)


def phone_mic(y: np.ndarray) -> np.ndarray:
    """A small phone microphone: weak lows (HPF 150 Hz), a presence bump (+6 dB at 3 kHz), roll-off above 6.5 kHz."""
    sos = np.vstack([ss.butter(2, 150, btype="highpass", fs=SR, output="sos"), _peaking(3000, 6.0, 1.0),
                     ss.butter(4, 6500, btype="lowpass", fs=SR, output="sos")])
    return ss.sosfilt(sos, y).astype(np.float32)


def random_eq(y: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Training: 1–3 random peaking bands (±8 dB, 200–6000 Hz) and sometimes a high-pass/low-pass."""
    secs = [_peaking(float(np.exp(rng.uniform(np.log(200), np.log(6000)))), float(rng.uniform(-8, 8)), float(rng.uniform(0.5, 2.0)))
            for _ in range(int(rng.integers(1, 4)))]
    if rng.random() < 0.5:
        secs.append(ss.butter(2, float(rng.uniform(80, 400)), btype="highpass", fs=SR, output="sos"))
    if rng.random() < 0.5:
        secs.append(ss.butter(4, float(rng.uniform(3500, 7500)), btype="lowpass", fs=SR, output="sos"))
    return ss.sosfilt(np.vstack(secs), y).astype(np.float32)


def compress(y: np.ndarray, ratio: float = 4.0, thr_below_peak_db: float = 20.0, attack_ms: float = 5.0, release_ms: float = 120.0) -> np.ndarray:
    """A fast feed-forward compressor (AGC-like), level restored to the input's active RMS."""
    a_att = np.exp(-1.0 / (attack_ms / 1000 * SR))
    a_rel = np.exp(-1.0 / (release_ms / 1000 * SR))
    x2 = y.astype(np.float64) ** 2
    env = np.empty_like(x2)
    e = 0.0
    for i, v in enumerate(x2):  # simple loop; fine for a few seconds
        a = a_att if v > e else a_rel
        e = a * e + (1 - a) * v
        env[i] = e
    env_db = 10 * np.log10(env + 1e-12)
    thr = env_db.max() - thr_below_peak_db
    gain_db = np.where(env_db > thr, (thr - env_db) * (1 - 1 / ratio), 0.0)
    out = (y * 10 ** (gain_db / 20)).astype(np.float32)
    return (out * (active_rms(y) / max(active_rms(out), 1e-9))).astype(np.float32)


def rir(rng: np.random.Generator, rt60: float, drr_db: float) -> np.ndarray:
    """Synthetic room impulse response: a direct path and an exponentially decaying diffuse tail (energy −60 dB at
    rt60) starting 2.5 ms later, scaled to the direct-to-reverberant ratio ``drr_db``."""
    n = int(rt60 * 1.2 * SR)
    t = np.arange(n) / SR
    tail = rng.standard_normal(n) * np.exp(-6.9078 * t / rt60)
    tail[: int(0.0025 * SR)] = 0.0
    tail *= np.sqrt(10 ** (-drr_db / 10) / max(np.sum(tail**2), 1e-12))
    h = tail
    h[0] = 1.0
    return h.astype(np.float32)


def reverb(y: np.ndarray, h: np.ndarray) -> np.ndarray:
    out = ss.fftconvolve(y, h)[: len(y)].astype(np.float32)
    return (out * (active_rms(y) / max(active_rms(out), 1e-9))).astype(np.float32)


# ── background noise ─────────────────────────────────────────────────────────────────────────────────────────────

def colored_noise(n: int, rng: np.random.Generator, exponent: float) -> np.ndarray:
    """Power ∝ 1/f^exponent (0 white, 1 pink, 2 brown)."""
    spec = rng.standard_normal(n // 2 + 1) + 1j * rng.standard_normal(n // 2 + 1)
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = f[1]
    spec *= f ** (-exponent / 2)
    x = np.fft.irfft(spec, n)
    return (x / (np.std(x) + 1e-12)).astype(np.float32)


def babble(n: int, talkers: list[np.ndarray], rng: np.random.Generator) -> np.ndarray:
    """Sum of talkers, each at the same level, each looped from a random start to length n."""
    out = np.zeros(n, np.float32)
    for t in talkers:
        t = set_level(t)
        k = int(rng.integers(0, len(t)))
        rep = np.tile(t, int(np.ceil((n + k) / len(t))) + 1)[k : k + n]
        out += rep
    return (out / (np.std(out) + 1e-12)).astype(np.float32)


def add_noise(take: np.ndarray, noise: np.ndarray, snr_db: float, speech_rms: float) -> np.ndarray:
    """Noise over the whole take at ``snr_db`` below the words' active level."""
    g = speech_rms / (10 ** (snr_db / 20) * (np.sqrt(np.mean(noise.astype(np.float64) ** 2)) + 1e-12))
    return (take + g * noise[: len(take)]).astype(np.float32)


def to_pcm16(y: np.ndarray) -> np.ndarray:
    """What the browser writes: 16-bit PCM (clips at full scale)."""
    return (np.clip(np.round(y * 32767.0), -32768, 32767).astype(np.int16).astype(np.float32) / 32768.0)


# ── the evaluation battery (fixed before any candidate is trained; docs/03-ml/dgop-robustness.md §3) ──────────────

BATTERY = [
    "clean",
    "babble20", "babble15", "babble10",
    "pink20", "pink15", "pink10",
    "reverb04", "reverb08",
    "phone_eq", "telephone", "compress",
    "tempo085", "tempo120",
    "pitch-25", "pitch+25",
]
NOISE = {"babble20", "babble15", "babble10", "pink20", "pink15", "pink10"}
SAME_LENGTH = set(BATTERY) - {"tempo085", "tempo120"}  # where the clean aligner frames line up with the perturbed take


def make_take(words: np.ndarray, cond: str, seed: int, talkers: list[np.ndarray] | None = None) -> np.ndarray:
    """Clean words (no padding) → the recording under condition ``cond`` (float32 in [-1, 1], 16-bit quantised)."""
    rng = np.random.default_rng(seed)
    w = words
    if cond.startswith("tempo"):
        w = tempo(w, int(cond[5:]) / 100.0)
    elif cond.startswith("pitch"):
        w = pitch(w, float(cond[5:]) / 10.0)
    take = pad_take(fade(w), rng)
    speech_rms = db_to_amp(LEVEL_DBFS)
    if cond == "reverb04":
        take = reverb(take, rir(rng, 0.4, 6.0))
    elif cond == "reverb08":
        take = reverb(take, rir(rng, 0.8, 0.0))
    elif cond == "phone_eq":
        take = phone_mic(take)
    elif cond == "telephone":
        take = telephone(take)
    elif cond == "compress":
        take = compress(take)
    elif cond in NOISE:
        snr = float(cond[-2:])
        if cond.startswith("babble"):
            if not talkers:
                raise ValueError("babble needs talkers")
            noise = babble(len(take), talkers, rng)
        else:
            noise = colored_noise(len(take), rng, 1.0)
        take = add_noise(take, noise, snr, speech_rms)
    peak = float(np.max(np.abs(take)))
    if peak > 0.99:  # keep the take below full scale like a recorder's limiter would
        take = take * (0.99 / peak)
    return to_pcm16(take)
