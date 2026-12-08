import { describe, expect, it } from 'vitest';
import { INTRO_BLOCK, RECENT_WINDOW, TOP_K, W_RECENT, W_REVIEW, W_WEAK, pick, pickScore, ranked } from '../src/index.ts';
import { close, loadVectors, seeded } from './vectors.ts';

const v = loadVectors('selection');

describe('selection vectors', () => {
  it('weights match the header', () => {
    expect({ weak: W_WEAK, review: W_REVIEW, recent: W_RECENT, topK: TOP_K, recentWindow: RECENT_WINDOW, introBlock: INTRO_BLOCK }).toEqual(v.weights);
  });
  it.each(v.pickScore as any[])('pickScore %#', (c) => close(pickScore(c.p, c.targetP, c.weak, c.reviewDue, c.recent), c.expected, v.tolerance));
  it.each(v.ranked as any[])('ranked %#', (c) => expect(ranked(c.scored)).toEqual(c.expected));
  it('pick stays inside the top K and is deterministic for a seeded rng', () => {
    const scored = v.ranked[0].scored as [string, number][];
    const top = ranked(scored);
    const a = Array.from({ length: 50 }, (_, i) => pick(scored, seeded(i)));
    const b = Array.from({ length: 50 }, (_, i) => pick(scored, seeded(i)));
    expect(a).toEqual(b);
    for (const id of a) expect(top).toContain(id);
    expect(new Set(a).size).toBeGreaterThan(1);
    expect(pick(scored, () => 0.999999999)).toBe(top[top.length - 1]);
  });
});
