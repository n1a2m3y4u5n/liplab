import { readFileSync } from 'node:fs';
import { expect } from 'vitest';

/** Loads packages/content/engine-vectors/<name>.json (UTF-8). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function loadVectors(name: string): any {
  const url = new URL(`../../content/engine-vectors/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

/** Compare numbers within the vector file's tolerance; null must match null. */
export function close(actual: number | null, expected: number | null, tol: number, label = ''): void {
  if (expected === null || actual === null) {
    expect(actual, label).toBe(expected);
    return;
  }
  expect(Math.abs(actual - expected), `${label}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tol);
}

/** Deterministic RNG for tests (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
