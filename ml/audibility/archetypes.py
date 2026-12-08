"""Audiogram grid: named archetypes (literature shapes) and seeded random audiograms for train / held-out.

Thresholds are dB HL at the app's audiogram grid (sii.AUDIOGRAM_FREQS = 250 … 8000 Hz).
"""
from __future__ import annotations

import numpy as np

from sii import AUDIOGRAM_FREQS

F = AUDIOGRAM_FREQS  # 250 500 1000 2000 3000 4000 6000 8000

# family → list of (name, thresholds). Shapes follow the usual clinical descriptions; the sloping and steep rows are
# similar in shape to Bisgaard et al. (2010) N2–N5 and S1–S3, rounded by hand (not the published table).
ARCHETYPES: dict[str, list[tuple[str, list[float]]]] = {
    "normal": [("normal", [0, 0, 0, 0, 0, 0, 0, 0])],
    "flat": [
        ("flat-mild", [30, 30, 30, 30, 30, 30, 30, 30]),
        ("flat-moderate", [50, 50, 50, 50, 50, 50, 50, 50]),
        ("flat-modsevere", [65, 65, 65, 65, 65, 65, 65, 65]),
        ("flat-severe", [80, 80, 80, 80, 80, 80, 80, 80]),
    ],
    "sloping": [  # gently sloping
        ("slope-1", [20, 20, 25, 35, 40, 45, 50, 55]),
        ("slope-2", [35, 35, 40, 45, 50, 55, 60, 65]),
        ("slope-3", [55, 55, 55, 60, 65, 70, 75, 80]),
        ("slope-4", [65, 70, 75, 80, 80, 85, 90, 90]),
    ],
    "steep": [  # steep high-frequency and a ski-slope
        ("steep-1", [10, 10, 15, 30, 55, 70, 75, 80]),
        ("steep-2", [20, 20, 30, 55, 70, 80, 85, 90]),
        ("steep-3", [30, 35, 55, 75, 85, 90, 95, 100]),
        ("ski-slope", [15, 20, 25, 70, 90, 100, 105, 110]),
    ],
    "notch": [  # noise notch around 4 kHz
        ("notch-mild", [10, 10, 15, 25, 40, 50, 40, 30]),
        ("notch-moderate", [15, 20, 25, 40, 60, 70, 60, 45]),
    ],
    "cookie": [  # mid-frequency (cookie-bite)
        ("cookie-mild", [20, 35, 45, 45, 40, 35, 25, 20]),
        ("cookie-moderate", [30, 50, 65, 65, 55, 45, 35, 30]),
    ],
    "reverse": [  # rising / low-frequency loss
        ("reverse-mild", [45, 40, 30, 20, 15, 15, 15, 15]),
        ("reverse-moderate", [65, 60, 50, 35, 25, 20, 20, 20]),
        ("reverse-severe", [80, 75, 65, 45, 35, 30, 30, 30]),
    ],
    "profound": [("profound-corner", [85, 95, 105, 115, 120, 120, 120, 120])],
}


def named() -> list[tuple[str, str, np.ndarray]]:
    """[(family, name, thresholds)]"""
    return [(fam, name, np.array(th, dtype=float)) for fam, rows in ARCHETYPES.items() for name, th in rows]


def random_audiograms(n: int, seed: int) -> list[np.ndarray]:
    """Plausible audiograms from a small generative family: level + slope + curvature + optional 4 kHz notch +
    jitter, rounded to 5 dB like a paper audiogram, clamped 0…110."""
    rng = np.random.default_rng(seed)
    x = np.log2(np.array(F, dtype=float) / 1000.0)  # octaves re 1 kHz: −2 … +3
    out: list[np.ndarray] = []
    while len(out) < n:
        level = rng.uniform(0, 75)
        slope = rng.uniform(-12, 22)  # dB per octave (negative = rising / reverse)
        curve = rng.uniform(-6, 6)  # dB per octave² (negative = cookie-bite)
        th = level + slope * x + curve * (x - 0.5) ** 2 * -1
        if rng.random() < 0.25:
            th = th + rng.uniform(5, 25) * np.exp(-0.5 * ((x - 2.0) / 0.5) ** 2)  # notch at 4 kHz
        th = th + rng.normal(0, 3, len(F))
        th = np.clip(np.round(th / 5) * 5, 0, 110)
        if th.max() - th.min() > 90:
            continue
        out.append(th)
    return out


def as_points(th: np.ndarray) -> list[dict]:
    return [{"hz": h, "left": float(v), "right": float(v)} for h, v in zip(F, th)]
