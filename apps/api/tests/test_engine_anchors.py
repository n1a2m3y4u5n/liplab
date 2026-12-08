"""Hand-computed values, so the engine vectors are not only checked against themselves."""
from __future__ import annotations

import math

from liplab_api.modules.adaptive.engine import bands, elo, fatigue, ladder, mastery, select, staircase


def test_elo_by_hand() -> None:
    assert math.isclose(elo.predict(0, 0, 1 / 3), 2 / 3)  # c + (1-c)/2
    assert math.isclose(elo.predict(0, 0, 0.5), 0.75)
    assert elo.k_factor(0, 0.8, 0.06, 0.10) == 0.8 and math.isclose(elo.k_factor(10, 0.8, 0.06, 0.10), 0.5)
    assert elo.k_factor(10_000, 0.8, 0.06, 0.10) == 0.10  # floor
    u = elo.update(0.0, 0, 0.0, 0, r=1.0, w=1.0, c=1 / 3)
    # θ += 0.8·(1 − 2/3) = 0.26667; b −= 0.4·(1 − 2/3) = −0.13333
    assert math.isclose(u.theta, 0.8 / 3) and math.isclose(u.b, -0.4 / 3) and (u.n, u.m) == (1, 1)
    u = elo.update(0.0, 0, 0.0, 0, r=1.0, w=0.0, c=1 / 3)
    assert (u.theta, u.b, u.n, u.m) == (0.0, 0.0, 0, 0)  # hint steps never move θ or b
    assert elo.step_weight("RETEST") == 0.5 and elo.step_weight("SOUND_LIPS") == 0.0


def test_selection_by_hand() -> None:
    assert math.isclose(select.pick_score(0.6, 0.8, True, False, False), -0.2 + 0.15)
    assert math.isclose(select.pick_score(0.8, 0.8, False, True, True), 0.10 - 0.20)
    assert select.ranked([("b", 0.0), ("a", 0.0), ("c", 0.1)]) == ["c", "a", "b"]


def test_staircases_by_hand() -> None:
    s = staircase.UpDownState(level=3)
    for ok in (True, True):
        s = staircase.updown(s, ok, 2, 4)
    assert s.level == 3 and s.streak == 2
    s = staircase.updown(s, True, 2, 4)
    assert s.level == 4 and s.streak == 0  # third correct → harder
    s = staircase.updown(s, False, 2, 4)
    assert s.level == 3 and s.reversals == 1
    # Weighted up-down: 1 dB down on a hit, 4 dB up on a miss → 80 % point (Kaernbach 1991: s = up/(up+down)).
    snr = staircase.SnrState(level=10.0)
    snr = staircase.weighted_snr(snr, 1.0)
    assert snr.level == 9.0
    snr = staircase.weighted_snr(snr, 0.0)
    assert snr.level == 13.0
    assert math.isclose(4 / (4 + 1), 0.80)
    assert staircase.weighted_snr(staircase.SnrState(level=12.0), 0.5).level == 13.5  # 4·0.5 − 1·0.5
    assert staircase.snr_session_start(4.5, 10, 0) == 6.5
    assert staircase.weighted_snr(staircase.SnrState(level=-10.0), 1.0).level == -10.0  # clamped


def test_mastery_by_hand() -> None:
    raw, n = mastery.ewma_update(0.0, 0, 1)
    assert math.isclose(raw, 8.0) and math.isclose(mastery.ewma_estimate(raw, n), 100.0)  # bias-corrected
    raw, n = mastery.ewma_update(raw, n, 0)
    # E = 8 + 0.08·(0 − 8) = 7.36; corr = 1 − 0.92² = 0.1536; 7.36/0.1536 = 47.9167
    assert math.isclose(mastery.ewma_estimate(raw, n), 7.36 / 0.1536)
    assert mastery.is_mastered(100 * (1 - 0.92**8), 8, ["f1", "m1"], [], False)
    assert not mastery.is_mastered(100 * (1 - 0.92**8), 8, ["f1"], [], False)


def test_ladder_by_hand() -> None:
    pol = ladder.HintPolicy()
    s = ladder.next_state(ladder.ItemState(), ladder.Event("ANSWER", False), pol)
    assert s.step == "SOUND_TEXT" and s.hinted
    s = ladder.next_state(s, ladder.Event("ANSWER", False), pol, same_viseme=True)
    assert s.step == "REVEAL" and not s.used_lips  # lips cannot separate same-viseme sounds
    assert ladder.hint_mode(59.9, False) == "auto" and ladder.hint_mode(70, False) == "button"
    assert ladder.hint_mode(95, True) == "reveal_only"


def test_fatigue_by_hand() -> None:
    first = [fatigue.FatigueAttempt(1.0, 0.8, 1000, 0)] * 6
    last = [fatigue.FatigueAttempt(0.0, 0.8, 1600, 2)] * 6
    f = fatigue.fatigue(first + last, 700, 600)
    # drop: mean(0 − 0.8) = −0.8 < −0.2; slow: 1600 > 1.5·1000; replay: 2 ≥ 2·0.5; long: 700 > 600 → F = 5
    assert (f.drop, f.slow, f.replay, f.long, f.score, f.suggest_stop) == (True, True, True, True, 5, True)


def test_bands_by_hand() -> None:
    def p(comm, self_rating=None, detected=None, disc=None, words=None):
        return {"comm": comm, "selfRating": self_rating, "check": {"detected": detected, "discrimination": disc, "words": words}}

    assert bands.estimate_band(p("sign")) == 0
    assert bands.estimate_band(p("speech")) == 2  # no self rating, no check
    assert bands.estimate_band(p("speech", 5)) == 4 and bands.estimate_band(p("speech", 1)) == 1
    assert bands.estimate_band(p("speech", 5, 6, 0.9, 0.7)) == 3
    assert bands.estimate_band(p("speech", 3, 6, 0.9, 0.9)) == 2  # never above the self-report prior
    assert bands.band_start(None) == bands.BAND_START[bands.DEFAULT_BAND]
    assert bands.BAND_START[0]["task"] == "ax" and bands.BAND_START[4]["noise"] == "on"

def test_hold_step_by_hand() -> None:
    assert mastery.hold_step(False, 0, False) == (False, 0)
    h = mastery.hold_step(False, 0, True)
    assert h == (True, 0)
    h = mastery.hold_step(*h, False)
    assert h == (True, 1)  # one weak session: still familiar, shaky
    assert mastery.hold_step(*h, True) == (True, 0)
    assert mastery.hold_step(*h, False) == (False, 0)  # DROP_AFTER = 2 in a row
