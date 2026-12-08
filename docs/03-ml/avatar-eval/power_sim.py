"""Power of the preregistered avatar lipreading experiment (docs/03-ml/avatar-eval/prereg.md, §6).

Primary test: silent 4-alternative word identification, new avatar vs real video, non-inferiority margin -10 pp.
Each participant sees each word once; words rotate through the five conditions by a Latin square, so every word
appears in every condition across participants. 24 words per condition per participant.

Generating model (per trial): P(correct) = 0.25 + 0.75 * sigmoid(mu + u_participant + w_item + v_item*cond + delta*avatar)
with a guessing floor at chance (4 options). mu is set so real-video silent accuracy is about 60% (between the
45-70% reported for viseme-distinct 4AFC word lipreading in hearing adults; the exact base rate barely moves power).

Analysis as preregistered: per-participant accuracy difference (avatar - real), mean and two-sided 95% t interval;
non-inferior when the lower bound > -0.10. The sensitivity analysis widens that interval for words as a random
factor (item_adjusted_lb).

Run: python power_sim.py   (numpy only; seeded, about a minute)
"""
from __future__ import annotations

import numpy as np

RNG = np.random.default_rng(20261209)
ITEMS = 120
CONDS = 5            # real-silent, avatar-silent, audio-noise, real-AV-noise, avatar-AV-noise
PER_COND = ITEMS // CONDS
SD_P, SD_I, SD_IxC = 0.6, 0.8, 0.3   # logit-scale SDs: participants, items, item-by-condition
MARGIN = -0.10


def mu_for(target: float) -> float:
    """Logit intercept giving a population-average accuracy of `target` under the random effects (numerically)."""
    z = RNG.standard_normal(200_000) * np.hypot(SD_P, np.hypot(SD_I, SD_IxC))
    lo, hi = -4.0, 4.0
    for _ in range(50):
        mid = (lo + hi) / 2
        acc = np.mean(0.25 + 0.75 / (1 + np.exp(-(mid + z))))
        lo, hi = (mid, hi) if acc < target else (lo, mid)
    return (lo + hi) / 2


def delta_for(mu: float, base: float, diff_pp: float) -> float:
    """Logit shift giving an average accuracy difference of diff_pp (percentage points) against base."""
    z = RNG.standard_normal(200_000) * np.hypot(SD_P, np.hypot(SD_I, SD_IxC))
    target = base + diff_pp / 100
    lo, hi = -4.0, 4.0
    for _ in range(50):
        mid = (lo + hi) / 2
        acc = np.mean(0.25 + 0.75 / (1 + np.exp(-(mu + mid + z))))
        lo, hi = (mid, hi) if acc < target else (lo, mid)
    return (lo + hi) / 2


def one_study(n: int, mu: float, delta: float, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Trials of the two silent conditions: returns (correct[n, 2*PER_COND], is_avatar mask, item ids)."""
    u = rng.normal(0, SD_P, n)
    w = rng.normal(0, SD_I, ITEMS)
    v = rng.normal(0, SD_IxC, (ITEMS, 2))
    correct = np.zeros((n, 2 * PER_COND), dtype=bool)
    avatar = np.zeros((n, 2 * PER_COND), dtype=bool)
    items = np.zeros((n, 2 * PER_COND), dtype=int)
    for i in range(n):
        shift = (i % CONDS) * PER_COND                     # Latin square rotation of the five item lists
        real_items = (np.arange(PER_COND) + shift) % ITEMS
        av_items = (np.arange(PER_COND) + shift + PER_COND) % ITEMS
        its = np.concatenate([real_items, av_items])
        is_av = np.r_[np.zeros(PER_COND, bool), np.ones(PER_COND, bool)]
        eta = mu + u[i] + w[its] + v[its, is_av.astype(int)] + delta * is_av
        p = 0.25 + 0.75 / (1 + np.exp(-eta))
        correct[i] = rng.random(its.size) < p
        avatar[i] = is_av
        items[i] = its
    return correct, avatar, items


def primary(correct: np.ndarray, avatar: np.ndarray) -> float:
    """Lower bound of the two-sided 95% t interval of the mean per-participant difference."""
    d = correct[:, PER_COND:].mean(1) - correct[:, :PER_COND].mean(1)
    n = d.size
    t = {20: 2.093, 30: 2.045, 40: 2.023, 50: 2.010, 60: 2.001, 80: 1.990}.get(n, 1.96)
    return d.mean() - t * d.std(ddof=1) / np.sqrt(n)


def item_adjusted_lb(correct: np.ndarray, avatar: np.ndarray, items: np.ndarray) -> float:
    """Sensitivity analysis: the primary interval widened for words as a random factor (the idea of Clark 1973's
    minF'). Per word, the avatar-minus-real accuracy difference has variance 2*s2_ixc + binomial noise; s2_ixc is
    estimated by the method of moments (floored at 0) and 2*s2_ixc/ITEMS is added to the squared standard error.

    A two-way cluster bootstrap was tried first and dropped: resampling both participants and items counts the
    trial-level binomial variance twice (Owen 2007), and in simulation it declared non-inferiority only 51% of the
    time at a true -3 pp with a type I error of 0, far more conservative than the design warrants."""
    n = correct.shape[0]
    d = correct[:, PER_COND:].mean(1) - correct[:, :PER_COND].mean(1)
    se2 = d.var(ddof=1) / n
    diffs, noise = [], []
    for k in range(ITEMS):
        on_a = (items == k) & avatar
        on_r = (items == k) & ~avatar
        na, nr = on_a.sum(), on_r.sum()
        if na < 2 or nr < 2:
            continue
        pa, pr = correct[on_a].mean(), correct[on_r].mean()
        diffs.append(pa - pr)
        noise.append(pa * (1 - pa) / (na - 1) + pr * (1 - pr) / (nr - 1))
    s2_ixc = max(0.0, (np.var(diffs, ddof=1) - np.mean(noise)) / 2)
    t = {20: 2.093, 30: 2.045, 40: 2.023, 50: 2.010, 60: 2.001, 80: 1.990}.get(n, 1.96)
    return d.mean() - t * np.sqrt(se2 + 2 * s2_ixc / ITEMS)


def main() -> None:
    base = 0.60
    mu = mu_for(base)
    print(f"real-video silent accuracy {base:.2f}, chance 0.25, margin {MARGIN * 100:.0f} pp, {PER_COND} words per condition")
    print("power of the primary analysis (2000 simulated studies each):")
    print("  n    true diff:   0 pp    -3 pp    -5 pp    -7 pp   -10 pp (type I)")
    for n in (20, 30, 40, 50, 60):
        row = []
        for diff in (0, -3, -5, -7, -10):
            delta = delta_for(mu, base, diff)
            wins = sum(primary(*one_study(n, mu, delta, RNG)[:2]) > MARGIN for _ in range(2000))
            row.append(wins / 2000)
        print(f"  {n:<4}" + "".join(f"{r:>9.3f}" for r in row))
    print("sensitivity: word-adjusted interval, n = 40 (1000 simulated studies each):")
    for diff in (0, -3, -5, -10):
        delta = delta_for(mu, base, diff)
        wins = sum(item_adjusted_lb(*one_study(40, mu, delta, RNG)) > MARGIN for _ in range(1000))
        print(f"  true diff {diff:>4} pp: {wins / 1000:.3f}")


if __name__ == "__main__":
    main()
