"""05 §5.8 simulation check (confirmation seed 1): the weighted up-down SNR staircase holds the learner near 80 %.

Virtual listener: P(correct at x dB) = c + (1 − c) / (1 + e^(−4s(x − T))), c = 1/3 (3 choices), slopes s ∈ {0.06, 0.10, 0.16}/dB.
Sessions start 2 dB easier than the last estimate (§5.2), so the start is SNR80 + 2 dB. Criterion: mean true P(correct)
over trials 11–30 is 0.80 ± 0.03. (A first session that starts 10 dB too easy needs more than 30 trials; see README.)
"""
from __future__ import annotations

import math
import random

import pytest

from liplab_api.modules.adaptive.engine import staircase

C = 1 / 3


def snr80(t: float, s: float) -> float:
    q = (0.8 - C) / (1 - C)
    return t + math.log(q / (1 - q)) / (4 * s)


@pytest.mark.parametrize("slope", [0.06, 0.10, 0.16])
def test_weighted_updown_holds_80_percent(slope: float) -> None:
    rng = random.Random(1)
    ps: list[float] = []
    for _ in range(1000):
        t = rng.uniform(-5, 15)
        st = staircase.SnrState(level=snr80(t, slope) + 2.0)
        for i in range(30):
            p = C + (1 - C) / (1 + math.exp(-4 * slope * (st.level - t)))
            if i >= 10:
                ps.append(p)
            st = staircase.weighted_snr(st, 1.0 if rng.random() < p else 0.0)
    mean = sum(ps) / len(ps)
    assert 0.77 <= mean <= 0.83, mean
