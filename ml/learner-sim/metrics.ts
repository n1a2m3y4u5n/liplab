/** Metrics for the pre-registered comparison (docs/03-ml/learner-model.md §2). */
import { rand } from './rand';

/** One first-try prediction and what happened; `s` = the session it was in (0 = the first). */
export type Pred = { p: number; y: 0 | 1; s?: number };

export function logLoss(xs: readonly Pred[]): number {
  if (!xs.length) return NaN;
  const e = 1e-6;
  return -xs.reduce((a, { p, y }) => a + (y ? Math.log(Math.max(e, p)) : Math.log(Math.max(e, 1 - p))), 0) / xs.length;
}

export function brier(xs: readonly Pred[]): number {
  return xs.reduce((a, { p, y }) => a + (p - y) ** 2, 0) / Math.max(1, xs.length);
}

/** Expected calibration error, `bins` equal-width bins, weighted by count; plus the table for the report. */
export function calibration(xs: readonly Pred[], bins = 10) {
  const b = Array.from({ length: bins }, () => ({ n: 0, p: 0, y: 0 }));
  for (const { p, y } of xs) {
    const k = Math.min(bins - 1, Math.floor(p * bins));
    b[k]!.n++;
    b[k]!.p += p;
    b[k]!.y += y;
  }
  const ece = b.reduce((a, x) => a + (x.n ? (x.n / xs.length) * Math.abs(x.p / x.n - x.y / x.n) : 0), 0);
  return { ece, table: b.map((x, i) => ({ bin: `${i / bins}-${(i + 1) / bins}`, n: x.n, meanP: x.n ? x.p / x.n : null, rate: x.n ? x.y / x.n : null })) };
}

/** Calibration slope: logistic regression of y on logit(p) (Newton, a few steps). 1 = calibrated, < 1 = over-confident. */
export function calibrationSlope(xs: readonly Pred[]): { intercept: number; slope: number } {
  const lg = (p: number) => Math.log(Math.min(1 - 1e-6, Math.max(1e-6, p)) / (1 - Math.min(1 - 1e-6, Math.max(1e-6, p))));
  let a = 0;
  let b = 1;
  for (let it = 0; it < 25; it++) {
    let ga = 0, gb = 0, haa = 0, hab = 0, hbb = 0;
    for (const { p, y } of xs) {
      const x = lg(p);
      const q = 1 / (1 + Math.exp(-(a + b * x)));
      const w = q * (1 - q);
      ga += y - q;
      gb += (y - q) * x;
      haa += w;
      hab += w * x;
      hbb += w * x * x;
    }
    const det = haa * hbb - hab * hab;
    if (Math.abs(det) < 1e-12) break;
    a += (hbb * ga - hab * gb) / det;
    b += (haa * gb - hab * ga) / det;
  }
  return { intercept: a, slope: b };
}

export const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
export function quantile(xs: readonly number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo]! + (s[Math.min(s.length - 1, lo + 1)]! - s[lo]!) * (i - lo);
}

/**
 * Bootstrap over learners: `stat` gets the resampled learner indices and returns a number. 2,000 resamples,
 * 95 % percentile interval, seed 20261209 (pre-registered).
 */
export function bootstrap(n: number, stat: (idx: number[]) => number, reps = 2000, seed = 20261209) {
  const r = rand(seed);
  const all = Array.from({ length: n }, (_, i) => i);
  const est = stat(all);
  const draws: number[] = [];
  for (let k = 0; k < reps; k++) draws.push(stat(all.map(() => Math.floor(r.u() * n))));
  const ok = draws.filter((x) => Number.isFinite(x));
  return { est, lo: quantile(ok, 0.025), hi: quantile(ok, 0.975) };
}

/**
 * Two-stage bootstrap for learners grouped by item world (v2, docs/03-ml/learner-model.md §9.4): each resample draws
 * the worlds with replacement, then the learners within each drawn world with replacement, so the interval carries
 * the world-to-world spread (which items happen to be hard) as well as the learner-to-learner one. `stat` gets the
 * pooled resampled items. Same percentile interval and seed as `bootstrap`.
 */
export function clusterBootstrap<T>(groups: readonly (readonly T[])[], stat: (xs: T[]) => number, reps = 2000, seed = 20261209) {
  const r = rand(seed);
  const est = stat(groups.flat());
  const draws: number[] = [];
  for (let k = 0; k < reps; k++) {
    const xs: T[] = [];
    for (let g = 0; g < groups.length; g++) {
      const w = groups[Math.floor(r.u() * groups.length)]!;
      for (let i = 0; i < w.length; i++) xs.push(w[Math.floor(r.u() * w.length)]!);
    }
    draws.push(stat(xs));
  }
  const ok = draws.filter((x) => Number.isFinite(x));
  return { est, lo: quantile(ok, 0.025), hi: quantile(ok, 0.975) };
}
