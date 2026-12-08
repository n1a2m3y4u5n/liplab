"""Gate metrics with speaker-cluster bootstrap intervals (numpy only).

Why clusters: a speaker contributes dozens of clips that share a voice, a device and a hearing history, so clips are not
independent. Every interval here resamples **speakers** with replacement (within each stratum, so a replicate keeps the
design's 30 general / 20 hearing-impaired mix) and recomputes the statistic on all clips of the drawn speakers. The
interval is the two-sided percentile interval (prereg.CI_LEVEL); replicates where the statistic is undefined (e.g. no
negative in an AUC) are dropped and counted.

Statistics: AUC (Mann–Whitney, ties ½), rates and rate differences, ECE (equal-mass bins), ICC(2,1)/ICC(2,k)
(Shrout & Fleiss 1979, two-way random, absolute agreement), weighted kappa (Cohen 1968), median absolute error.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Sequence

import numpy as np

from . import prereg


# ---------------------------------------------------------------------------------------------- point statistics
def average_ranks(x: np.ndarray) -> np.ndarray:
    """1-based ranks, ties get their average rank (scipy.stats.rankdata 'average'). ±inf allowed."""
    x = np.asarray(x, dtype=float)
    n = x.size
    if n == 0:
        return np.zeros(0)
    order = np.argsort(x, kind="mergesort")
    xs = x[order]
    new = np.r_[True, xs[1:] != xs[:-1]]
    gid = np.cumsum(new) - 1
    starts = np.flatnonzero(new)
    ends = np.r_[starts[1:], n] - 1
    ranks = np.empty(n)
    ranks[order] = ((starts + ends) / 2 + 1)[gid]
    return ranks


def auc(pos: Sequence[float], neg: Sequence[float]) -> float:
    """P(score of a positive > score of a negative) + ½ P(tie). NaN if either side is empty."""
    pos, neg = np.asarray(pos, float), np.asarray(neg, float)
    if pos.size == 0 or neg.size == 0:
        return float("nan")
    r = average_ranks(np.r_[pos, neg])
    return float((r[: pos.size].sum() - pos.size * (pos.size + 1) / 2) / (pos.size * neg.size))


def ece(pred: Sequence[float], outcome: Sequence[float], bins: int = prereg.ECE_BINS) -> float:
    """Expected calibration error with equal-mass bins: sort by prediction, split into ``bins`` nearly equal groups
    (np.array_split; tied predictions are split in sort order), ECE = Σ n_b/N · |mean outcome_b − mean pred_b|.
    ``outcome`` may be fractional (mean of two raters' 0/1 judgments)."""
    p, y = np.asarray(pred, float), np.asarray(outcome, float)
    if p.size == 0:
        return float("nan")
    order = np.argsort(p, kind="mergesort")
    total = 0.0
    for chunk in np.array_split(order, min(bins, p.size)):
        total += chunk.size * abs(y[chunk].mean() - p[chunk].mean())
    return float(total / p.size)


def icc(x: np.ndarray) -> tuple[float, float]:
    """(ICC(2,1), ICC(2,k)) for an n targets × k raters matrix without missing values: two-way random effects,
    absolute agreement (Shrout & Fleiss 1979 case 2; McGraw & Wong 1996 ICC(A,1)/ICC(A,k))."""
    x = np.asarray(x, float)
    n, k = x.shape
    if n < 2 or k < 2:
        return float("nan"), float("nan")
    grand = x.mean()
    ss_rows = k * ((x.mean(1) - grand) ** 2).sum()
    ss_cols = n * ((x.mean(0) - grand) ** 2).sum()
    ss_err = ((x - grand) ** 2).sum() - ss_rows - ss_cols
    msr, msc = ss_rows / (n - 1), ss_cols / (k - 1)
    mse = ss_err / ((n - 1) * (k - 1))
    d1 = msr + (k - 1) * mse + k * (msc - mse) / n
    dk = msr + (msc - mse) / n
    return (float((msr - mse) / d1) if d1 > 0 else float("nan"),
            float((msr - mse) / dk) if dk > 0 else float("nan"))


def weighted_kappa(a: Sequence[int], b: Sequence[int], categories: Sequence[int] = (0, 1, 2),
                   weights: str = prereg.KAPPA_WEIGHTS) -> float:
    """Cohen's weighted kappa, disagreement weights |i−j|/(c−1) ('linear') or ((i−j)/(c−1))² ('quadratic');
    1 − Σ w·observed / Σ w·expected. With two categories both equal Cohen's unweighted kappa."""
    a, b = np.asarray(a), np.asarray(b)
    cats = list(categories)
    c = len(cats)
    if a.size == 0 or c < 2:
        return float("nan")
    ia = np.searchsorted(cats, a)
    ib = np.searchsorted(cats, b)
    obs = np.zeros((c, c))
    np.add.at(obs, (ia, ib), 1.0)
    obs /= a.size
    exp = np.outer(obs.sum(1), obs.sum(0))
    i, j = np.indices((c, c))
    w = np.abs(i - j) / (c - 1)
    if weights == "quadratic":
        w = w**2
    elif weights != "linear":
        raise ValueError("weights must be 'linear' or 'quadratic'")
    denom = (w * exp).sum()
    return float(1 - (w * obs).sum() / denom) if denom > 0 else float("nan")


def median_abs_error(est: Sequence[float], ref: Sequence[float]) -> float:
    e = np.abs(np.asarray(est, float) - np.asarray(ref, float))
    return float(np.median(e)) if e.size else float("nan")


# ---------------------------------------------------------------------------------------------- cluster bootstrap
@dataclass
class Estimate:
    value: float
    lo: float
    hi: float
    n: int                 # units (clips, tokens, pairs …) behind the point estimate
    n_speakers: int
    dropped: int = 0       # bootstrap replicates where the statistic was undefined
    extra: dict = field(default_factory=dict)

    def as_dict(self) -> dict:
        f = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 4)  # noqa: E731
        return {"value": f(self.value), "ci": [f(self.lo), f(self.hi)], "n": self.n, "nSpeakers": self.n_speakers,
                "bootstrapDropped": self.dropped, **self.extra}


