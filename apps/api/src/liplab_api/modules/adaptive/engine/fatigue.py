"""Fatigue signal and effort-based plan changes (05-architecture §5.5).

first/last = the session's first / latest 6 sound-only attempts (needs 12, so the windows never overlap)
drop   = mean(r − P | last) < −0.20
slow   = median(rt | last) > 1.5 · median(rt | first)
replay = mean(replays | last) ≥ 2 · max(0.5, mean(replays | first))
long   = elapsed > planned
F = 2·drop + slow + replay + long;  F ≥ 3 → "오늘은 여기까지 해도 좋아요" (a suggestion, never forced)
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from statistics import median

WINDOW = 6
DROP = -0.20
SLOW = 1.5
STOP_AT = 3


@dataclass(frozen=True)
class FatigueAttempt:
    r: float
    p: float
    rt_ms: int | None
    replays: int


@dataclass(frozen=True)
class Fatigue:
    score: int
    drop: bool
    slow: bool
    replay: bool
    long: bool
    suggest_stop: bool

    def as_dict(self) -> dict:
        return asdict(self)


def fatigue(attempts: list[FatigueAttempt], elapsed_s: float, planned_s: float) -> Fatigue:
    drop = slow = replay = False
    if len(attempts) >= 2 * WINDOW:
        first, last = attempts[:WINDOW], attempts[-WINDOW:]
        drop = sum(a.r - a.p for a in last) / WINDOW < DROP
        rt_first = [a.rt_ms for a in first if a.rt_ms is not None]
        rt_last = [a.rt_ms for a in last if a.rt_ms is not None]
        if rt_first and rt_last:
            slow = median(rt_last) > SLOW * median(rt_first)
        rep_first = sum(a.replays for a in first) / WINDOW
        rep_last = sum(a.replays for a in last) / WINDOW
        replay = rep_last >= 2 * max(0.5, rep_first)
    long = elapsed_s > planned_s
    score = 2 * drop + slow + replay + long
    return Fatigue(score=score, drop=drop, slow=slow, replay=replay, long=long, suggest_stop=score >= STOP_AT)


def next_session_adjust(history: list[tuple[int | None, float | None]]) -> dict:
    """history: (effort 1–5 or None, first-try accuracy or None) of finished sessions, oldest first.

    Two sessions in a row with effort ≥ 4 → target P 0.85, length −30 %, staircase 2 dB easier.
    Effort ≤ 2 with accuracy ≥ 85 % → target P 0.75 is allowed.
    """
    last_two = history[-2:]
    if len(last_two) == 2 and all(e is not None and e >= 4 for e, _ in last_two):
        return {"targetP": 0.85, "lengthFactor": 0.7, "snrOffsetDb": 2.0}
    if history:
        effort, accuracy = history[-1]
        if effort is not None and effort <= 2 and accuracy is not None and accuracy >= 0.85:
            return {"targetP": 0.75, "lengthFactor": 1.0, "snrOffsetDb": 0.0}
    return {"targetP": 0.80, "lengthFactor": 1.0, "snrOffsetDb": 0.0}
