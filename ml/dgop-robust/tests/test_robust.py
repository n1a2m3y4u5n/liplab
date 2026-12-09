"""Checks that need no model and no corpus: the perturbations do what the conditions table says, and the
statistics match brute force. Run: ml/.venv/Scripts/python.exe -I -m pytest ml/dgop-robust/tests (from the repo root)."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.normpath(os.path.join(HERE, "..")))
sys.path.insert(0, os.path.normpath(os.path.join(HERE, "..", "..", "..", "apps", "scorer", "src")))

import numpy as np  # noqa: E402
import pytest  # noqa: E402

from robust import perturb, segments, stats  # noqa: E402

SR = 16000


def _words(seconds=1.5, seed=0):
    rng = np.random.default_rng(seed)
    t = np.arange(int(seconds * SR)) / SR
    env = 0.5 * (1 - np.cos(2 * np.pi * t / seconds))
    y = env * (np.sin(2 * np.pi * 180 * t) + 0.5 * np.sin(2 * np.pi * 900 * t) + 0.05 * rng.standard_normal(len(t)))
    return (0.3 * y / np.abs(y).max()).astype(np.float32)


def _talkers():
    return [_words(3.0, s) for s in range(1, 5)]


def test_same_length_conditions_keep_length_and_level():
    w = _words()
    clean = perturb.make_take(w, "clean", 7, _talkers())
    assert clean.dtype == np.float32
    for c in perturb.SAME_LENGTH:
        y = perturb.make_take(w, c, 7, _talkers())
        assert len(y) == len(clean), c
        assert np.all(np.abs(y) <= 1.0)
        # 16-bit grid
        assert np.allclose(np.round(y * 32768.0), y * 32768.0), c


def test_tempo_changes_length():
    w = _words()
    clean = perturb.make_take(w, "clean", 1)
    slow = perturb.make_take(w, "tempo085", 1)
    fast = perturb.make_take(w, "tempo120", 1)
    assert len(slow) > len(clean) > len(fast)


def test_add_noise_hits_the_snr():
    rng = np.random.default_rng(3)
    y = _words(2.0)
    n = perturb.colored_noise(len(y), rng, 1.0)
    lvl = perturb.active_rms(y)
    for snr in (10.0, 20.0):
        z = perturb.add_noise(y, n, snr, lvl)
        noise = z - y
        got = 20 * np.log10(lvl / np.sqrt(np.mean(noise**2)))
        assert abs(got - snr) < 0.5


def test_takes_are_deterministic():
    w = _words()
    a = perturb.make_take(w, "babble15", segments.seed_of("take", "x", "babble15"), _talkers())
    b = perturb.make_take(w, "babble15", segments.seed_of("take", "x", "babble15"), _talkers())
    assert np.array_equal(a, b)


def test_weighted_auc_matches_brute_force():
    rng = np.random.default_rng(0)
    pos = np.round(rng.normal(1, 1, 60), 1)
    neg = np.round(rng.normal(0, 1, 70), 1)
    wp = rng.integers(0, 3, 60).astype(float)
    wn = rng.integers(0, 3, 70).astype(float)
    num = sum(a * b * ((p > q) + 0.5 * (p == q)) for p, a in zip(pos, wp) for q, b in zip(neg, wn))
    assert stats._auc(pos, wp, neg, wn) == pytest.approx(num / (wp.sum() * wn.sum()))


def _row(item, spk, cond, d, subs=(), mm=()):
    c = {"st": "scored", "d": d} if d is not None else {"st": "abstain", "why": "mismatch"}
    return {"item": item, "spk": spk, "set": "zeroth-test", "cond": cond, "c": c,
            "s": [dict(st="scored", d=x, v=v, v0=v0) for x, v, v0 in subs], "m": [{"st": "scored", "d": x} for x in mm]}


def test_metrics_definitions():
    rows = {
        ("a", "clean"): _row("a", "s1", "clean", 80, subs=[(70, 0.1, 0.9)], mm=[30]),
        ("b", "clean"): _row("b", "s2", "clean", 45, subs=[(40, 0.0, 0.2)], mm=[70]),
        ("c", "clean"): _row("c", "s2", "clean", None, mm=[20]),
        ("c", "babble10"): {**_row("c", "s2", "babble10", None), "c": {"st": "abstain", "why": "low_snr"}},
    }
    keys = sorted(rows)
    conds = ["clean", "babble10"]
    A = stats.Arrays(rows, keys, conds, {"s1": 0, "s2": 1})
    m = stats.metrics(A, np.ones(A.n), conds)
    assert m["fail:clean"] == pytest.approx(2 / 3)  # b low, c content abstain
    assert m["nothigh:clean"] == pytest.approx(2 / 3)
    assert np.isnan(m["fail:babble10"])  # signal abstains leave numerator and denominator
    assert m["subAUC:clean"] == pytest.approx(1.0)
    assert m["subValue:clean"] == pytest.approx(0.05)
    assert m["subDrop:clean"] == pytest.approx(7.5)  # (80-70 + 45-40) / 2
    assert m["mmHigh:clean"] == pytest.approx(1 / 3)


def test_fake_quant_matches_the_int8_export():
    import torch
    from torch import nn

    from liplab_scorer import model as dmodel
    from robust import train

    torch.manual_seed(0)
    lin = nn.Linear(16, 8)
    x = torch.randn(4, 16)
    ref = dmodel.Int8Linear(lin)(x)  # what the product computes
    fq = nn.Linear(16, 8)
    fq.load_state_dict(lin.state_dict())
    fq.__class__ = train.FakeQuantLinear
    assert torch.allclose(fq(x), ref, atol=1e-6)
    # gradient reaches the fp32 weight (straight-through)
    fq(x).sum().backward()
    assert fq.weight.grad is not None and fq.weight.grad.abs().sum() > 0
