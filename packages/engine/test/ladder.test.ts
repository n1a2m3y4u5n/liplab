import { describe, expect, it } from 'vitest';
import { RETEST_GAP, hintMode, initialItemState, nextState, policyFor } from '../src/index.ts';
import { loadVectors } from './vectors.ts';

const v = loadVectors('ladder');

describe('ladder vectors', () => {
  it('retest gap', () => expect(RETEST_GAP).toBe(v.retestGap));
  it.each(v.paths as any[])('path $name', (c) => {
    let s = initialItemState();
    expect(c.events.length).toBe(c.expected.length);
    c.events.forEach((e: any, i: number) => {
      s = nextState(s, e, c.policy, c.sameViseme);
      expect(s, `event ${i}`).toEqual(c.expected[i]);
    });
  });
  it.each(v.hintMode as any[])('hintMode %#', (c) => expect(hintMode(c.estimate, c.mastered)).toBe(c.expected));
  it.each(v.policyFor as any[])('policyFor %#', (c) => {
    const r = policyFor(c.band, c.lipsSetting, c.estimate, c.mastered);
    expect({ lips: r.policy.lips, revealOnly: r.policy.revealOnly, mode: r.mode, autoOpenText: r.autoOpenText }).toEqual(c.expected);
  });
});
