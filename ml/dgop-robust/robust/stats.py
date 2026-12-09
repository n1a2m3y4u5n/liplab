"""Aggregates and the pre-registered comparison (docs/03-ml/dgop-robustness.md §3.4, §4.2).

Intervals: speaker-cluster bootstrap (resample the speakers of the set with replacement; 2,000 reps; two-sided 95%
percentile; seed 20261209). For the TTS set (one voice) the cluster is the sentence. Only numbers leave the cache:
the JSON written to out/ holds no audio, no text and no item ids.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from . import evaluate, paths, perturb

SIGNAL = {"no_speech", "low_snr", "too_short", "too_long"}
CONTENT = {"mismatch", "alignment"}
REPS = 2000
SEED = 20261209
LOW, HIGH = 50.0, 65.0


def _cluster(r: dict) -> str:
    return r["item"].rsplit("_r", 1)[0] if r["set"] == "tts" else str(r["spk"])


def _score(b: dict) -> float:
    """Display score; content abstain = below every score (-1); signal abstain = nan (excluded)."""
    if b["st"] == "scored":
        return float(b["d"])
    return -1.0 if b.get("why") in CONTENT else float("nan")


class Arrays:
    """One model's rows as flat arrays, in a fixed (item, cond) order shared with the other model."""

    def __init__(self, rows: dict, keys: list, conds: list[str], clusters: dict[str, int]):
        n = len(keys)
        self.cond = np.array([conds.index(k[1]) for k in keys])
        self.cl = np.array([clusters[_cluster(rows[k])] for k in keys])
        c = [rows[k]["c"] for k in keys]
        self.score = np.array([_score(b) for b in c])
        self.sig = np.isnan(self.score)
        self.content = np.array([b["st"] != "scored" and b.get("why") in CONTENT for b in c])
        self.low = np.array([b["st"] == "scored" and b["d"] < LOW for b in c])
        self.fail = ~self.sig & (self.content | self.low)
        self.nothigh = ~self.sig & (self.content | (np.nan_to_num(self.score, nan=0) < HIGH))
        sr, v0, v, dr, dv = [], [], [], [], []
        mr, ms = [], []
        for i, k in enumerate(keys):
            r = rows[k]
            for s in r["s"]:
                if s.get("v") is not None and s.get("v0") is not None:
                    sr.append(i), v0.append(s["v0"]), v.append(s["v"])
                if s["st"] == "scored" and r["c"]["st"] == "scored":
                    dr.append(i), dv.append(r["c"]["d"] - s["d"])
            for m in r["m"]:
                mr.append(i), ms.append(_score(m))
        self.sub_row, self.sub_v0, self.sub_v = np.array(sr, int), np.array(v0, float), np.array(v, float)
        self.drop_row, self.drop = np.array(dr, int), np.array(dv, float)
        self.m_row, self.m_score = np.array(mr, int), np.array(ms, float)
        self.m_sig = np.isnan(self.m_score)
        self.m_high = ~self.m_sig & (self.m_score >= HIGH)
        self.n = n
        # diagnosis rows (shipped model only)
        self.diag = {}
        for tag in ("oracle", "sametrim"):
            if any(tag in rows[k] for k in keys):
                has = np.array([tag in rows[k] for k in keys])
                sc = np.array([_score(rows[k][tag]) if tag in rows[k] else np.nan for k in keys])
                frames = np.array([tag in rows[k] and rows[k][tag].get("why") == "frames" for k in keys])
                self.diag[tag] = (has & ~np.isnan(sc) & ~frames, sc)


def _auc(pos: np.ndarray, wp: np.ndarray, neg: np.ndarray, wn: np.ndarray) -> float:
    """Weighted Mann–Whitney P(pos > neg) + ½P(tie)."""
    if wp.sum() == 0 or wn.sum() == 0:
        return float("nan")
    o = np.argsort(neg, kind="mergesort")
    ns, nw = neg[o], wn[o]
    cw = np.concatenate([[0.0], np.cumsum(nw)])
    lo = np.searchsorted(ns, pos, side="left")
    hi = np.searchsorted(ns, pos, side="right")
    below = cw[lo]
    tie = cw[hi] - cw[lo]
    return float(((below + 0.5 * tie) * wp).sum() / (wp.sum() * wn.sum()))


def _rate(mask: np.ndarray, base: np.ndarray, w: np.ndarray) -> float:
    d = (w * base).sum()
    return float((w * (mask & base)).sum() / d) if d > 0 else float("nan")


