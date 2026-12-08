"""FSRS grade from the outcome (05-architecture §5.7); scheduling itself is py-fsrs (review module)."""
from __future__ import annotations

AGAIN, HARD, GOOD = 1, 2, 3  # == fsrs.Rating values


def grade(correct: bool, replays: int, rt_ms: int | None, median_rt_ms: float | None) -> int:
    """First-try wrong → Again; correct but ≥ 2 replays or > 2× the learner's median time → Hard; else Good."""
    if not correct:
        return AGAIN
    if replays >= 2:
        return HARD
    if rt_ms is not None and median_rt_ms and rt_ms > 2 * median_rt_ms:
        return HARD
    return GOOD
