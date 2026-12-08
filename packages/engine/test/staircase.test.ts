import { describe, expect, it } from 'vitest';
import {
  RATES, SNR_HI, SNR_LO, initialSnr, initialSpeed, initialUpDown, snrSessionStart, snrThreshold, speed, speedRate,
  testNextSnr, testSrt, updown, weightedSnr,
} from '../src/index.ts';
import { close, loadVectors } from './vectors.ts';

const v = loadVectors('staircase');
const tol: number = v.tolerance;

describe('staircase vectors', () => {
  it('ranges', () => {
    expect([SNR_LO, SNR_HI]).toEqual(v.snrRange);
    expect([...RATES]).toEqual(v.rates);
  });
  it.each(v.updown as any[])('updown $name', (c) => {
    let s = initialUpDown(c.start);
    c.correct.forEach((ok: boolean, i: number) => {
      s = updown(s, ok, c.lo, c.hi, c.nDown);
      expect(s, `trial ${i}`).toEqual(c.expected[i]);
    });
  });
  it.each(v.weightedSnr as any[])('weightedSnr $name', (c) => {
    let s = initialSnr(c.start);
    c.proportions.forEach((p: number, i: number) => {
      s = weightedSnr(s, p);
      const x = c.expected[i];
      const label = `trial ${i}`;
      close(s.level, x.level, tol, `${label} level`);
      expect(s.sessionReversals, label).toBe(x.sessionReversals);
      expect(s.lastDir, label).toBe(x.lastDir);
      expect(s.trials, label).toBe(x.trials);
      expect(s.reversalLevels.length, label).toBe(x.reversalLevels.length);
      s.reversalLevels.forEach((l, j) => close(l, x.reversalLevels[j], tol, `${label} rev ${j}`));
      close(snrThreshold(s), x.threshold, tol, `${label} threshold`);
    });
  });
  it.each(v.sessionStart as any[])('sessionStart %#', (c) => close(snrSessionStart(c.threshold, c.fallback, c.offsetDb), c.expected, tol));
  it.each(v.testStair as any[])('testStair $name', (c) => {
    close(testNextSnr(c.trials, c.nPractice), c.expectedNext, tol, 'next');
    close(testSrt(c.trials, c.nPractice), c.expectedSrt, tol, 'srt');
  });
  it.each(v.speed as any[])('speed $name', (c) => {
    let s = initialSpeed();
    c.correct.forEach((ok: boolean, i: number) => {
      s = speed(s, ok);
      expect({ index: s.index, rate: speedRate(s), window: s.window.length }, `trial ${i}`).toEqual(c.expected[i]);
    });
  });
});
