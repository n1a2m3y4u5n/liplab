import { describe, expect, it } from 'vitest';
import { speechShapedNoise } from './ssn';

const SR = 16000;

/** Power at `f` Hz via a Goertzel filter, averaged over 512-sample blocks (a cheap periodogram). */
function bandPower(x: Float32Array, f: number, sr = SR) {
  const N = 512;
  const k = Math.round((f * N) / sr);
  const w = (2 * Math.PI * k) / N;
  const c = 2 * Math.cos(w);
  let total = 0;
  let blocks = 0;
  for (let o = 0; o + N <= x.length; o += N) {
    let s1 = 0, s2 = 0;
    for (let i = 0; i < N; i++) {
      const s0 = x[o + i]! + c * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    total += s1 * s1 + s2 * s2 - c * s1 * s2;
    blocks++;
  }
  return total / blocks;
}
const db = (p: number) => 10 * Math.log10(p);

describe('speech-shaped noise', () => {
  const x = speechShapedNoise(SR, 8, 7);

  it('is calibrated to RMS 0.1 and has no DC or clipping', () => {
    let s = 0, m = 0, peak = 0;
    for (const v of x) { s += v * v; m += v; peak = Math.max(peak, Math.abs(v)); }
    expect(Math.sqrt(s / x.length)).toBeCloseTo(0.1, 3);
    expect(Math.abs(m / x.length)).toBeLessThan(0.002);
    expect(peak).toBeLessThan(0.6);
  });

  it('follows the long-term speech spectrum: low-mid plateau, ~6 dB/oct roll-off above 500 Hz, little below 100 Hz', () => {
    const p250 = db(bandPower(x, 250));
    const p1k = db(bandPower(x, 1000));
    const p2k = db(bandPower(x, 2000));
    const p4k = db(bandPower(x, 4000));
    const p40 = db(bandPower(x, 40));
    expect(p250 - p1k).toBeGreaterThan(3); // the 500 Hz corner already costs a few dB at 1 kHz
    expect(p1k - p2k).toBeGreaterThan(3.5); // then about 6 dB per octave
    expect(p1k - p2k).toBeLessThan(8.5);
    expect(p2k - p4k).toBeGreaterThan(3.5);
    expect(p250 - p40).toBeGreaterThan(6); // the 100 Hz high-pass keeps rumble out
  });

  it('is deterministic for a seed and different across seeds', () => {
    const a = speechShapedNoise(SR, 0.5, 3);
    const b = speechShapedNoise(SR, 0.5, 3);
    const c = speechShapedNoise(SR, 0.5, 4);
    expect(Array.from(a.subarray(0, 64))).toEqual(Array.from(b.subarray(0, 64)));
    expect(Array.from(a.subarray(0, 64))).not.toEqual(Array.from(c.subarray(0, 64)));
  });

  it('loops without a level dip at the seam (the mixers wrap it with a modulo)', () => {
    const n = Math.round(SR * 0.02);
    const rms = (from: number) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += x[(from + i) % x.length]! ** 2;
      return Math.sqrt(s / n);
    };
    expect(rms(x.length - n / 2)).toBeGreaterThan(0.05);
  });
});
