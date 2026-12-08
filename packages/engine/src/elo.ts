/**
 * Elo ability/difficulty with guess correction (05-architecture 5.1). Python: elo.py.
 * P = c + (1-c) * sigmoid(theta - b);  theta += w*K(n)*(r-P);  b -= w*K(m)*(r-P)
 */
export type KParams = readonly [a: number, beta: number, floor: number];
export const THETA_K: KParams = [0.8, 0.06, 0.1];
export const B_K: KParams = [0.4, 0.02, 0.02];
export const DIFFICULTY_B0: Readonly<Record<number, number>> = { 1: -1.5, 2: -0.5, 3: 0.5, 4: 1.5, 5: 2.5 };
export const STEP_WEIGHT: Readonly<Record<string, number>> = { SOUND: 1.0, RETEST: 0.5 };

export function sigmoid(x: number): number {
  if (x >= 0) return 1 / (1 + Math.exp(-x));
  const e = Math.exp(x);
  return e / (1 + e);
}

export function kFactor(n: number, [a, beta, floor]: KParams): number {
  return Math.max(floor, a / (1 + beta * n));
}

export function guessRate(task: string, nOptions: number): number {
  if (task === 'ax') return 0.5;
  return 1 / Math.max(1, nOptions);
}

export function predict(theta: number, b: number, c: number): number {
  return c + (1 - c) * sigmoid(theta - b);
}

export function stepWeight(step: string): number {
  return STEP_WEIGHT[step] ?? 0;
}

export type EloUpdate = { p: number; theta: number; n: number; b: number; m: number };

/** One response. `updateB` is false for transfer-check items (they never move b). */
export function eloUpdate(theta: number, n: number, b: number, m: number, r: number, w: number, c: number, updateB = true): EloUpdate {
  const p = predict(theta, b, c);
  if (w <= 0) return { p, theta, n, b, m };
  const err = r - p;
  const newTheta = theta + w * kFactor(n, THETA_K) * err;
  if (updateB) return { p, theta: newTheta, n: n + 1, b: b - w * kFactor(m, B_K) * err, m: m + 1 };
  return { p, theta: newTheta, n: n + 1, b, m };
}

/** Start = 0.5 * band value + 0.5 * mean of the learner's other skills for the same task. */
export function theta0(bandTheta: number, sameTaskThetas: readonly number[]): number {
  if (sameTaskThetas.length === 0) return bandTheta;
  const mean = sameTaskThetas.reduce((s, x) => s + x, 0) / sameTaskThetas.length;
  return 0.5 * bandTheta + 0.5 * mean;
}

export function b0(difficulty: number): number {
  return DIFFICULTY_B0[Math.max(1, Math.min(5, Math.trunc(difficulty)))]!;
}
