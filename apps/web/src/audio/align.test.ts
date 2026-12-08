import { describe, expect, it } from 'vitest';
import { alignPair, syllableShape } from './align';

const SR = 16_000;

/** silence, then a quiet high-frequency 'fricative' of `cons` seconds, then a 200 Hz 'vowel' of `vowel` seconds */
function syllable(lead: number, cons: number, vowel: number, fricAmp = 0.06) {
  const n = Math.round((lead + cons + vowel + 0.05) * SR);
  const x = new Float32Array(n);
  let r = 7;
  const c0 = Math.round(lead * SR);
  const v0 = Math.round((lead + cons) * SR);
  const v1 = Math.round((lead + cons + vowel) * SR);
  for (let i = c0; i < v0; i++) {
    r = (r * 16807) % 2147483647;
    // white noise differenced → energy pushed up the spectrum, like frication
    x[i] = fricAmp * ((r / 2147483647) - 0.5) * 2 * (i % 2 ? 1 : -1);
  }
  for (let i = v0; i < v1; i++) x[i] = 0.3 * Math.sin((2 * Math.PI * 200 * i) / SR);
  return x;
}

describe('syllableShape', () => {
  it('finds where the sound starts, where the vowel starts and where it ends', () => {
    const s = syllableShape(syllable(0.1, 0.12, 0.3), SR);
    expect(s.start).toBeCloseTo(0.1, 1);
    expect(s.onset).toBeGreaterThan(0.2);
    expect(s.onset).toBeLessThan(0.25);
    expect(s.end).toBeCloseTo(0.52, 1);
  });
  it('puts the onset at the start when there is no consonant', () => {
    const s = syllableShape(syllable(0.1, 0, 0.3), SR);
    expect(Math.abs(s.onset - s.start)).toBeLessThan(0.03);
  });
});

describe('alignPair', () => {
  it('lines both clips up at the vowel onset and marks the consonant stretch for a 첫소리 contrast', () => {
    const short = syllable(0.05, 0.04, 0.3); // ㅈ-like: short frication
    const long = syllable(0.15, 0.14, 0.3); // ㅅ-like: long frication, later in its file
    const p = alignPair(short, SR, long, SR, '첫소리', 40);
    expect(p.a.env).toHaveLength(40);
    expect(p.b.env).toHaveLength(40);
    // the same bar is the first loud vowel bar in both
    const firstLoud = (e: number[]) => e.findIndex((v) => v > 0.6);
    expect(Math.abs(firstLoud(p.a.env) - firstLoud(p.b.env))).toBeLessThanOrEqual(1);
    // the mark ends at the onset and starts where the longer consonant starts
    expect(p.mark).not.toBeNull();
    expect(p.mark!.to).toBeCloseTo(firstLoud(p.b.env) / 40, 1);
    expect(p.mark!.to - p.mark!.from).toBeGreaterThan(0.15);
    expect(p.a.span.len).toBeCloseTo(p.b.span.len, 6);
  });
  it('marks nothing when the syllable count differs', () => {
    expect(alignPair(syllable(0.1, 0.1, 0.3), SR, syllable(0.1, 0.1, 0.5), SR, '음절 수').mark).toBeNull();
  });
  it('a 받침 mark sits at the end of the vowel', () => {
    const p = alignPair(syllable(0.1, 0.05, 0.3), SR, syllable(0.1, 0.05, 0.4), SR, '받침');
    expect(p.mark!.from).toBeGreaterThan(0.4);
    expect(p.mark!.to).toBeGreaterThan(p.mark!.from);
  });
});
