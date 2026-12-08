"""Validation and the compact machine-listener predictor.

    ml/.venv/Scripts/python ml/audibility/fit.py

Reads out/listener_units.npz (+ conditions) from run_listener.py and writes:
- out/validation.json   every number the model card quotes
- out/validation.md     the same as Korean tables (pasted into docs/03-ml/audibility-model-card.md)
- out/fit_coefficients.json   the compact predictor (clip-derived: validation/calibration only, NOT shipped)

Machine 'retention' of a unit (phoneme or contrast set) for audiogram a = mean over the four presentation levels of
clip((p − chance) / (p_normal − chance), 0, 1), where p = mean posterior of the right answer and p_normal the same
for the normal-hearing audiogram at that level. Machine difficulty = 1 − retention: the share of what the machine
listener could tell with normal hearing that this hearing loss takes away. Units the machine cannot tell even with
normal hearing (p_normal − chance < 0.15) or with < 6 items carry no information and are dropped (listed).
"""
from __future__ import annotations

import json
from itertools import combinations
from pathlib import Path

import numpy as np
import torch

import ladder
import sii
from baseline import Listener
from cues import PROFILES

OUT = Path(__file__).resolve().parent / "out"
RNG = np.random.default_rng(20261209)
N_BOOT = 1000
HARD_HF = ["o:ㅅ", "o:ㅆ", "o:ㅊ", "o:ㅎ", "o:ㅍ", "o:ㅌ"]


def spearman(a: np.ndarray, b: np.ndarray) -> float:
    ra = np.argsort(np.argsort(a, kind="stable"), kind="stable").astype(float)
    rb = np.argsort(np.argsort(b, kind="stable"), kind="stable").astype(float)
    if ra.std() == 0 or rb.std() == 0:
        return float("nan")
    return float(np.corrcoef(ra, rb)[0, 1])


def ci(vals: np.ndarray) -> list[float]:
    v = np.asarray(vals)[~np.isnan(vals)]
    return [round(float(np.percentile(v, 2.5)), 3), round(float(np.percentile(v, 97.5)), 3)] if len(v) else [None, None]


def load():
    meta = json.loads((OUT / "listener_conditions.json").read_text(encoding="utf-8"))
    z = np.load(OUT / "listener_units.npz")
    auds = meta["audiograms"]
    levels = list(meta["levels"].values())
    conds = meta["conditions"]
    A, Lv = len(auds), len(levels)
    cidx = np.zeros((A, Lv), dtype=int)
    for i, (a, lev) in enumerate(conds):
        cidx[a, levels.index(lev)] = i
    return meta, z, auds, cidx


def retention(sum_p: np.ndarray, n: np.ndarray, chance: np.ndarray, cidx: np.ndarray, normal: int):
    """sum_p, n: (C, U) → retention (A, U), p (A, L, U), p_normal (L, U)"""
    with np.errstate(invalid="ignore", divide="ignore"):
        p = sum_p / n
    pa = p[cidx]  # (A, L, U)
    pn = pa[normal]  # (L, U)
    r = np.clip((pa - chance) / (pn - chance), 0, 1).mean(axis=1)
    return r, pa, pn


def bias_free_initials(z, tokens: list[str], cidx: np.ndarray, normal: int):
    """Initials only: sensitivity = P(say k | k) − mean P(say k | other initial), per condition, then retention as
    above (normalised by the normal-hearing value, clipped, mean over levels). → difficulty (A, U), keys."""
    import stimuli

    members = stimuli.CLASS["o"]
    tis = [tokens.index(m) for m in members]
    n = z["id_acc"][:, tis, 2]
    P = z["conf"][:, tis, : len(members)] / np.maximum(n[..., None], 1)  # (C, stimulus, response)
    keys, S = [], []
    for a, m in enumerate(members):
        if m not in PROFILES or n[0, a] < 6:
            continue
        others = [b for b in range(len(members)) if b != a and n[0, b] >= 6]
        keys.append(m)
        S.append(P[:, a, a] - P[:, others, a].mean(1))
    Sa = np.array(S).T[cidx]  # (A, L, U)
    Sn = Sa[normal]
    ok = Sn.mean(0) >= 0.15
    with np.errstate(invalid="ignore", divide="ignore"):
        r = np.nan_to_num(np.clip(Sa / np.where(Sn > 0, Sn, np.nan), 0, 1)).mean(1)
    return 1 - r[:, ok], [k for k, o in zip(keys, ok) if o]