class Resampler:
    """Draws ``B`` speaker multisets: within each stratum, as many speakers as it has, with replacement.
    ``M[b, s]`` is how many times speaker s is in replicate b (speakers sorted, so the draw is reproducible)."""

    def __init__(self, speakers: Sequence[str], strata: dict[str, str] | None = None, B: int = prereg.BOOTSTRAP,
                 seed: int = prereg.SEED):
        self.speakers = sorted(set(speakers))
        self.index = {s: i for i, s in enumerate(self.speakers)}
        S = len(self.speakers)
        rng = np.random.default_rng(seed)
        self.M = np.zeros((B, S), dtype=np.int32)
        groups: dict[str, list[int]] = {}
        for s in self.speakers:
            groups.setdefault((strata or {}).get(s, "_all"), []).append(self.index[s])
        for g in sorted(groups):
            members = np.array(groups[g])
            draws = rng.integers(0, members.size, size=(B, members.size))
            for col in range(members.size):
                np.add.at(self.M, (np.arange(B), members[draws[:, col]]), 1)
        self.B = B

    def row_index(self, b: int, row_spk: np.ndarray) -> np.ndarray:
        """Row indices of replicate b (a row repeated as often as its speaker was drawn)."""
        return np.repeat(np.arange(row_spk.size), self.M[b, row_spk])


def _interval(boot: np.ndarray, n_clusters: int) -> tuple[float, float, int]:
    """Percentile interval; undefined with fewer than 2 speakers (resampling one speaker only repeats it) or when
    more than half the replicates are undefined."""
    ok = boot[np.isfinite(boot)]
    dropped = int(boot.size - ok.size)
    if n_clusters < 2 or ok.size < 0.5 * boot.size or ok.size == 0:
        return float("nan"), float("nan"), dropped
    a = (1 - prereg.CI_LEVEL) / 2 * 100
    lo, hi = np.percentile(ok, [a, 100 - a])
    return float(lo), float(hi), dropped