def metrics(A: Arrays, w: np.ndarray, conds: list[str]) -> dict:
    """``w``: weight per row (cluster multiplicity in a bootstrap rep; 1 for the point estimate)."""
    out = {}
    ci = conds.index("clean") if "clean" in conds else None
    per_fail, per_nh = [], []
    for j, c in enumerate(conds):
        on = A.cond == j
        ok = on & ~A.sig
        out[f"fail:{c}"] = _rate(A.fail, ok, w)
        out[f"nothigh:{c}"] = _rate(A.nothigh, ok, w)
        if c != "clean":
            per_fail.append(out[f"fail:{c}"])
            per_nh.append(out[f"nothigh:{c}"])
    noisy = [j for j, c in enumerate(conds) if c != "clean"]
    if noisy:
        out["fail:mean15"] = float(np.nanmean(per_fail))
        out["nothigh:mean15"] = float(np.nanmean(per_nh))
    if ci is not None:
        sw = w[A.sub_row] * (A.cond[A.sub_row] == ci)
        out["subAUC:clean"] = _auc(A.sub_v0, sw, A.sub_v, sw)
        out["subValue:clean"] = float((sw * A.sub_v).sum() / sw.sum()) if sw.sum() else float("nan")
        dw = w[A.drop_row] * (A.cond[A.drop_row] == ci)
        out["subDrop:clean"] = float((dw * A.drop).sum() / dw.sum()) if dw.sum() else float("nan")
        mw = w[A.m_row] * ~A.m_sig
        mclean = A.cond[A.m_row] == ci
        out["mmHigh:clean"] = float((mw * A.m_high * mclean).sum() / (mw * mclean).sum())
        if noisy:
            mn = ~mclean
            out["mmHigh:noisy"] = float((mw * A.m_high * mn).sum() / (mw * mn).sum())
        pc = (A.cond == ci) & ~A.sig
        out["mmAUC:clean"] = _auc(A.score[pc], w[pc], A.m_score[mclean & ~A.m_sig], w[A.m_row][mclean & ~A.m_sig])
    return out


def _prepare(names: list[str]):
    sets = [{(r["item"], r["cond"]): r for r in evaluate.load_rows(n)} for n in names]
    keys = sorted(set.intersection(*[set(s) for s in sets]))
    conds = [c for c in perturb.BATTERY if any(k[1] == c for k in keys)]
    cl = sorted({_cluster(sets[0][k]) for k in keys})
    clusters = {c: i for i, c in enumerate(cl)}
    arrs = [Arrays(s, keys, conds, clusters) for s in sets]
    return sets, keys, conds, clusters, arrs


def _boot(arrs: list[Arrays], conds: list[str], n_cl: int, fn) -> tuple[dict, list[dict]]:
    ones = np.ones(arrs[0].n)
    point = fn([metrics(a, ones, conds) for a in arrs])
    rng = np.random.default_rng(SEED)
    reps = []
    for _ in range(REPS):
        cnt = np.bincount(rng.integers(0, n_cl, n_cl), minlength=n_cl).astype(float)
        w = cnt[arrs[0].cl]
        reps.append(fn([metrics(a, w, conds) for a in arrs]))
    return point, reps


def _ci(point: dict, reps: list[dict]) -> dict:
    out = {}
    for k, v in point.items():
        xs = np.array([r[k] for r in reps], float)
        xs = xs[np.isfinite(xs)]
        lo, hi = (np.percentile(xs, [2.5, 97.5]) if len(xs) else (np.nan, np.nan))
        out[k] = {"est": round(v, 5), "lo": round(float(lo), 5), "hi": round(float(hi), 5)}
    return out


def _signal_and_scores(sets: dict, keys: list, conds: list[str]) -> dict:
    """Report-only per condition: signal abstain share, content abstain share, median display, paired display change
    from the same item's clean take."""
    out = {}
    clean = {k[0]: sets[k]["c"] for k in keys if k[1] == "clean"}
    for c in conds:
        rs = [sets[k] for k in keys if k[1] == c]
        sig = sum(r["c"]["st"] != "scored" and r["c"].get("why") in SIGNAL for r in rs)
        con = sum(r["c"]["st"] != "scored" and r["c"].get("why") in CONTENT for r in rs)
        ds = [r["c"]["d"] for r in rs if r["c"]["st"] == "scored"]
        delta = [r["c"]["d"] - clean[r["item"]]["d"] for r in rs if r["c"]["st"] == "scored" and clean.get(r["item"], {}).get("st") == "scored"]
        reasons = {}
        for r in rs:
            if r["c"]["st"] != "scored":
                reasons[r["c"].get("why")] = reasons.get(r["c"].get("why"), 0) + 1
        out[c] = {"n": len(rs), "signalAbstain": round(sig / len(rs), 4), "contentAbstain": round(con / len(rs), 4),
                  "medianDisplay": round(float(np.median(ds)), 1) if ds else None,
                  "meanChangeFromClean": round(float(np.mean(delta)), 2) if delta else None, "abstainReasons": reasons}
    return out


