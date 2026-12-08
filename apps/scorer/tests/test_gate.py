"""Release-gate harness (apps/scorer/gate): metrics against known answers, the cluster bootstrap, the leak-proof
calibration split, the table format the scorer loads, and the one-command run on synthetic data."""
import json

import numpy as np
import pytest

from conftest import FakeEngine, speech_like, wav_bytes
from gate import calibrate, metrics, prereg, run_gate, synth
from gate.manifest import ManifestError, expand_mismatch, read_manifest, scorable_tokens
from gate.scores import ScorerUnavailable, read_token
from liplab_scorer import calibration as C
from liplab_scorer import jamo, server, service


# ------------------------------------------------------------------------------------------------ AUC
def test_auc_separable_reversed_and_inseparable():
    assert metrics.auc([5, 6, 7], [1, 2, 3]) == 1.0
    assert metrics.auc([1, 2, 3], [5, 6, 7]) == 0.0
    assert metrics.auc([4, 4, 4], [4, 4]) == 0.5           # all ties
    rng = np.random.default_rng(0)
    x = rng.normal(size=20000)
    assert metrics.auc(x[:10000], x[10000:]) == pytest.approx(0.5, abs=0.01)  # same distribution
    assert metrics.auc([3, 4], [1, 3]) == pytest.approx(3.5 / 4)            # hand count: 1 + ½ + 1 + 1
    assert metrics.auc([0.0, -np.inf], [-np.inf]) == pytest.approx(0.75)    # abstain = lowest, tie with abstain
    assert np.isnan(metrics.auc([], [1.0]))


def test_auc_binormal_matches_theory():
    """Equal-variance binormal with d' = 1: AUC = Φ(d'/√2) = 0.7602."""
    rng = np.random.default_rng(1)
    assert metrics.auc(rng.normal(1, 1, 40000), rng.normal(0, 1, 40000)) == pytest.approx(0.7602, abs=0.006)


def _clustered(n_spk: int, per: int, sd_spk: float, seed: int):
    """Each speaker has their own separability d_s (some readings are harder to score than others)."""
    rng = np.random.default_rng(seed)
    spk, val, pos = [], [], []
    for s in range(n_spk):
        d = 1.5 + rng.normal(0, sd_spk)
        for _ in range(per):
            spk += [f"s{s}", f"s{s}"]
            val += [d + rng.normal(), rng.normal()]
            pos += [True, False]
    return spk, val, pos


def _clustered_rates(n_spk: int, per: int, seed: int):
    rng = np.random.default_rng(seed)
    spk, hit = [], []
    for s in range(n_spk):
        p = rng.beta(2, 8)
        spk += [f"s{s}"] * per
        hit += list(rng.random(per) < p)
    return spk, hit


def test_fast_cluster_auc_equals_resampling_the_rows():
    """The W-matrix shortcut must give exactly the AUC of each replicate's resampled clips."""
    spk, val, pos = _clustered(8, 5, 1.0, 2)
    rs = metrics.Resampler(spk, B=60, seed=3)
    fast = metrics.auc_ci(val, pos, spk, rs)
    v, p = np.array(val), np.array(pos)
    slow = metrics.rows_ci(lambda idx: metrics.auc(v[idx][p[idx]], v[idx][~p[idx]]), len(val), spk, rs)
    assert fast.value == pytest.approx(metrics.auc(v[p], v[~p]))
    assert (fast.lo, fast.hi) == pytest.approx((slow.lo, slow.hi))


def test_cluster_interval_widens_with_fewer_speakers():
    """Same number of clips, fewer speakers → wider intervals (averaged over seeds: a single draw is noisy).
    Rates: ~1/√speakers, so 10 vs 40 speakers ≈ 2×. AUC: bounded above, so less, but clearly wider."""
    w = []
    for seed in range(6):
        s50, v50, p50 = _clustered(50, 8, 1.0, seed)
        s10, v10, p10 = _clustered(10, 40, 1.0, seed)
        naive = [f"c{i // 2}" for i in range(len(s10))]  # every clip pair its own 'speaker' = the naive bootstrap
        r40, h40 = _clustered_rates(40, 30, seed)
        r10, h10 = _clustered_rates(10, 120, seed)
        ests = [metrics.auc_ci(v50, p50, s50, metrics.Resampler(s50, B=400)),
                metrics.auc_ci(v10, p10, s10, metrics.Resampler(s10, B=400)),
                metrics.auc_ci(v10, p10, naive, metrics.Resampler(naive, B=400)),
                metrics.rate_ci(h40, r40, metrics.Resampler(r40, B=400)),
                metrics.rate_ci(h10, r10, metrics.Resampler(r10, B=400))]
        w.append([e.hi - e.lo for e in ests])
    w = np.array(w)
    auc50, auc10, naive10, rate40, rate10 = w.mean(0)
    assert auc10 > 1.25 * auc50 and rate10 > 1.6 * rate40
    assert (w[:, 2] < w[:, 1]).all()  # ignoring the speakers understates the uncertainty, every time


