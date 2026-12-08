import { describe, expect, it } from 'vitest';
import { estimateBand, initialProfile, type Profile } from './profile';

type Patch = Omit<Partial<Profile>, 'check'> & { check?: Partial<Profile['check']> };
const p = (patch: Patch = {}): Profile => ({
  ...initialProfile,
  ...patch,
  check: { ...initialProfile.check, ...(patch.check ?? {}) },
});

describe('estimateBand (02-learning-design §3)', () => {
  it('defaults to band 2 with no information', () => {
    expect(estimateBand(p())).toBe(2);
  });
  it('uses the self-rating as the prior when there is no check', () => {
    expect(estimateBand(p({ selfRating: 1 }))).toBe(1);
    expect(estimateBand(p({ selfRating: 5 }))).toBe(4);
  });
  it('starts sign/text-first people at band 0 unless they clearly detect sounds', () => {
    expect(estimateBand(p({ comm: 'sign' }))).toBe(0);
    expect(estimateBand(p({ comm: 'text', check: { detected: 2 } }))).toBe(0);
  });
  it('maps the check stages to bands', () => {
    const base = { selfRating: 5 as const };
    expect(estimateBand(p({ ...base, check: { detected: 1 } }))).toBe(0);
    expect(estimateBand(p({ ...base, check: { detected: 6, discrimination: 0.4 } }))).toBe(1);
    expect(estimateBand(p({ ...base, check: { detected: 6, discrimination: 0.9, words: 0.3 } }))).toBe(2);
    expect(estimateBand(p({ ...base, check: { detected: 6, discrimination: 0.9, words: 0.7 } }))).toBe(3);
    expect(estimateBand(p({ ...base, check: { detected: 6, discrimination: 0.9, words: 0.9 } }))).toBe(4);
  });
  it('takes the lower of self-report and check when they disagree', () => {
    expect(estimateBand(p({ selfRating: 2, check: { detected: 6, discrimination: 0.9, words: 0.95 } }))).toBe(1);
  });
  it('never lets digits-in-noise raise the band', () => {
    const a = estimateBand(p({ selfRating: 5, check: { detected: 6, discrimination: 0.9, words: 0.6 } }));
    const b = estimateBand(p({ selfRating: 5, check: { detected: 6, discrimination: 0.9, words: 0.6, dinSrt: -12 } }));
    expect(b).toBe(a);
  });
});
