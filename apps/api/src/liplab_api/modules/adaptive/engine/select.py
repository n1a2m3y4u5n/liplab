"""Item choice (05-architecture §5.1).

score = -|P - target| + 0.15*weak_contrast + 0.10*review_due - 0.20*seen_in_last_5;  pick at random among the top 3.
"""
from __future__ import annotations

import random

TARGET_P = 0.80
W_WEAK = 0.15
W_REVIEW = 0.10
W_RECENT = 0.20
TOP_K = 3
RECENT_WINDOW = 5
INTRO_BLOCK = 4  # a new contrast is introduced with its first 4 items together, then mixed


def pick_score(p: float, target_p: float, weak: bool, review_due: bool, recently_seen: bool) -> float:
    return -abs(p - target_p) + W_WEAK * weak + W_REVIEW * review_due - W_RECENT * recently_seen


def ranked(scored: list[tuple[str, float]]) -> list[str]:
    """Top-K ids by score (desc), ties broken by id so both engines rank identically."""
    return [item_id for item_id, _ in sorted(scored, key=lambda x: (-round(x[1], 12), x[0]))[:TOP_K]]


def pick(scored: list[tuple[str, float]], rng: random.Random) -> str:
    return rng.choice(ranked(scored))
