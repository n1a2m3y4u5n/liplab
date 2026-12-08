import numpy as np
import pytest

import archetypes
import sii
from baseline import Listener, contrast_keys, from_octaves
from cues import PROFILES


def test_sii_tables_reproduce_the_standards_overall_levels():
    assert sii.IMPORTANCE.sum() == pytest.approx(1.0, abs=1e-9)
    for e, stated in sii.STATED_OVERALL.items():
        assert sii.overall_level(e) == pytest.approx(stated, abs=0.06)


def test_sii_is_one_for_normal_and_zero_for_profound():
    assert sii.sii(np.zeros(18)) == pytest.approx(1.0)
    assert sii.sii(np.full(18, 90.0)) == pytest.approx(0.0)


def test_cue_profiles_are_distributions():
    for k, (c, lev) in PROFILES.items():
        assert c.sum() == pytest.approx(1.0), k
        assert (c >= 0).all(), k
        assert np.isfinite(lev).all(), k


def test_band_thresholds_interpolate_and_extrapolate_flat():
    t = sii.band_thresholds([(250.0, 10.0), (1000.0, 30.0), (8000.0, 70.0)])
    assert t[0] == 10.0 and t[-1] == 70.0
    assert t[list(sii.FREQS).index(500)] == pytest.approx(20.0)


def test_unusable_audiograms():
    assert Listener.from_points([{"hz": 500, "left": 40}, {"hz": 4000, "left": 60}]) is None
    assert Listener.from_points([{"hz": 2000, "left": 40}, {"hz": 4000, "left": 60}, {"hz": 8000, "left": 60}]) is None
    assert Listener.from_points([{"hz": 500, "left": 40}, {"hz": 1000, "right": 50}, {"hz": 4000, "left": 70, "right": 60}]) is not None


def test_monotone_in_every_threshold():
    rng = np.random.default_rng(1)
    sets = [["사", "자", "차"], ["오", "우"], ["산", "살", "삼", "상"], ["배", "배추"], ["바", "파"]]
    for _ in range(150):
        base = rng.integers(-2, 22, 8) * 5.0
        k = rng.integers(0, 8)
        worse = base.copy()
        worse[k] = min(120, worse[k] + 5 * rng.integers(1, 4))
        a, b = from_octaves(list(base)), from_octaves(list(worse))
        for key in PROFILES:
            assert b.phoneme(key) >= a.phoneme(key) - 1e-12
        for s in sets:
            assert b.contrast(s) >= a.contrast(s) - 1e-12


def test_literature_shapes():
    get = {n: from_octaves(list(t)) for _, n, t in archetypes.named()}
    steep, rev = get["steep-2"], get["reverse-moderate"]
    inits = [k for k in PROFILES if k.startswith("o:")]
    hard = ["o:ㅅ", "o:ㅆ", "o:ㅊ", "o:ㅎ", "o:ㅍ", "o:ㅌ"]
    assert np.mean([steep.phoneme(k) for k in hard]) > np.mean([steep.phoneme(k) for k in inits if k not in hard])
    assert max(inits, key=steep.phoneme) == "o:ㅅ"
    assert rev.phoneme("n:ㅗ") > rev.phoneme("o:ㅅ") and rev.phoneme("o:ㅁ") > rev.phoneme("o:ㅅ")


def test_contrast_keys():
    assert contrast_keys(["사", "자", "차"]) == ("pos", ["o:ㅅ", "o:ㅈ", "o:ㅊ"])
    assert contrast_keys(["아", "이", "우"]) == ("pos", ["n:ㅏ", "n:ㅣ", "n:ㅜ"])
    assert contrast_keys(["산", "상"]) == ("pos", ["c:ㄴ", "c:ㅇ"])
    assert contrast_keys(["배", "배추"]) == ("count", [None, "n:ㅜ"])
    assert contrast_keys(["가", "가"]) is None