def test_stratified_resampler_keeps_group_sizes():
    spk = [f"g{i}" for i in range(6)] + [f"h{i}" for i in range(4)]
    rs = metrics.Resampler(spk, {s: s[0] for s in spk}, B=200, seed=5)
    idx = {s: i for i, s in enumerate(rs.speakers)}
    g = [idx[s] for s in spk if s[0] == "g"]
    assert (rs.M[:, g].sum(1) == 6).all() and (rs.M.sum(1) == 10).all()


# ------------------------------------------------------------------------------------------------ ECE
def test_ece_known_values():
    p = np.linspace(0.01, 0.99, 1000)
    assert metrics.ece(p, p) == pytest.approx(0.0, abs=1e-12)               # outcome equals prediction
    rng = np.random.default_rng(6)
    y = (rng.random(p.size * 50) < np.tile(p, 50)).astype(float)
    assert metrics.ece(np.tile(p, 50), y) < 0.01                             # calibrated Bernoulli, n = 50 000
    over = metrics.ece(np.full(20000, 0.9), (rng.random(20000) < 0.5).astype(float))
    assert over == pytest.approx(0.4, abs=0.02)                              # says 90 %, right half the time
    assert metrics.ece([0.2, 0.8], [0, 1], bins=10) == pytest.approx(0.2)    # 2 bins of one: |0−.2|, |1−.8|


# ------------------------------------------------------------------------------------------------ ICC / kappa
SHROUT_FLEISS = np.array([[9, 2, 5, 8], [6, 1, 3, 2], [8, 4, 6, 8], [7, 1, 2, 6], [10, 5, 6, 9], [6, 2, 4, 7]], float)


def test_icc_shrout_fleiss_1979_table():
    """Shrout & Fleiss (1979) Table 4: ICC(2,1) = .29, ICC(2,4) = .62."""
    i21, i2k = metrics.icc(SHROUT_FLEISS)
    assert round(i21, 2) == 0.29 and round(i2k, 2) == 0.62
    x = np.array([[1, 1], [3, 3], [7, 7.0]])
    assert metrics.icc(x) == pytest.approx((1.0, 1.0))
    shifted = np.c_[x[:, 0], x[:, 0] + 2]   # consistent but not in absolute agreement → below 1
    assert metrics.icc(shifted)[0] < 0.9


def test_weighted_kappa_known_values():
    # Cohen's kappa textbook 2×2 (yes/yes 20, yes/no 5, no/yes 10, no/no 15): po .70, pe .50 → .40
    a = [1] * 20 + [1] * 5 + [0] * 10 + [0] * 15
    b = [1] * 20 + [0] * 5 + [1] * 10 + [0] * 15
    assert metrics.weighted_kappa(a, b, categories=(0, 1)) == pytest.approx(0.4)
    # 3×3 by hand, linear weights: Σw·O = 4, Σw·E = 11.8 (N = 30) → 1 − 4/11.8 = 39/59
    obs = [[10, 2, 0], [3, 8, 1], [0, 2, 4]]
    a, b = zip(*[(i, j) for i in range(3) for j in range(3) for _ in range(obs[i][j])])
    assert metrics.weighted_kappa(a, b, weights="linear") == pytest.approx(39 / 59)
    # quadratic weighted kappa equals Lin's concordance correlation with population moments (exact identity)
    rng = np.random.default_rng(7)
    x = rng.integers(0, 3, 500)
    y = np.clip(x + rng.integers(-1, 2, 500), 0, 2)
    ccc = 2 * np.cov(x, y, bias=True)[0, 1] / (x.var() + y.var() + (x.mean() - y.mean()) ** 2)
    assert metrics.weighted_kappa(x, y, weights="quadratic") == pytest.approx(ccc)
    assert metrics.weighted_kappa([0, 1, 2], [0, 1, 2]) == 1.0


def test_judge_uses_the_registered_end_of_the_interval():
    e = metrics.Estimate(0.95, 0.91, 0.97, 100, 30)
    assert metrics.judge(">=", 0.92, e) == "fail" and metrics.judge(">=", 0.90, e) == "pass"
    assert metrics.judge("<=", 0.97, e) == "pass" and metrics.judge("<=", 0.96, e) == "fail"
    d = metrics.Estimate(0.02, -0.05, 0.11, 100, 30)
    assert metrics.judge("within", 0.10, d) == "fail" and metrics.judge("within", 0.12, d) == "pass"
    assert metrics.judge(">=", 0.5, metrics.Estimate(0.6, float("nan"), float("nan"), 1, 1)) == "undetermined"


