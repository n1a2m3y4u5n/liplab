"""Access band (0–4) and band start points.

``estimate_band`` is a line-for-line port of ``estimateBand`` in apps/web/src/state/profile.ts; the shared vectors in
packages/content/engine-vectors/bands.json keep the two identical.

05-architecture §5.6 describes bands A–D; the product and the web app use 0–4 (02-learning-design §3). The start table
below maps 4→A, 3→A (quiet until words are mastered), 2→B, 1→C, 0→D.
"""
from __future__ import annotations

from typing import Any


def estimate_band(p: dict[str, Any]) -> int:
    c = p.get("check") or {}
    detected = c.get("detected")
    if p.get("comm") in ("sign", "text") and (detected is None or detected <= 2):
        return 0
    self_rating = p.get("selfRating")
    prior = max(1, min(4, self_rating - 1)) if self_rating else 2
    if detected is None:
        return prior
    discrimination = c.get("discrimination")
    words = c.get("words")
    discrimination = 0 if discrimination is None else discrimination
    words = 0 if words is None else words
    if detected <= 2:
        from_check = 0
    elif discrimination < 0.6:
        from_check = 1
    elif words < 0.5:
        from_check = 2
    elif words < 0.8:
        from_check = 3
    else:
        from_check = 4
    return min(from_check, prior)


# noise: "locked" | "after_mastery" (unlocked once a quiet skill is mastered) | "on"
BAND_START: dict[int, dict[str, Any]] = {
    0: {"profile": "D", "task": "ax", "stage": "detect", "optional": True, "axLevel": 1, "choices": 2,
        "noise": "locked", "snrStartDb": None, "theta": -2.0, "minutes": 3},
    1: {"profile": "C", "task": "ax", "stage": "discriminate", "optional": False, "axLevel": 1, "choices": 2,
        "noise": "locked", "snrStartDb": None, "theta": -1.0, "minutes": 5},
    2: {"profile": "B", "task": "identify", "stage": "discriminate", "optional": False, "axLevel": 3, "choices": 3,
        "noise": "after_mastery", "snrStartDb": 15.0, "theta": 0.0, "minutes": 8},
    3: {"profile": "A", "task": "identify", "stage": "identify", "optional": False, "axLevel": 4, "choices": 4,
        "noise": "after_mastery", "snrStartDb": 10.0, "theta": 0.5, "minutes": 10},
    4: {"profile": "A", "task": "identify", "stage": "identify", "optional": False, "axLevel": 4, "choices": 4,
        "noise": "on", "snrStartDb": 10.0, "theta": 0.5, "minutes": 10},
}
DEFAULT_BAND = 2


def band_start(band: int | None) -> dict[str, Any]:
    return dict(BAND_START[DEFAULT_BAND if band is None else max(0, min(4, int(band)))])
