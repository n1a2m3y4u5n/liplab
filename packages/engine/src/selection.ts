/**
 * Item choice (05-architecture 5.1). Python: select.py.
 * score = -|P - target| + 0.15*weak + 0.10*reviewDue - 0.20*seenInLast5;  pick at random among the top 3.
 */
import { pyRound } from './pyround.ts';

export const TARGET_P = 0.8;
export const W_WEAK = 0.15;
export const W_REVIEW = 0.1;
export const W_RECENT = 0.2;
export const TOP_K = 3;
export const RECENT_WINDOW = 5;
/** A new contrast is introduced with its first 4 items together, then mixed. */
export const INTRO_BLOCK = 4;

export function pickScore(p: number, targetP: number, weak: boolean, reviewDue: boolean, recentlySeen: boolean): number {
  return -Math.abs(p - targetP) + W_WEAK * Number(weak) + W_REVIEW * Number(reviewDue) - W_RECENT * Number(recentlySeen);
}

/** Top-K ids by score (desc), ties broken by id so both engines rank identically. */
export function ranked(scored: readonly (readonly [id: string, score: number])[]): string[] {
  return scored
    .map(([id, score]) => ({ id, key: -pyRound(score, 12) }))
    .sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, TOP_K)
    .map((x) => x.id);
}

/** Uniform pick among the top K. `rng` returns [0, 1) (inject Math.random in the app, a seeded one in tests). */
export function pick(scored: readonly (readonly [string, number])[], rng: () => number): string | undefined {
  const top = ranked(scored);
  return top[Math.min(top.length - 1, Math.floor(rng() * top.length))];
}
