"""ANSI S3.5-1997 (SII) one-third-octave tables and the audiogram → band threshold step.

Only public numbers live here. Table 3 of ANSI S3.5-1997 (one-third-octave band procedure), 18 bands 160–8000 Hz:
- ``IMPORTANCE``: band-importance function for "average speech" (sums to 1.0000).
- ``INTERNAL_NOISE``: reference internal noise spectrum level X_i (dB). A listener with threshold T_i dB HL has
  equivalent internal noise X'_i = X_i + T_i.
- ``SPEECH``: standard speech spectrum level E_i (dB SPL per Hz) for normal / raised / loud / shout vocal effort.
  Self-check (tests/test_sii.py): the four spectra integrate to 62.35 / 68.33 / 74.90 / 82.36 dB SPL against the
  standard's stated 62.35 / 68.34 / 74.85 / 82.30, so the transcription is right to within 0.06 dB.

Band audibility (SII eq. 7–9, quiet, no masking): A_i = clamp((E_i − X'_i + 15) / 30, 0, 1) × D_i, with the level
distortion factor D_i = clamp(1 − (E_i − U_i − 10) / 160, 0, 1), U_i = the normal-effort spectrum.
"""
from __future__ import annotations

import math
from collections.abc import Iterable, Mapping

import numpy as np

FREQS = np.array([160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000],
                 dtype=float)
IMPORTANCE = np.array([0.0083, 0.0095, 0.0150, 0.0289, 0.0440, 0.0578, 0.0653, 0.0711, 0.0818, 0.0844, 0.0882,
                       0.0898, 0.0868, 0.0844, 0.0771, 0.0527, 0.0364, 0.0185])
INTERNAL_NOISE = np.array([0.6, -1.7, -3.9, -6.1, -8.2, -9.7, -10.8, -11.9, -12.5, -13.5, -15.4, -17.7, -21.2, -24.2,
                           -25.9, -24.6, -19.7, -16.3])
SPEECH = {
    "normal": np.array([32.41, 34.48, 34.75, 33.98, 34.59, 34.27, 32.06, 28.30, 25.01, 23.00, 20.15, 17.32, 13.18,
                        11.55, 9.33, 5.31, 2.59, 1.13]),
    "raised": np.array([33.81, 33.92, 38.98, 38.57, 39.11, 40.15, 38.78, 36.37, 33.86, 31.89, 28.58, 25.32, 22.35,
                        21.32, 18.21, 14.14, 11.66, 9.42]),
    "loud": np.array([35.29, 37.76, 41.55, 43.78, 43.30, 44.85, 45.55, 44.05, 42.16, 40.53, 37.70, 34.39, 30.98,
                      29.15, 25.41, 20.79, 17.26, 14.85]),
    "shout": np.array([30.77, 36.65, 42.50, 46.51, 47.40, 49.24, 51.21, 51.44, 51.31, 49.63, 47.65, 44.32, 40.80,
                       38.13, 34.41, 28.24, 25.01, 16.92]),
}
STATED_OVERALL = {"normal": 62.35, "raised": 68.34, "loud": 74.85, "shout": 82.30}
EFFORTS = ("normal", "raised", "loud", "shout")
# one-third-octave bandwidth (Hz): f·(2^(1/6) − 2^(−1/6))
BANDWIDTH = FREQS * (2 ** (1 / 6) - 2 ** (-1 / 6))
# "speech level above the reference internal noise" at normal effort, dB — the SII's own speech banana in HL-like units
HEADROOM = SPEECH["normal"] - INTERNAL_NOISE

# What the app's audiogram editor offers (AudiogramEditor AG_FREQS); the predictor's input grid.
AUDIOGRAM_FREQS = (250, 500, 1000, 2000, 3000, 4000, 6000, 8000)
DB_MIN, DB_MAX = -10.0, 120.0


def overall_level(effort: str) -> float:
    e = SPEECH[effort]
    return float(10 * np.log10(np.sum(10 ** (e / 10) * BANDWIDTH)))


def better_ear(points: Iterable[Mapping]) -> list[tuple[float, float]]:
    """[{hz, left?, right?}] → sorted [(hz, dB HL)] with the better (lower) ear per frequency, clamped −10…120.
    Same rule as the app's ``hearingLine`` (which additionally clamps to 80 for drawing only)."""
    out: dict[float, float] = {}
    for p in points:
        vals = [p[k] for k in ("left", "right") if p.get(k) is not None]
        if not vals:
            continue
        hz = float(p["hz"])
        db = min(DB_MAX, max(DB_MIN, float(min(vals))))
        out[hz] = min(db, out.get(hz, math.inf))
    return sorted(out.items())


def usable(pts: list[tuple[float, float]]) -> bool:
    """Enough points to say anything about the shape: ≥ 3 frequencies, one ≤ 1 kHz and one ≥ 2 kHz."""
    return len(pts) >= 3 and pts[0][0] <= 1000 and pts[-1][0] >= 2000


def band_thresholds(pts: list[tuple[float, float]], freqs: np.ndarray = FREQS) -> np.ndarray:
    """Linear interpolation in log-frequency, flat beyond the measured range. Each output is a convex combination of
    the measured thresholds, so it never goes down when one of them goes up (the monotonicity proof starts here)."""
    hz = np.log2(np.array([p[0] for p in pts]))
    db = np.array([p[1] for p in pts])
    return np.interp(np.log2(freqs), hz, db)


def band_audibility(thresholds_hl: np.ndarray, level: np.ndarray, effort: str = "normal") -> np.ndarray:
    """Audibility in [0, 1] of a component whose spectrum level sits ``level`` dB above the reference internal noise
    (H-units: E − X), for a listener with ``thresholds_hl`` per band. ``level`` is at normal effort; the effort's
    spectrum shift and level distortion are applied here."""
    shift = SPEECH[effort] - SPEECH["normal"]
    a = np.clip((level + shift - thresholds_hl + 15.0) / 30.0, 0.0, 1.0)
    d = np.clip(1.0 - (SPEECH[effort] - SPEECH["normal"] - 10.0) / 160.0, 0.0, 1.0)
    return a * d


def sii(thresholds_hl: np.ndarray, effort: str = "normal") -> float:
    """Speech Intelligibility Index in quiet for these band thresholds (dB HL)."""
    return float(np.sum(IMPORTANCE * band_audibility(thresholds_hl, HEADROOM, effort)))