def test_median_abs_error():
    assert metrics.median_abs_error([10, 20, 35], [12, 20, 20]) == 2.0


# ------------------------------------------------------------------------------------------------ calibration
def _small_set(seed=3, n_general=12, n_hi=8):
    rows, scores, machine = synth.generate(n_general=n_general, n_hi=n_hi, quiet=10, noisy=5, sound_labelled=4,
                                           seed=seed, pair_speakers=(0, 0), vot_speakers=0)
    return rows, scores, machine


def test_split_is_speaker_disjoint_stratified_and_seeded():
    rows, _, _ = _small_set()
    a, b = calibrate.make_split(rows), calibrate.make_split(rows)
    assert a == b and not set(a["calibration"]) & set(a["test"])
    cal_groups = [s[0] for s in a["calibration"]]
    assert cal_groups.count("g") == round(12 * prereg.CAL_FRACTION)
    assert calibrate.make_split(rows, seed=1) != a


def test_calibrate_refuses_a_leaking_split_and_writes_nothing(tmp_path):
    rows, scores, machine = _small_set()
    split = calibrate.make_split(rows)
    leak = {**split, "test": split["test"] + [split["calibration"][0].upper() + " "]}  # same speaker, other spelling
    with pytest.raises(calibrate.LeakError):
        calibrate.fit(rows, scores, leak)
    missing = {**split, "test": split["test"][1:]}
    with pytest.raises(calibrate.LeakError):
        calibrate.fit(rows, scores, missing)
    # the CLI: manifest + cache on disk, leaking split → exit 2, no table
    synth.write(tmp_path / "d", rows, scores, machine)
    (tmp_path / "leak.json").write_text(json.dumps(leak), encoding="utf-8")
    out = tmp_path / "cal.json"
    code = calibrate.main(["--manifest", str(tmp_path / "d" / "manifest.csv"), "--scores", str(tmp_path / "d" / "scores.jsonl"),
                           "--split", str(tmp_path / "leak.json"), "--out", str(out)])
    assert code == 2 and not out.exists()


def test_calibrated_table_round_trips_into_the_scorer(tmp_path):
    rows, scores, _ = _small_set()
    split = calibrate.make_split(rows)
    table, report = calibrate.fit(rows, scores, split, B=200)
    assert table.fitted and table.low == prereg.BAND_LOW and table.high == prereg.BAND_HIGH
    assert report["eceAfter"]["value"] < report["eceBefore"]["value"]
    path = tmp_path / "calibration.json"
    calibrate.write_table(table, report, path)
    loaded = C.load_table(path)
    assert loaded == table and [loaded(x) for x in (0, 40, 65, 99)] == [table(x) for x in (0, 40, 65, 99)]
    # the scorer service uses it when handed the table (LIPLAB_SCORER_CALIBRATION in production)
    text = "물 좀 주세요."
    pool = service.Pool(FakeEngine(jamo.text_to_tokens(text)), workers=1, queue=1, table=loaded)
    r = pool.submit(wav_bytes(speech_like()), text)
    pool.close()
    assert r["calibration"] == table.version and r["therapist"]["calibrated"] is True
    assert 0 <= r["therapist"]["calibratedValue"] <= 1
    assert server.Config.from_env({"LIPLAB_SCORER_TOKEN": "x" * 40, "LIPLAB_SCORER_CALIBRATION": str(path)}).calibration == path
    assert server.Config.from_env({"LIPLAB_SCORER_TOKEN": "x" * 40}).calibration is None


def test_table_loader_refuses_foreign_files(tmp_path):
    d = C.table_to_dict(C.PLACEHOLDER, "display")
    for bad in ({**d, "format": "other/1"}, {**d, "inputScale": "display-2025-01-01"}, {**d, "points": [[0, 1], [1, 0]]}):
        p = tmp_path / "t.json"
        p.write_text(json.dumps(bad), encoding="utf-8")
        with pytest.raises(ValueError):
            C.load_table(p)


# ------------------------------------------------------------------------------------------------ manifest
HEADER = "file,speaker_id,group,onset,device,condition,target_text,read_text_matches,sounds_r1\n"


def test_manifest_reads_and_reports_every_problem(tmp_path):
    n = len(scorable_tokens("물 좀 주세요."))
    good = HEADER + f"a.wav,S01,general,,iphone-se3,quiet,물 좀 주세요.,true,{' '.join(['0'] * n)}\n" \
                    "b.wav,s01 ,general,,iphone-se3,noise,안녕하세요.,false,\n"
    p = tmp_path / "m.csv"
    p.write_text("﻿" + good, encoding="utf-8")
    rows = read_manifest(p)
    assert [r.speaker for r in rows] == ["s01", "s01"] and rows[0].sounds[0] == [0] * n and rows[1].matches is False
    bad = HEADER + "a.wav,S01,deaf,,x,quiet,물 좀 주세요.,maybe,0 0\n" + "c.wav,S02,ci,,x,loud,안녕,true,\n"
    p.write_text(bad, encoding="utf-8")
    with pytest.raises(ManifestError) as e:
        read_manifest(p)
    text = "\n".join(e.value.problems)
    for needle in ("group 'deaf'", "true/false", "sound labels for", "onset must be pre/post", "condition 'loud'"):
        assert needle in text


