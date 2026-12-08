import { describe, expect, it } from 'vitest';
import { ALPHA, DROP_AFTER, HOLD_START, MIN_N, THRESHOLD, ewmaEstimate, ewmaUpdate, holdStep, isMastered, oldAppUpdate } from '../src/index.ts';
import { close, loadVectors } from './vectors.ts';

const v = loadVectors('mastery');
const tol: number = v.tolerance;

describe('mastery vectors', () => {
  it('constants match the header', () => {
    expect([ALPHA, THRESHOLD, MIN_N]).toEqual([v.alpha, v.threshold, v.minN]);
  });
  it.each(v.sequences as any[])('sequence $name', (c) => {
    let raw = 0;
    let n = 0;
    c.success.forEach((s: number, i: number) => {
      ({ raw, n } = ewmaUpdate(raw, n, s));
      const x = c.expected[i];
      close(raw, x.raw, tol, `raw[${i}]`);
      expect(n).toBe(x.n);
      close(ewmaEstimate(raw, n), x.estimate, tol, `estimate[${i}]`);
    });
  });
  it.each(v.isMastered as any[])('isMastered $name', (c) => {
    close(ewmaEstimate(c.raw, c.n), c.estimate, tol, 'estimate');
    expect(isMastered(c.raw, c.n, c.talkers, c.retests, c.hinted)).toBe(c.expected);
  });
  it('old-app equivalence', () => {
    let est: number | null = null;
    v.oldAppEquivalence.success.forEach((s: number, i: number) => {
      est = oldAppUpdate(est, i, s);
      close(est, v.oldAppEquivalence.expectedEstimates[i], tol, `old[${i}]`);
    });
  });
});

describe('holdStep (familiar keeps through one weak session)', () => {
  it('never-familiar sounds just follow the rule', () => {
    expect(holdStep(HOLD_START, false)).toEqual(HOLD_START);
    expect(holdStep(HOLD_START, true)).toEqual({ familiar: true, shaky: 0 });
  });
  it(`one weak session makes it shaky, ${DROP_AFTER} in a row drop it, meeting the rule clears it`, () => {
    let h = holdStep(HOLD_START, true);
    h = holdStep(h, false);
    expect(h).toEqual({ familiar: true, shaky: 1 });
    expect(holdStep(h, true)).toEqual({ familiar: true, shaky: 0 });
    expect(holdStep(h, false)).toEqual({ familiar: false, shaky: 0 });
  });
});