def _spk_idx(rs: Resampler, row_speakers: Sequence[str]) -> np.ndarray:
    return np.array([rs.index[s] for s in row_speakers], dtype=int)


def auc_ci(scores: Sequence[float], positive: Sequence[bool], row_speakers: Sequence[str], rs: Resampler) -> Estimate:
    """Pooled AUC over all clips of the drawn speakers. Exact and fast: W[i, j] = Σ wins of speaker i's positives over
    speaker j's negatives, so a replicate with multiplicities m has AUC = mᵀWm / ((m·P)(m·N))."""
    sc = np.asarray(scores, float)
    pos = np.asarray(positive, bool)
    si = _spk_idx(rs, row_speakers)
    S = len(rs.speakers)
    P = np.bincount(si[pos], minlength=S).astype(float)
    N = np.bincount(si[~pos], minlength=S).astype(float)
    neg_sorted = [np.sort(sc[(~pos) & (si == j)]) for j in range(S)]
    W = np.zeros((S, S))
    for i in range(S):
        p = sc[pos & (si == i)]
        if p.size == 0:
            continue
        for j in range(S):
            q = neg_sorted[j]
            if q.size == 0:
                continue
            lo = np.searchsorted(q, p, "left")
            hi = np.searchsorted(q, p, "right")
            W[i, j] = lo.sum() + 0.5 * (hi - lo).sum()
    ones = np.ones(S)
    denom = P.sum() * N.sum()
    value = float(ones @ W @ ones / denom) if denom > 0 else float("nan")
    M = rs.M.astype(float)
    with np.errstate(invalid="ignore", divide="ignore"):
        boot = np.einsum("bi,ij,bj->b", M, W, M) / ((M @ P) * (M @ N))
    used = (P + N) > 0
    lo, hi, dropped = _interval(boot, int(used.sum()))
    return Estimate(value, lo, hi, int(pos.size), int(used.sum()), dropped,
                    {"nPositive": int(pos.sum()), "nNegative": int((~pos).sum())})


def rate_ci(hit: Sequence[bool], row_speakers: Sequence[str], rs: Resampler) -> Estimate:
    """Pooled proportion Σhits / Σrows over the drawn speakers."""
    h = np.asarray(hit, float)
    si = _spk_idx(rs, row_speakers)
    S = len(rs.speakers)
    num = np.bincount(si, weights=h, minlength=S)
    den = np.bincount(si, minlength=S).astype(float)
    value = float(num.sum() / den.sum()) if den.sum() else float("nan")
    M = rs.M.astype(float)
    with np.errstate(invalid="ignore", divide="ignore"):
        boot = (M @ num) / (M @ den)
    lo, hi, dropped = _interval(boot, int((den > 0).sum()))
    return Estimate(value, lo, hi, int(h.size), int((den > 0).sum()), dropped, {"k": int(h.sum())})


def mean_ci(values: Sequence[float], row_speakers: Sequence[str], rs: Resampler) -> Estimate:
    """Pooled mean of a per-row quantity (e.g. false flags per sentence)."""
    est = rate_ci(np.asarray(values, float), row_speakers, rs)
    est.extra = {}
    return est


