"""The simulator on synthetic signals (no clips, no model): normal hearing is near-transparent, a loss removes what is
below threshold, and the output is deterministic for a seed."""
import numpy as np
import pytest
import torch

from hlsim import SR, Simulator


def tone_burst(f: float, dur: float = 0.6) -> np.ndarray:
    t = np.arange(int(SR * dur)) / SR
    env = np.minimum(1, np.minimum(t, dur - t) / 0.05)
    return (0.1 * np.sin(2 * np.pi * f * t) * env).astype(np.float32)


def band_power(y: np.ndarray, lo: float, hi: float) -> float:
    Y = np.abs(np.fft.rfft(y)) ** 2
    f = np.fft.rfftfreq(len(y), 1 / SR)
    return float(Y[(f >= lo) & (f < hi)].sum())


@pytest.fixture(scope="module")
def sim():
    return Simulator(device="cpu")


def test_normal_hearing_is_near_transparent(sim):
    y = tone_burst(1000) + tone_burst(4000)
    tabs = sim.tables([np.zeros(8)])
    out = sim.run(y, tabs, [(0, 65.0)], seed=1)[0].numpy()
    for lo, hi in ((900, 1100), (3800, 4200)):
        assert 10 * np.log10(band_power(out, lo, hi) / band_power(y, lo, hi)) == pytest.approx(0.0, abs=1.0)


def test_high_frequency_loss_removes_the_high_tone_only(sim):
    y = tone_burst(1000) + tone_burst(4000)
    tabs = sim.tables([np.zeros(8), np.array([10, 10, 15, 50, 80, 90, 95, 100.0])])
    out = sim.run(y, tabs, [(0, 65.0), (1, 65.0)], seed=1).numpy()
    lo_drop = 10 * np.log10(band_power(out[1], 900, 1100) / band_power(out[0], 900, 1100))
    hi_drop = 10 * np.log10(band_power(out[1], 3800, 4200) / band_power(out[0], 3800, 4200))
    # a 15 dB HL threshold at 1 kHz costs a little level (recruitment: softer at mid levels), 80–90 dB HL at 4 kHz
    # pushes the tone under the threshold noise
    assert lo_drop > -10.0
    assert hi_drop < -25.0
    assert lo_drop - hi_drop > 15.0


def test_seeded(sim):
    y = tone_burst(2000)
    tabs = sim.tables([np.full(8, 40.0)])
    a = sim.run(y, tabs, [(0, 70.0)], seed=7)
    b = sim.run(y, tabs, [(0, 70.0)], seed=7)
    assert torch.equal(a, b)
