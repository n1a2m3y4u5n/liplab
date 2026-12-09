"""Sample size for a non-inferiority gate, from an earlier paired comparison (docs/03-ml/dgop-robustness.md §11).

Two ways, both assuming the true paired difference equals the earlier point estimate:

- **normal**: the earlier cluster-bootstrap standard error scales as sqrt(n0 / n). The gate passes when the 95% bound
  clears the margin, so power ≥ 1 − β needs (margin − harm) / SE_n ≥ z(0.975) + z(1 − β).
- **resampling**: draw n clusters with replacement from the earlier clusters (one synthetic confirmation set), run
  the same cluster bootstrap and gate as ``stats.compare`` on it, repeat; power = share of synthetic sets that pass.

Only clean-condition rows are used (G2a, G2b, G3, G4, G5a, G5c, G6 are clean-condition gates). Writes numbers only.
"""
from __future__ import annotations

import math

import numpy as np

from . import evaluate, stats

Z95 = 1.959964
CLEAN_GATES = ("G2a", "G2b", "G3", "G4", "G5a", "G5c", "G6")


def _clean_arrays(base: str, cand: str):
    sets = [{(r["item"], r["cond"]): r for r in evaluate.load_rows(n) if r["cond"] == "clean"} for n in (base, cand)]
    keys = sorted(set(sets[0]) & set(sets[1]))
    cl = sorted({stats._cluster(sets[0][k]) for k in keys})
    clusters = {c: i for i, c in enumerate(cl)}
    B, C = (stats.Arrays(s, keys, ["clean"], clusters) for s in sets)
    return B, C, len(cl), len(keys)


def _diff(B, C, w) -> dict:
    mb, mc = stats.metrics(B, w, ["clean"]), stats.metrics(C, w, ["clean"])
    return {k: mc[k] - mb[k] for k in mb}


def _passes(reps: list[dict], gates) -> dict:
    out = {}
    for g in gates:
        k, side, op, thr = stats.GATES[g]
        xs = np.array([r[k] for r in reps], float)
        xs = xs[np.isfinite(xs)]
        lo, hi = np.percentile(xs, [2.5, 97.5])
        v = hi if side == "hi" else lo
        out[g] = bool(v < thr if op == "<" else v <= thr if op == "<=" else v >= thr)
    return out


def _harm(side: str, thr: float, est: float) -> float:
    """Distance from the point estimate to the margin, in the direction the gate guards."""
    return thr - est if side == "hi" else est - thr


def run(base: str, cand: str, out: str, power: float = 0.9, sims: int = 400, reps: int = 400, grid: str = "") -> None:
    from statistics import NormalDist

    zb = NormalDist().inv_cdf(power)
    B, C, n0, n_items = _clean_arrays(base, cand)
    ones = np.ones(B.n)
    point = _diff(B, C, ones)
    rng = np.random.default_rng(stats.SEED)
    boot = []
    for _ in range(stats.REPS):
        cnt = np.bincount(rng.integers(0, n0, n0), minlength=n0).astype(float)
        boot.append(_diff(B, C, cnt[B.cl]))
    normal = {}
    for g in CLEAN_GATES:
        k, side, op, thr = stats.GATES[g]
        xs = np.array([r[k] for r in boot], float)
        xs = xs[np.isfinite(xs)]
        se = float(xs.std(ddof=1))
        h = _harm(side, thr, point[k])
        need = math.ceil(n0 * (se * (Z95 + zb) / h) ** 2) if h > 0 else None
        normal[g] = {"metric": k, "est": round(point[k], 6), "se": round(se, 6), "margin": thr, "bound": side,
                     "clustersNeeded": need, "itemsNeeded": (math.ceil(need * n_items / n0) if need is not None else None)}
        # sensitivity: a worse true difference (a quarter and a half of the way to the margin)
        sens = {}
        for frac in (0.25, 0.5):
            hh = h * (1 - frac)
            sens[str(frac)] = math.ceil(n0 * (se * (Z95 + zb) / hh) ** 2) if hh > 0 else None
        normal[g]["clustersNeededIfWorse"] = sens
    ns = sorted({int(x) for x in grid.split(",") if x}) if grid else []
    resampling = {}
    for n in ns:
        ok = {g: 0 for g in CLEAN_GATES}
        allok = 0
        srng = np.random.default_rng(stats.SEED + n)
        for _ in range(sims):
            u = srng.integers(0, n0, n)  # synthetic confirmation set: n clusters drawn from the earlier ones
            rr = []
            for _ in range(reps):
                cnt = np.bincount(u[srng.integers(0, n, n)], minlength=n0).astype(float)
                rr.append(_diff(B, C, cnt[B.cl]))
            p = _passes(rr, CLEAN_GATES)
            for g in CLEAN_GATES:
                ok[g] += p[g]
            allok += all(p.values())
        resampling[str(n)] = {"sims": sims, "reps": reps, "itemsExpected": round(n * n_items / n0),
                              "power": {g: round(ok[g] / sims, 3) for g in CLEAN_GATES}, "allCleanGates": round(allok / sims, 3)}
        print(f"n={n}: " + " ".join(f"{g} {ok[g] / sims:.2f}" for g in CLEAN_GATES) + f"  all {allok / sims:.2f}", flush=True)
    res = {"base": base, "cand": cand, "earlierClusters": n0, "earlierItems": n_items, "itemsPerCluster": round(n_items / n0, 3),
           "power": power, "z": [Z95, round(zb, 5)], "normal": normal, "resampling": resampling}
    for g, x in normal.items():
        print(f"{g:4s} {x['metric']:16s} est {x['est']:+.5f} se {x['se']:.5f} → clusters {x['clustersNeeded']} items {x['itemsNeeded']}  worse {x['clustersNeededIfWorse']}")
    stats._write(out, res)
