"""Hint-ladder state machine (05-architecture §5.3), a line-for-line port of the TypeScript sketch.

SOUND → (miss) SOUND_TEXT → SOUND_LIPS → SLOW_LIPS → REVEAL → RETEST → DONE
- lips steps are skipped when the policy has no lips or the target and the chosen answer share a viseme group;
- after mastery the ladder jumps straight to REVEAL;
- credit on DONE: 1.0 first-try correct, 0.5 retest correct, 0 retest miss (the miss also makes a review card).
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Literal

Step = Literal["SOUND", "SOUND_TEXT", "SOUND_LIPS", "SLOW_LIPS", "REVEAL", "RETEST", "DONE"]
ESCALATION: tuple[str, ...] = ("SOUND", "SOUND_TEXT", "SOUND_LIPS", "SLOW_LIPS", "REVEAL")
LIPS_STEPS = frozenset({"SOUND_LIPS", "SLOW_LIPS"})
RETEST_GAP = 2  # retest after 2 other items (spec: 2–4 later)


@dataclass(frozen=True)
class HintPolicy:
    lips: bool = True
    reveal_only: bool = False


@dataclass(frozen=True)
class ItemState:
    step: str = "SOUND"
    replays: int = 0
    credit: float | None = None
    hinted: bool = False
    used_lips: bool = False


@dataclass(frozen=True)
class Event:
    t: Literal["ANSWER", "ASK_HINT", "REPLAY"]
    correct: bool = False


def next_state(s: ItemState, e: Event, pol: HintPolicy, same_viseme: bool = False) -> ItemState:
    if e.t == "REPLAY":
        return replace(s, replays=s.replays + 1)
    miss = e.t == "ASK_HINT" or not e.correct
    if s.step == "SOUND":
        return escalate(s, pol, same_viseme) if miss else done(s, 1.0)
    if s.step in ("SOUND_TEXT", "SOUND_LIPS", "SLOW_LIPS"):
        return escalate(s, pol, same_viseme) if miss else to_retest(s)
    if s.step == "REVEAL":
        return to_retest(s)  # after the A/B comparison the learner confirms
    if s.step == "RETEST":
        return done(s, 0.0 if miss else 0.5)
    return s  # DONE


def escalate(s: ItemState, pol: HintPolicy, same_viseme: bool = False) -> ItemState:
    if pol.reveal_only:
        nxt = "REVEAL"
    else:
        nxt = "REVEAL"
        for cand in ESCALATION[ESCALATION.index(s.step) + 1 :]:
            if cand in LIPS_STEPS and (not pol.lips or same_viseme):
                continue
            nxt = cand
            break
    return replace(s, step=nxt, hinted=True, used_lips=s.used_lips or nxt in LIPS_STEPS)


def to_retest(s: ItemState) -> ItemState:
    return replace(s, step="RETEST")


def done(s: ItemState, credit: float) -> ItemState:
    return replace(s, step="DONE", credit=credit)


def hint_mode(ewma_estimate: float | None, mastered: bool) -> str:
    """Fade hints (§5.3): EWMA < 60 auto-advance on a miss, 60–85 a '도움 보기' button, mastered → REVEAL only."""
    if mastered:
        return "reveal_only"
    if ewma_estimate is None or ewma_estimate < 60:
        return "auto"
    return "button"


def policy_for(band: int, lips_setting: bool | None, ewma_estimate: float | None, mastered: bool) -> tuple[HintPolicy, dict]:
    """Bands 0–3 get lip hints (band 4 relies on text); bands C·D (0–1) open SOUND_TEXT automatically."""
    lips = band <= 3 and lips_setting is not False
    mode = hint_mode(ewma_estimate, mastered)
    return HintPolicy(lips=lips, reveal_only=mode == "reveal_only"), {"mode": mode, "autoOpenText": band <= 1, "lips": lips}
