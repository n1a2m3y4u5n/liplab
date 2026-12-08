"""Mastery (05-architecture §5.4): the old app's bias-corrected EWMA plus talker and retest conditions.

E ← E + a(100·r − E);  estimate = E / (1 − (1 − a)^n);  a = 0.08, threshold 85, at least 8 items.
Also: sound-only first-try correct from ≥ 2 talkers; if a hint was ever used, ≥ 4 of the last 5 retests correct.
"""
from __future__ import annotations

ALPHA = 0.08
THRESHOLD = 85.0
MIN_N = 8
MIN_TALKERS = 2
RETEST_WINDOW = 5
RETEST_NEED = 4
STAGE_UNLOCK = 0.70  # next stage is recommended (never locked) when 70 % of current-stage skills are mastered


def ewma_update(raw: float, n: int, success: float, alpha: float = ALPHA) -> tuple[float, int]:
    s = min(1.0, max(0.0, float(success)))
    return raw + alpha * (100.0 * s - raw), n + 1


def ewma_estimate(raw: float, n: int, alpha: float = ALPHA) -> float | None:
    if n <= 0:
        return None
    return min(100.0, max(0.0, raw / (1.0 - (1.0 - alpha) ** n)))


def old_app_update(prev_estimate: float | None, prev_attempts: int, success: float, alpha: float = ALPHA) -> float:
    """Verbatim port of the old backend's ``_ewma_mastery`` (stores the corrected estimate, not the raw E)."""
    n = max(0, int(prev_attempts or 0))
    s = min(1.0, max(-1.0, float(success)))
    raw = float(prev_estimate or 0.0) * (1 - (1 - alpha) ** n)
    raw += alpha * (100.0 * s - raw)
    return min(100.0, max(0.0, raw / (1 - (1 - alpha) ** (n + 1))))


def is_mastered(raw: float, n: int, talkers: list[str], retests: list[int], hinted: bool) -> bool:
    est = ewma_estimate(raw, n)
    if est is None or est < THRESHOLD or n < MIN_N:
        return False
    if len(set(talkers)) < MIN_TALKERS:
        return False
    if hinted and sum(1 for r in retests[-RETEST_WINDOW:] if r) < RETEST_NEED:
        return False
    return True

# Hysteresis (critique r2 P1-4), same as mastery.ts holdStep: once familiar, a sound stays familiar through one
# session below the rule ("shaky") and drops back only after DROP_AFTER such sessions in a row.
DROP_AFTER = 2


def hold_step(familiar: bool, shaky: int, mastered_now: bool, drop_after: int = DROP_AFTER) -> tuple[bool, int]:
    if mastered_now:
        return True, 0
    if not familiar:
        return familiar, shaky
    shaky += 1
    return (False, 0) if shaky >= drop_after else (True, shaky)
