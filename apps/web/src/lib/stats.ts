/**
 * Wilson 95% interval for k successes in n trials. Small n gets an honestly wide range, so nobody reads a
 * difference into a handful of items. n = 0 → the whole 0–1 range.
 */
export function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 1];
  const z = 1.96;
  const p = k / n;
  const den = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

/** k/n as a whole percent, or null when there is nothing to divide */
export const pctOf = (k: number, n: number): number | null => (n ? Math.round((k / n) * 100) : null);