def rate_diff_ci(hit: Sequence[bool], row_speakers: Sequence[str], in_a: Sequence[bool], rs: Resampler) -> Estimate:
    """rate(a) − rate(b) where a/b split the rows (e.g. hearing-impaired vs general). Use a Resampler stratified by
    the same split so every replicate has both groups."""
    h = np.asarray(hit, float)
    a = np.asarray(in_a, bool)
    si = _spk_idx(rs, row_speakers)
    S = len(rs.speakers)
    num_a = np.bincount(si[a], weights=h[a], minlength=S)
    den_a = np.bincount(si[a], minlength=S).astype(float)
    num_b = np.bincount(si[~a], weights=h[~a], minlength=S)
    den_b = np.bincount(si[~a], minlength=S).astype(float)
    with np.errstate(invalid="ignore", divide="ignore"):
        value = float(num_a.sum() / den_a.sum() - num_b.sum() / den_b.sum())
        M = rs.M.astype(float)
        boot = (M @ num_a) / (M @ den_a) - (M @ num_b) / (M @ den_b)
    lo, hi, dropped = _interval(boot, int(((den_a + den_b) > 0).sum()))
    return Estimate(value, lo, hi, int(h.size), int(((den_a + den_b) > 0).sum()), dropped,
                    {"rateA": None if not den_a.sum() else round(float(num_a.sum() / den_a.sum()), 4),
                     "rateB": None if not den_b.sum() else round(float(num_b.sum() / den_b.sum()), 4),
                     "nA": int(a.sum()), "nB": int((~a).sum())})


def rows_ci(stat: Callable[[np.ndarray], float], n_rows: int, row_speakers: Sequence[str], rs: Resampler) -> Estimate:
    """Any row-level statistic: ``stat(row_indices)`` on the full data and on each replicate's rows."""
    si = _spk_idx(rs, row_speakers)
    value = float(stat(np.arange(n_rows)))
    boot = np.array([stat(rs.row_index(b, si)) for b in range(rs.B)], dtype=float)
    lo, hi, dropped = _interval(boot, int(np.unique(si).size))
    return Estimate(value, lo, hi, n_rows, int(np.unique(si).size), dropped)


def ece_ci(pred: Sequence[float], outcome: Sequence[float], row_speakers: Sequence[str], rs: Resampler,
           bins: int = prereg.ECE_BINS) -> Estimate:
    p, y = np.asarray(pred, float), np.asarray(outcome, float)
    est = rows_ci(lambda idx: ece(p[idx], y[idx], bins), p.size, row_speakers, rs)
    est.extra = {"bins": bins, "binning": "equal-mass"}
    return est


def icc_ci(x: np.ndarray, row_speakers: Sequence[str], rs: Resampler, which: int = 0) -> Estimate:
    """which = 0 → ICC(2,1), 1 → ICC(2,k)."""
    x = np.asarray(x, float)
    return rows_ci(lambda idx: icc(x[idx])[which], x.shape[0], row_speakers, rs)


def kappa_ci(a: Sequence[int], b: Sequence[int], row_speakers: Sequence[str], rs: Resampler,
             weights: str = prereg.KAPPA_WEIGHTS) -> Estimate:
    a, b = np.asarray(a), np.asarray(b)
    est = rows_ci(lambda idx: weighted_kappa(a[idx], b[idx], weights=weights), a.size, row_speakers, rs)
    est.extra = {"weights": weights}
    return est


def median_abs_error_ci(est: Sequence[float], ref: Sequence[float], row_speakers: Sequence[str], rs: Resampler) -> Estimate:
    e = np.abs(np.asarray(est, float) - np.asarray(ref, float))
    return rows_ci(lambda idx: float(np.median(e[idx])) if idx.size else float("nan"), e.size, row_speakers, rs)


def judge(op: str, threshold: float, est: Estimate) -> str:
    """'pass' / 'fail' against the pre-registered bound: '>=' uses the lower end, '<=' the upper end, 'within' needs
    the whole interval inside ±threshold. An undefined interval → 'undetermined'."""
    lo, hi = est.lo, est.hi
    if op == ">=":
        return "undetermined" if not np.isfinite(lo) else ("pass" if lo >= threshold else "fail")
    if op == "<=":
        return "undetermined" if not np.isfinite(hi) else ("pass" if hi <= threshold else "fail")
    if op == "within":
        if not (np.isfinite(lo) and np.isfinite(hi)):
            return "undetermined"
        return "pass" if (lo >= -threshold and hi <= threshold) else "fail"
    raise ValueError(op)