def fit_logistic(X: np.ndarray, Y: np.ndarray, monotone: bool = True, l2: float = 1e-3, steps: int = 3000):
    """Y (A, U) soft targets in [0,1]; X (A, K) features. Per unit: σ(b0 − Σ w_k x_k), w ≥ 0 when monotone."""
    Xt = torch.tensor(X, dtype=torch.float64)
    Yt = torch.tensor(Y, dtype=torch.float64)
    U, K = Y.shape[1], X.shape[1]
    torch.manual_seed(0)
    w = torch.full((K, U), 0.1, dtype=torch.float64, requires_grad=True)
    b = torch.zeros(U, dtype=torch.float64, requires_grad=True)
    opt = torch.optim.Adam([w, b], lr=0.05)
    mask = ~torch.isnan(Yt)
    Yf = torch.nan_to_num(Yt)
    for _ in range(steps):
        opt.zero_grad()
        z = b - Xt @ w
        loss = torch.nn.functional.binary_cross_entropy_with_logits(z, Yf, reduction="none")[mask].mean() + l2 * (w ** 2).sum()
        loss.backward()
        opt.step()
        if monotone:
            with torch.no_grad():
                w.clamp_(min=0.0)
    return w.detach().numpy(), b.detach().numpy()


def predict(X, w, b):
    return 1 / (1 + np.exp(-(b - X @ w)))


def fit_1d(f_train: np.ndarray, Y: np.ndarray):
    """per unit: retention ≈ σ(a + c·f), c ≥ 0 (f = a per-unit audibility-like feature, (A, U))"""
    U = Y.shape[1]
    Ft = torch.tensor(f_train, dtype=torch.float64)
    Yt = torch.tensor(Y, dtype=torch.float64)
    mask = ~torch.isnan(Yt)
    Yf = torch.nan_to_num(Yt)
    a = torch.zeros(U, dtype=torch.float64, requires_grad=True)
    c = torch.ones(U, dtype=torch.float64, requires_grad=True)
    opt = torch.optim.Adam([a, c], lr=0.05)
    for _ in range(3000):
        opt.zero_grad()
        z = a + c * Ft
        loss = torch.nn.functional.binary_cross_entropy_with_logits(z, Yf, reduction="none")[mask].mean()
        loss.backward()
        opt.step()
        with torch.no_grad():
            c.clamp_(min=0.0)
    return a.detach().numpy(), c.detach().numpy()