def report(names: list[str], out: str) -> None:
    """One model on one or more sets (each name separately)."""
    res = {}
    for name in names:
        sets, keys, conds, clusters, (A,) = _prepare([name])
        point, reps = _boot([A], conds, len(clusters), lambda ms: ms[0])
        r = {"rows": len(keys), "items": len({k[0] for k in keys}), "clusters": len(clusters), "metrics": _ci(point, reps),
             "perCondition": _signal_and_scores(sets[0], keys, conds)}
        if A.diag:
            dg = {}
            for tag, (ok, sc) in A.diag.items():
                per = {}
                for j, c in enumerate(conds):
                    m = ok & (A.cond == j)
                    if m.sum():
                        f = (sc[m] < LOW).mean()  # content abstain (-1) counts as failure
                        same = m & ~A.sig
                        per[c] = {"n": int(m.sum()), "fail": round(float(f), 4), "failActual": round(float(A.fail[same].mean()), 4) if same.sum() else None}
                dg[tag] = per
            r["diagnosis"] = dg
        res[name] = r
        print(f"== {name}: {r['items']} items, {r['clusters']} clusters")
        for c in conds:
            m = r["metrics"]
            print(f"  {c:10s} fail {m[f'fail:{c}']['est']:.3f} [{m[f'fail:{c}']['lo']:.3f}, {m[f'fail:{c}']['hi']:.3f}]  not-high {m[f'nothigh:{c}']['est']:.3f}  "
                  f"median {r['perCondition'][c]['medianDisplay']}  Δclean {r['perCondition'][c]['meanChangeFromClean']}  signal {r['perCondition'][c]['signalAbstain']:.3f}")
        for k in ("fail:mean15", "subAUC:clean", "subValue:clean", "subDrop:clean", "mmHigh:clean", "mmHigh:noisy", "mmAUC:clean"):
            if k in r["metrics"]:
                print(f"  {k:16s} {r['metrics'][k]}")
    _write(out, res)


GATES = {
    "G1": ("fail:mean15", "hi", "<", 0.0),
    "G2a": ("fail:clean", "hi", "<=", 0.010),
    "G2b": ("nothigh:clean", "hi", "<=", 0.020),
    "G3": ("subAUC:clean", "lo", ">=", -0.010),
    "G4": ("subValue:clean", "hi", "<=", 0.005),
    "G5a": ("mmHigh:clean", "hi", "<=", 0.005),
    "G5b": ("mmHigh:noisy", "hi", "<=", 0.005),
    "G5c": ("mmAUC:clean", "lo", ">=", -0.005),
    "G6": ("subDrop:clean", "lo", ">=", -0.5),
}


def compare(base: str, cand: str, out: str) -> None:
    """Paired candidate − base on the same items and takes, with the §4.2 gates."""
    sets, keys, conds, clusters, (B, C) = _prepare([base, cand])
    same_signal = bool(np.array_equal(B.sig, C.sig))
    point, reps = _boot([B, C], conds, len(clusters), lambda ms: {k: ms[1][k] - ms[0][k] for k in ms[0]})
    diff = _ci(point, reps)
    pb, rb = _boot([B], conds, len(clusters), lambda ms: ms[0])
    pc, rc = _boot([C], conds, len(clusters), lambda ms: ms[0])
    gates = {}
    for g, (k, side, op, thr) in GATES.items():
        v = diff[k][side]
        gates[g] = {"metric": k, "bound": side, "value": v, "rule": f"{op} {thr}", "pass": bool(v < thr if op == "<" else v <= thr if op == "<=" else v >= thr)}
    res = {"base": base, "cand": cand, "rows": len(keys), "items": len({k[0] for k in keys}), "clusters": len(clusters),
           "sameSignalAbstains": same_signal, "diff": diff, "baseMetrics": _ci(pb, rb), "candMetrics": _ci(pc, rc),
           "basePerCondition": _signal_and_scores(sets[0], keys, conds), "candPerCondition": _signal_and_scores(sets[1], keys, conds),
           "gates": gates, "pass": all(x["pass"] for x in gates.values())}
    print(f"== {cand} − {base}: {res['items']} items, {res['clusters']} clusters, same signal abstains: {same_signal}")
    for c in conds:
        d = diff[f"fail:{c}"]
        print(f"  {c:10s} fail {res['baseMetrics'][f'fail:{c}']['est']:.3f} → {res['candMetrics'][f'fail:{c}']['est']:.3f}  Δ {d['est']:+.4f} [{d['lo']:+.4f}, {d['hi']:+.4f}]")
    for g, x in gates.items():
        print(f"  {g:4s} {x['metric']:16s} Δ {diff[x['metric']]['est']:+.4f} [{diff[x['metric']]['lo']:+.4f}, {diff[x['metric']]['hi']:+.4f}] {x['bound']} {x['rule']} → {'pass' if x['pass'] else 'FAIL'}")
    print("overall:", "pass" if res["pass"] else "fail")
    _write(out, res)


def _write(out: str, res: dict) -> None:
    p = Path(out)
    if not p.is_absolute():
        p = paths.OUT / p
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print("wrote", p)