def test_mismatch_pairs_are_deterministic_and_unlabelled():
    rows, _, _ = _small_set()
    recorded = [r for r in rows if not r.synthetic_pair]
    a, b = expand_mismatch(recorded), expand_mismatch(recorded)
    extra = a[len(recorded):]
    assert [(r.file, r.text) for r in extra] == [(r.file, r.text) for r in b[len(recorded):]]
    assert all(not r.matches and r.accept == (None, None) and r.text for r in extra)
    n_src = sum(r.task == "sentence" and r.matches for r in recorded)
    assert len(extra) == prereg.MISMATCH_PER_RECORDING * n_src


def test_token_is_read_but_never_needed_in_output(tmp_path):
    f = tmp_path / "tok"
    f.write_text("secret-value-123", encoding="ascii")
    assert read_token({"LIPLAB_SCORER_TOKEN": "  env-wins  ", "LIPLAB_SCORER_TOKEN_FILE": str(f)}) == "env-wins"
    assert read_token({"LIPLAB_SCORER_TOKEN_FILE": str(f)}) == "secret-value-123"
    with pytest.raises(ScorerUnavailable) as e:
        read_token({"LIPLAB_SCORER_TOKEN_FILE": str(tmp_path / "none")})
    assert "secret" not in str(e.value)


# ------------------------------------------------------------------------------------------------ one command
def test_run_gate_end_to_end_on_synthetic_data(tmp_path, capsys):
    rows, scores, machine = synth.generate(seed=11)
    synth.write(tmp_path / "d", rows, scores, machine)
    args = ["--manifest", str(tmp_path / "d" / "manifest.csv"), "--scores", str(tmp_path / "d" / "scores.jsonl"),
            "--machine", str(tmp_path / "d" / "machine.jsonl"), "--out", str(tmp_path / "run"), "--bootstrap", "300"]
    assert run_gate.main(args) == 2                      # synthetic rows without --dry-run: refused
    assert not (tmp_path / "run" / "verdict.json").exists()
    assert run_gate.main(args + ["--dry-run"]) == 0
    v = json.loads((tmp_path / "run" / "verdict.json").read_text(encoding="utf-8"))
    assert v["dryRun"] and v["label"] == run_gate.DRY and [r["id"] for r in v["rows"]] == ["sentence", "chips", "pair", "airflow"]
    sent = {c["id"]: c for c in v["rows"][0]["criteria"]}
    assert sent["S1"]["verdict"] == "pass" and sent["S1"]["estimate"]["nSpeakers"] == 50
    assert sent["S5"]["population"].startswith("시험 화자")
    assert v["rows"][3]["verdict"] == "undetermined"      # usefulness (human) not entered
    assert v["calibration"]["version"].startswith("slp-isotonic-")
    assert C.load_table(tmp_path / "run" / "calibration.json").fitted
    report = (tmp_path / "run" / "report.md").read_text(encoding="utf-8")
    assert report.count(run_gate.DRY) >= 2 and "판정" in report
    assert "AI 발음 평가" not in report and "정확도" not in report


def test_short_sample_is_undetermined_not_pass():
    rows, scores, machine = synth.generate(n_general=10, n_hi=4, quiet=8, noisy=4, seed=12, pair_speakers=(0, 0),
                                           vot_speakers=0)
    result, _, _ = run_gate.evaluate(rows, scores, machine, B=200)
    sent = {c["id"]: c for c in result["rows"][0]["criteria"]}
    assert sent["D0"]["verdict"] == "undetermined"
    assert sent["S1"]["verdict"] == "undetermined" and "표본 부족" in sent["S1"]["reason"]
    assert result["rows"][0]["appSetting"]  # fallback stays on


def test_inseparable_scores_fail_the_auc_gate():
    rows, scores, machine = synth.generate(seed=13, pair_speakers=(0, 0), vot_speakers=0)
    rng = np.random.default_rng(0)
    for s in scores.values():  # destroy the signal: every row gets the same score distribution
        s["status"], s["display"] = "scored", float(rng.uniform(30, 90))
        s.pop("abstain", None)
    result, _, _ = run_gate.evaluate(rows, scores, machine, B=300)
    s1 = next(c for c in result["rows"][0]["criteria"] if c["id"] == "S1")
    assert s1["verdict"] == "fail" and abs(s1["estimate"]["value"] - 0.5) < 0.03
    assert result["rows"][0]["verdict"] == "fail"