def main() -> None:
    meta, z, auds, cidx = load()
    names = [a["name"] for a in auds]
    normal = names.index("normal")
    split = np.array([a["split"] for a in auds])
    fam = np.array([a["family"] for a in auds])
    TH = np.array([a["db"] for a in auds], dtype=float)  # (A, 8) at sii.AUDIOGRAM_FREQS
    listeners = [Listener(sii.band_thresholds(list(zip(map(float, sii.AUDIOGRAM_FREQS), t)))) for t in TH]

    # ── phonemes (identification) ──
    tokens = meta["tokens"]
    id_acc = z["id_acc"]  # (C, T, 3)
    cls_size = {"o": 18, "n": 21, "c": 7}
    ph_keys = [t for t in tokens if t in PROFILES]  # monophthongs, 18 initials, 7 finals (aliases excluded)
    ti = [tokens.index(k) for k in ph_keys]
    chance_ph = np.array([1 / cls_size[k[0]] for k in ph_keys])
    r_ph, pa_ph, pn_ph = retention(id_acc[:, ti, 0], id_acc[:, ti, 2], chance_ph, cidx, normal)
    n_ph = id_acc[0, ti, 2]
    keep_ph = (n_ph >= 6) & ((pn_ph.mean(0) - chance_ph) >= 0.15)
    dropped_ph = [k for k, ok in zip(ph_keys, keep_ph) if not ok]
    ph_keys = [k for k, ok in zip(ph_keys, keep_ph) if ok]
    r_ph = r_ph[:, keep_ph]
    clean_ph = {k: round(float(v), 3) for k, v in zip(ph_keys, pn_ph.mean(0)[keep_ph])}
    md_ph = 1 - r_ph
    bd_ph = np.array([[L.phoneme(k) for k in ph_keys] for L in listeners])

    # ── contrast sets ──
    units = meta["units"]
    sa = z["set_acc"]  # (2, C, U, 3)
    sum_p = sa[0, :, :, 0] + sa[1, :, :, 0]
    n_set = sa[0, :, :, 2] + sa[1, :, :, 2]
    k_opt = np.array([len(u.split("/")) for u in units])
    chance_set = 1 / k_opt
    r_set, pa_set, pn_set = retention(sum_p, n_set, chance_set, cidx, normal)
    keep_set = (n_set[0] >= 6) & ((pn_set.mean(0) - chance_set) >= 0.15)
    dropped_set = [u for u, ok in zip(units, keep_set) if not ok]
    set_units = [u for u, ok in zip(units, keep_set) if ok]
    r_set = r_set[:, keep_set]
    clean_set = {u: round(float(v), 3) for u, v in zip(set_units, pn_set.mean(0)[keep_set])}
    md_set = 1 - r_set
    bd_set = np.array([[L.contrast(u.split("/")) for u in set_units] for L in listeners])

    # audiograms that carry information: not normal, not where everything is gone for both models
    informative = np.array([(n != "normal") and (bd_ph[i].min() < 0.95) for i, n in enumerate(names)])

    # ── 1. baseline vs machine agreement ──
    def pooled(md, bd, rows):
        return spearman(md[rows].ravel(), bd[rows].ravel())

    def within(md, bd, rows, cols=None):
        out = []
        for i in np.nonzero(rows)[0]:
            m, b = md[i], bd[i]
            if cols is not None:
                m, b = m[cols], b[cols]
            if np.ptp(b) < 0.05 or np.ptp(m) < 0.05:
                continue
            out.append(spearman(m, b))
        return np.array(out)

    cons = np.array([k.startswith("o:") for k in ph_keys])
    agree = {
        "phoneme_pooled_spearman": round(pooled(md_ph, bd_ph, informative), 3),
        "set_pooled_spearman": round(pooled(md_set, bd_set, informative), 3),
    }
    w_all = within(md_ph, bd_ph, informative)
    w_cons = within(md_ph, bd_ph, informative, cons)
    w_set = within(md_set, bd_set, informative)
    boot = lambda v: [float(np.mean(RNG.choice(v, len(v)))) for _ in range(N_BOOT)]  # noqa: E731
    agree.update({
        "phoneme_within_audiogram_spearman_mean": round(float(np.nanmean(w_all)), 3),
        "phoneme_within_audiogram_ci95": ci(np.array(boot(w_all[~np.isnan(w_all)]))),
        "phoneme_within_audiogram_n": int(len(w_all)),
        "initials_within_audiogram_spearman_mean": round(float(np.nanmean(w_cons)), 3),
        "initials_within_audiogram_ci95": ci(np.array(boot(w_cons[~np.isnan(w_cons)]))),
        "set_within_audiogram_spearman_mean": round(float(np.nanmean(w_set)), 3),
        "set_within_audiogram_ci95": ci(np.array(boot(w_set[~np.isnan(w_set)]))),
    })

    # frequency-specific part only: (a) per unit, high-frequency-loss families minus reverse (low-frequency) loss,
    # ranked across units; (b) within-audiogram rank after removing each unit's own fragility and each audiogram's
    # severity (double-centred). (c) the same within-audiogram rank with the machine's identification scored
    # bias-free (hit − false alarm from the soft confusion rows), because a recogniser that falls back on one answer
    # (e.g. ㅅ) when cues are missing looks 'robust' on that answer.
    hf_fam = np.array([f in ("steep", "sloping", "notch") for f in fam]) & informative
    lf_fam = np.array([f == "reverse" for f in fam])
    tilt_m = md_ph[hf_fam].mean(0) - md_ph[lf_fam].mean(0)
    tilt_b = bd_ph[hf_fam].mean(0) - bd_ph[lf_fam].mean(0)

    def dcentre(M):
        X = M[informative]
        return X - X.mean(0, keepdims=True) - X.mean(1, keepdims=True) + X.mean()

    w_dc = within(dcentre(md_ph), dcentre(bd_ph), np.ones(int(informative.sum()), bool))
    md_bf, bf_keys = bias_free_initials(z, tokens, cidx, normal)
    bd_bf = np.array([[L.phoneme(k) for k in bf_keys] for L in listeners])
    w_bf = within(md_bf, bd_bf, informative)
    agree.update({
        "hf_minus_lf_tilt_spearman_across_units": round(spearman(tilt_m, tilt_b), 3),
        "tilt_o_s": {"machine": round(float(tilt_m[ph_keys.index("o:ㅅ")]), 3), "baseline": round(float(tilt_b[ph_keys.index("o:ㅅ")]), 3)},
        "phoneme_within_audiogram_double_centred_mean": round(float(np.nanmean(w_dc)), 3),
        "phoneme_within_audiogram_double_centred_ci95": ci(np.array(boot(w_dc[~np.isnan(w_dc)]))),
        "initials_bias_free_within_audiogram_mean": round(float(np.nanmean(w_bf)), 3),
        "initials_bias_free_within_audiogram_ci95": ci(np.array(boot(w_bf[~np.isnan(w_bf)]))),
        "machine_order_explained_by_unit_fragility": "see heldout.*.within_audiogram_spearman.sii_only",
    })

    # within-step order (what the app uses) + emphasis check
    steps = ladder.ladder()
    conc, top_hits, emph_above, emph_total, emph_rate = [], [], [], 0, []
    from_ts_policy = {"minSpread": 0.10, "maxEmphasis": 0.85}
    for st in steps:
        cols = [set_units.index("/".join(s)) for s in st["sets"] if "/".join(s) in set_units]
        if len(cols) < 2:
            continue
        for i in np.nonzero(informative)[0]:
            b, m = bd_set[i, cols], md_set[i, cols]
            pairs = [(x, y) for x, y in combinations(range(len(cols)), 2) if abs(b[x] - b[y]) >= 0.02 and abs(m[x] - m[y]) >= 0.02]
            if pairs:
                conc.append(np.mean([np.sign(b[x] - b[y]) == np.sign(m[x] - m[y]) for x, y in pairs]))
            lo = b.min()
            cand = [j for j in range(len(cols)) if b[j] - lo >= from_ts_policy["minSpread"] and b[j] <= from_ts_policy["maxEmphasis"]]
            emph_rate.append(bool(cand))
            if cand:
                j = max(cand, key=lambda j: b[j])
                emph_total += 1
                emph_above.append(m[j] >= m.mean())
                top_hits.append(int(np.argmax(m)) == j)
    agree.update({
        "within_step_pair_concordance": round(float(np.mean(conc)), 3),
        "within_step_pair_concordance_ci95": ci(np.array(boot(np.array(conc)))),
        "within_step_cases": len(conc),
        "emphasised_set_machine_harder_than_step_mean": round(float(np.mean(emph_above)), 3) if emph_above else None,
        "emphasised_set_is_machine_hardest": round(float(np.mean(top_hits)), 3) if top_hits else None,
        "emphasis_cases": emph_total,
        "emphasis_rate_informative_audiograms": round(float(np.mean(emph_rate)), 3),
    })

    # ── 2. literature sanity (machine and baseline) ──
    def fam_mean(md, rows, keys, pick):
        cols = [i for i, k in enumerate(keys) if k in pick]
        other = [i for i, k in enumerate(keys) if k.startswith("o:") and k not in pick]
        return float(md[np.ix_(rows, cols)].mean()), float(md[np.ix_(rows, other)].mean())

    hf_rows = np.array([f in ("steep", "sloping", "notch") for f in fam]) & informative
    lf_rows = np.array([f == "reverse" for f in fam])
    sanity = {}
    for label, md, bd in (("machine", md_ph, None), ("baseline", bd_ph, None)):
        hard, other = fam_mean(md, hf_rows, ph_keys, set(HARD_HF))
        vow_lf = [k for k in ("n:ㅗ", "n:ㅜ") if k in ph_keys]
        nas = [k for k in ("o:ㅁ", "o:ㄴ", "c:ㅁ", "c:ㄴ", "c:ㅇ") if k in ph_keys]
        hi_cons = [k for k in ("o:ㅅ", "o:ㅆ", "o:ㅊ") if k in ph_keys]
        col = lambda ks: [ph_keys.index(k) for k in ks]  # noqa: E731
        sanity[label] = {
            "hf_loss_hard6_mean": round(hard, 3), "hf_loss_other_initials_mean": round(other, 3),
            "lf_loss_back_vowels_mean": round(float(md[np.ix_(lf_rows, col(vow_lf))].mean()), 3),
            "lf_loss_nasals_mean": round(float(md[np.ix_(lf_rows, col(nas))].mean()), 3),
            "lf_loss_sibilants_mean": round(float(md[np.ix_(lf_rows, col(hi_cons))].mean()), 3),
            "hf_loss_back_vowels_mean": round(float(md[np.ix_(hf_rows, col(vow_lf))].mean()), 3),
        }
    # machine's top confusions under steep high-frequency loss (normal level), soft confusion rows
    conf = z["conf"]
    onsets = [t for t in tokens if t.startswith("o:")]
    steep_rows = [i for i, f in enumerate(fam) if f == "steep"]
    top_conf = {}
    for k in ("o:ㅅ", "o:ㅊ", "o:ㅎ", "o:ㅌ", "o:ㅍ"):
        t = tokens.index(k)
        rows = cidx[steep_rows][:, :].ravel()
        v = conf[rows, t, : len(onsets)].sum(0)
        v = v / v.sum()
        order = [j for j in np.argsort(-v) if onsets[j] != k][:2]
        top_conf[k[2]] = [(onsets[j][2], round(float(v[j]), 3)) for j in order]
    sanity["machine_top_confusions_steep"] = top_conf

    # ── 3. compact predictor (held-out audiograms) ──
    X = TH / 10.0
    train = np.isin(split, ["archetype", "train"]) & (np.array(names) != "normal")
    test = split == "test"
    sii_feat = np.array([L.sii("normal") * 0.25 + L.sii("raised") * 0.25 + L.sii("loud") * 0.25 + L.sii("shout") * 0.25 for L in listeners])
    results = {}
    coefs = {}
    for label, Y, bd, keys in (("phoneme", r_ph, bd_ph, ph_keys), ("set", r_set, bd_set, set_units)):
        null_pred = np.tile(np.nanmean(Y[train], axis=0), (test.sum(), 1))
        a1, c1 = fit_1d(np.tile(sii_feat[train, None], (1, Y.shape[1])) * 6 - 3, Y[train])
        sii_pred = 1 / (1 + np.exp(-(a1 + c1 * (np.tile(sii_feat[test, None], (1, Y.shape[1])) * 6 - 3))))
        a2, c2 = fit_1d((1 - bd[train]) * 6 - 3, Y[train])
        base_pred = 1 / (1 + np.exp(-(a2 + c2 * ((1 - bd[test]) * 6 - 3))))
        w, b = fit_logistic(X[train], Y[train])
        ml_pred = predict(X[test], w, b)
        coefs[label] = {"units": keys, "w": np.round(w, 4).tolist(), "b": np.round(b, 4).tolist(),
                        "features": [f"T{f}/10" for f in sii.AUDIOGRAM_FREQS]}
        y = Y[test]

        def mae(pred):
            e = np.abs((1 - pred) - (1 - y))
            per_aud = np.nanmean(e, axis=1)
            bs = [float(np.mean(RNG.choice(per_aud, len(per_aud)))) for _ in range(N_BOOT)]
            return {"mae": round(float(np.nanmean(e)), 3), "ci95": ci(np.array(bs))}

        def rank(pred):
            v = [spearman(pred[i], y[i]) for i in range(len(y)) if np.ptp(y[i]) >= 0.05]
            return round(float(np.nanmean(v)), 3)

        results[label] = {
            "n_train_audiograms": int(train.sum()), "n_test_audiograms": int(test.sum()), "n_units": len(keys),
            "null_mean": mae(null_pred), "sii_only": mae(sii_pred), "baseline_calibrated": mae(base_pred),
            "baseline_uncalibrated": mae(1 - bd[test]), "compact_logistic": mae(ml_pred),
            "within_audiogram_spearman": {"baseline": rank(1 - bd[test]), "compact_logistic": rank(ml_pred), "sii_only": rank(sii_pred)},
        }
        # leave-one-family-out (archetype families), compact logistic vs calibrated baseline
        lofo = {}
        for f in sorted(set(fam[split == "archetype"]) - {"normal"}):
            tr = train & (fam != f)
            te = fam == f
            w2, b2 = fit_logistic(X[tr], Y[tr], steps=1500)
            a3, c3 = fit_1d((1 - bd[tr]) * 6 - 3, Y[tr])
            yy = Y[te]
            lofo[f] = {
                "compact_logistic": round(float(np.nanmean(np.abs(predict(X[te], w2, b2) - yy))), 3),
                "baseline_calibrated": round(float(np.nanmean(np.abs(1 / (1 + np.exp(-(a3 + c3 * ((1 - bd[te]) * 6 - 3)))) - yy))), 3),
            }
        results[label]["leave_one_family_out_mae"] = lofo
        # monotonicity of the fitted predictor, numerically: raise each threshold by 10 dB
        worse = []
        for k in range(X.shape[1]):
            X2 = X[test].copy()
            X2[:, k] += 1.0
            worse.append(bool(np.all(predict(X2, w, b) <= predict(X[test], w, b) + 1e-12)))
        results[label]["compact_monotone"] = all(worse)

    # ── 4. baseline calibration suggested by the machine (reported, not shipped) ──
    a2, c2 = fit_1d((1 - bd_set[train]) * 6 - 3, r_set[train])

    val = {
        "source": meta["source"],
        "recogniser": meta["recogniser"],
        "stimuli": {"clips": meta["n_clips"], "texts": meta["n_texts"], "voices": meta["voices"]},
        "audiograms": {"archetype": int((split == "archetype").sum()), "train": int((split == "train").sum()),
                       "test": int((split == "test").sum()), "levels_db_spl": meta["levels"]},
        "machine_clean": {"phoneme_p_normal": clean_ph, "set_p_normal": clean_set,
                          "dropped_phonemes": dropped_ph, "dropped_sets": dropped_set},
        "agreement": agree,
        "sanity": sanity,
        "heldout": results,
        "baseline_slope_from_machine_sets": {"median_c": round(float(np.median(c2)), 3)},
        "per_archetype": {
            n: {"sii": round(listeners[i].sii(), 3),
                "machine_initials_top3": [ph_keys[j][2] for j in np.argsort(-md_ph[i])[:12] if ph_keys[j].startswith("o:")][:3],
                "baseline_initials_top3": [ph_keys[j][2] for j in np.argsort(-bd_ph[i])[:12] if ph_keys[j].startswith("o:")][:3],
                "machine_mean_difficulty": round(float(md_ph[i].mean()), 3),
                "baseline_mean_difficulty": round(float(bd_ph[i].mean()), 3)}
            for i, n in enumerate(names) if split[i] == "archetype"
        },
    }
    (OUT / "validation.json").write_text(json.dumps(val, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    (OUT / "fit_coefficients.json").write_text(json.dumps({"note": "clip-derived (licence unconfirmed): validation and calibration only, not shipped", **coefs}, ensure_ascii=False), encoding="utf-8", newline="\n")
    (OUT / "validation.md").write_text(markdown(val), encoding="utf-8", newline="\n")
    print(json.dumps({"agreement": agree, "sanity": sanity, "heldout": {k: {kk: vv for kk, vv in v.items() if kk != 'leave_one_family_out_mae'} for k, v in results.items()}}, ensure_ascii=False, indent=1))


def markdown(v: dict) -> str:
    a, s, h = v["agreement"], v["sanity"], v["heldout"]
    L = ["# 기계 청자 검증 수치 (fit.py가 씀)", ""]
    L.append(f"자극: 합성 클립 {v['stimuli']['clips']}개(글 {v['stimuli']['texts']}개, 목소리 {', '.join(v['stimuli']['voices'])}). "
             f"청력도: 원형 {v['audiograms']['archetype']} · 학습용 무작위 {v['audiograms']['train']} · 시험용 무작위 {v['audiograms']['test']}, 각 4개 음량.")
    L += ["", "## 기준선 대 기계 청자", "", "| 지표 | 값 |", "|---|---|"]
    L.append(f"| 소리별 난이도 순위 상관(청력도 안, 평균) | {a['phoneme_within_audiogram_spearman_mean']} {a['phoneme_within_audiogram_ci95']} (n={a['phoneme_within_audiogram_n']}) |")
    L.append(f"| 첫소리만 | {a['initials_within_audiogram_spearman_mean']} {a['initials_within_audiogram_ci95']} |")
    L.append(f"| 대비 묶음 순위 상관(청력도 안, 평균) | {a['set_within_audiogram_spearman_mean']} {a['set_within_audiogram_ci95']} |")
    L.append(f"| 전체 풀링 순위 상관 (소리 / 묶음) | {a['phoneme_pooled_spearman']} / {a['set_pooled_spearman']} |")
    L.append(f"| 주파수 몫만: 소리별 '고주파 손실 − 저주파 손실' 난이도 차의 순위 상관 | {a['hf_minus_lf_tilt_spearman_across_units']} |")
    L.append(f"| 같은 차, ㅅ 하나 (기계 / 기준선) | {a['tilt_o_s']['machine']} / {a['tilt_o_s']['baseline']} |")
    L.append(f"| 주파수 몫만: 소리 고유 난도·청력도 정도를 뺀 청력도 안 순위 상관 | {a['phoneme_within_audiogram_double_centred_mean']} {a['phoneme_within_audiogram_double_centred_ci95']} |")
    L.append(f"| 첫소리, 기계의 쏠림(한 답으로 몰기)을 뺀 점수로 | {a['initials_bias_free_within_audiogram_mean']} {a['initials_bias_free_within_audiogram_ci95']} |")
    L.append(f"| 단계 안 묶음 짝 순서 일치 | {a['within_step_pair_concordance']} {a['within_step_pair_concordance_ci95']} (사례 {a['within_step_cases']}) |")
    L.append(f"| 앞세운 묶음이 기계에게도 단계 평균보다 어려움 | {a['emphasised_set_machine_harder_than_step_mean']} (사례 {a['emphasis_cases']}) |")
    L.append(f"| 앞세운 묶음이 기계에게 가장 어려운 묶음 | {a['emphasised_set_is_machine_hardest']} |")
    L.append(f"| 앞세우기가 일어나는 비율(정보 있는 청력도 × 단계) | {a['emphasis_rate_informative_audiograms']} |")
    L += ["", "## 문헌 점검 (난이도 평균, 0 = 다 들림 · 1 = 안 들림)", "", "| | 기계 | 기준선 |", "|---|---|---|"]
    for k, lab in (("hf_loss_hard6_mean", "고주파 손실: ㅅ ㅆ ㅊ ㅎ ㅍ ㅌ"), ("hf_loss_other_initials_mean", "고주파 손실: 나머지 첫소리"),
                   ("hf_loss_back_vowels_mean", "고주파 손실: ㅗ ㅜ"), ("lf_loss_back_vowels_mean", "저주파 손실: ㅗ ㅜ"),
                   ("lf_loss_nasals_mean", "저주파 손실: ㅁ ㄴ(첫소리·받침), 받침 ㅇ"), ("lf_loss_sibilants_mean", "저주파 손실: ㅅ ㅆ ㅊ")):
        L.append(f"| {lab} | {s['machine'][k]} | {s['baseline'][k]} |")
    L += ["", "급경사 손실에서 기계가 가장 많이 바꿔 들은 첫소리: " + ", ".join(
        f"{k}→" + "·".join(f"{x}({p})" for x, p in v) for k, v in s["machine_top_confusions_steep"].items())]
    L += ["", "원형 청력도별 가장 어려운 첫소리 셋 (기계 / 기준선): " + ", ".join(
        f"{n} {''.join(d['machine_initials_top3'])}/{''.join(d['baseline_initials_top3'])}" for n, d in v["per_archetype"].items() if n != "normal")]
    L += ["", "## 처음 보는 청력도에서의 오차 (난이도 절대 오차 평균, 시험용 무작위 청력도)", "",
          "| 모델 | 소리 | 대비 묶음 |", "|---|---|---|"]
    for k, lab in (("null_mean", "청력도 무시(평균값)"), ("sii_only", "SII 하나만"), ("baseline_uncalibrated", "기준선 그대로"),
                   ("baseline_calibrated", "기준선 + 기계로 보정"), ("compact_logistic", "작은 로지스틱(기계로 학습)")):
        L.append(f"| {lab} | {h['phoneme'][k]['mae']} {h['phoneme'][k]['ci95']} | {h['set'][k]['mae']} {h['set'][k]['ci95']} |")
    L += ["", "청력도 안 순위 상관(시험용): " + ", ".join(f"{lab} 소리 {h['phoneme']['within_audiogram_spearman'][k]} · 묶음 {h['set']['within_audiogram_spearman'][k]}"
                                           for k, lab in (("baseline", "기준선"), ("compact_logistic", "로지스틱"), ("sii_only", "SII만")))]
    L += ["", "가족 하나 빼고 학습(작은 로지스틱 / 보정 기준선, 소리): " + ", ".join(
        f"{f} {x['compact_logistic']}/{x['baseline_calibrated']}" for f, x in h["phoneme"]["leave_one_family_out_mae"].items())]
    L += ["", f"작은 로지스틱의 단조성(역치 10 dB 올림): 소리 {h['phoneme']['compact_monotone']}, 묶음 {h['set']['compact_monotone']}"]
    return "\n".join(L) + "\n"


if __name__ == "__main__":
    main()
