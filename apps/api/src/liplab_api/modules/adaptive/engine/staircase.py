"""Staircases (05-architecture §5.2). All functions are pure: state in, state out.

- ``updown``: transformed n-down-1-up on a discrete level (AX contrast level 1–6, choice count 2–4); 3-down-1-up
  converges near 79.4 %. Higher level = harder.
- ``weighted_snr``: Kaernbach weighted up-down on SNR, ΔSNR = up·(1−s) − down·s (s = proportion of words correct).
  1/4 dB (down/up) until two reversals, then 0.5/2 → converges at 80 %. Range −10…+25 dB.
- ``test_next_snr`` / ``test_srt``: the old app's TEST_STAIR (1-up-1-down 50 %, +10 dB start, 4→2 dB, 20 sentences).
- ``speed``: 0.8 / 1.0 / 1.25×, move up after 10 of the last 12 correct.
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace

SNR_LO = -10.0
SNR_HI = 25.0
SNR_BIG = (1.0, 4.0)  # (down, up) before two reversals
SNR_SMALL = (0.5, 2.0)
SNR_BIG_REVERSALS = 2
RATES = (0.8, 1.0, 1.25)


def _round(x: float) -> float:
    return round(x + 0.0, 4)


# ---- discrete n-down-1-up ---------------------------------------------------------------------------------------
@dataclass(frozen=True)
class UpDownState:
    level: int
    streak: int = 0
    last_dir: int = 0  # +1 harder, -1 easier
    reversals: int = 0
    trials: int = 0


def updown(s: UpDownState, correct: bool, lo: int, hi: int, n_down: int = 3) -> UpDownState:
    if correct:
        streak = s.streak + 1
        if streak < n_down:
            return replace(s, streak=streak, trials=s.trials + 1)
        direction, streak = +1, 0
    else:
        direction, streak = -1, 0
    reversals = s.reversals + (1 if s.last_dir and direction != s.last_dir else 0)
    level = max(lo, min(hi, s.level + direction))
    return UpDownState(level=level, streak=streak, last_dir=direction, reversals=reversals, trials=s.trials + 1)


# ---- weighted up-down on SNR -------------------------------------------------------------------------------------
@dataclass(frozen=True)
class SnrState:
    level: float
    session_reversals: int = 0  # step size phase; reset at each session start
    last_dir: int = 0  # -1 harder (SNR down), +1 easier
    trials: int = 0
    reversal_levels: tuple[float, ...] = field(default_factory=tuple)  # all-time, newest last (kept to 12)
    recent_levels: tuple[float, ...] = field(default_factory=tuple)  # last 8 presented levels


def weighted_snr(s: SnrState, proportion: float) -> SnrState:
    prop = max(0.0, min(1.0, proportion))
    down, up = SNR_BIG if s.session_reversals < SNR_BIG_REVERSALS else SNR_SMALL
    delta = up * (1.0 - prop) - down * prop
    direction = 0 if abs(delta) < 1e-12 else (1 if delta > 0 else -1)
    session_reversals, reversal_levels = s.session_reversals, s.reversal_levels
    if direction and s.last_dir and direction != s.last_dir:
        session_reversals += 1
        reversal_levels = (*reversal_levels, s.level)[-12:]
    return SnrState(
        level=_round(max(SNR_LO, min(SNR_HI, s.level + delta))),
        session_reversals=session_reversals,
        last_dir=direction or s.last_dir,
        trials=s.trials + 1,
        reversal_levels=reversal_levels,
        recent_levels=(*s.recent_levels, s.level)[-8:],
    )


def snr_threshold(s: SnrState) -> float | None:
    """Mean of the last 6 reversal levels once there are 4; else mean of the last 8 levels; else unknown."""
    if len(s.reversal_levels) >= 4:
        xs = s.reversal_levels[-6:]
        return _round(sum(xs) / len(xs))
    if len(s.recent_levels) >= 8:
        return _round(sum(s.recent_levels) / len(s.recent_levels))
    return None


def snr_session_start(threshold: float | None, fallback: float, offset_db: float = 0.0) -> float:
    """New sessions start 2 dB easier than the last estimate (plus any effort offset)."""
    base = fallback if threshold is None else threshold + 2.0
    return _round(max(SNR_LO, min(SNR_HI, base + offset_db)))


# ---- TEST_STAIR (ported from the old app, transfer/threshold check) ----------------------------------------------
TEST_STAIR = {"start": 10.0, "big": 4.0, "small": 2.0, "big_trials": 4, "lo": -10.0, "hi": 25.0, "n_test": 20}


def test_next_snr(trials: list[tuple[float, bool | None]], n_practice: int = 0, cfg: dict = TEST_STAIR) -> float:
    """trials: (SNR, correct) in order; ``None`` (exactly half the words) keeps the SNR."""
    snr = float(cfg["start"])
    for k, (level, ok) in enumerate(trials):
        if n_practice:
            step = cfg["big"] if k < n_practice else cfg["small"]
        else:
            step = cfg["big"] if k < cfg["big_trials"] else cfg["small"]
        if ok is None:
            snr = float(level)
            continue
        snr = min(cfg["hi"], max(cfg["lo"], float(level) + (-step if ok else step)))
    return round(snr, 1)


def test_srt(trials: list[tuple[float, bool | None]], n_practice: int = 0, cfg: dict = TEST_STAIR) -> float | None:
    """Threshold = mean SNR of test sentences 5–20 and the would-be 21st. Needs all 20 test sentences."""
    test = list(trials)[n_practice:]
    if len(test) < cfg["n_test"]:
        return None
    xs = [float(s) for s, _ in test[4 : cfg["n_test"]]]
    xs.append(test_next_snr(list(trials)[: n_practice + cfg["n_test"]], n_practice, cfg))
    return round(sum(xs) / len(xs), 1)


# ---- speed ---------------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class SpeedState:
    index: int = 1  # RATES[1] == 1.0
    window: tuple[bool, ...] = field(default_factory=tuple)


def speed(s: SpeedState, correct: bool) -> SpeedState:
    window = (*s.window, bool(correct))[-12:]
    if len(window) == 12 and sum(window) >= 10 and s.index < len(RATES) - 1:
        return SpeedState(index=s.index + 1, window=())
    return SpeedState(index=s.index, window=window)
