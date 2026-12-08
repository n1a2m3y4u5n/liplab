import { describe, expect, it } from 'vitest';
import { activeRms, mixEnvelopes, mixSamples, mixTracks } from './mix';

const SR = 16_000;
const db = (x: number) => 20 * Math.log10(x);
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

/** 0.15 s of silence then a 0.25 s tone: a syllable-like burst with a silent lead-in. */
function burst(amp = 0.3) {
  const x = new Float32Array(Math.round(0.4 * SR));
  for (let i = Math.round(0.15 * SR); i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * 1000 * i) / SR);
  return x;
}
function noise(n = SR * 3) {
  let a = 1;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) { a = (a * 16807) % 2147483647; x[i] = (a / 2147483647 - 0.5) * 0.4; }
  return x;
}

describe('activeRms', () => {
  it('ignores the silent lead-in (a tone of amplitude A has RMS A/√2)', () => {
    expect(activeRms(burst(0.3), SR)).toBeCloseTo(0.3 / Math.SQRT2, 2);
  });
  it('is 0 for silence', () => {
    expect(activeRms(new Float32Array(1000), SR)).toBe(0);
  });
});

describe('mixSamples', () => {
  for (const snr of [15, 5, 0, -5, -10]) {
    it(`sets ${snr} dB SNR from active speech to noise`, () => {
      // mixing is linear: (sp + n) and (−sp + n) separate the speech and noise parts exactly
      const sp = burst();
      const neg = sp.map((v) => -v);
      const a = mixSamples(sp, noise(), SR, snr);
      const b = mixSamples(neg, noise(), SR, snr);
      const speechPart = a.map((v, i) => (v - b[i]!) / 2);
      const noisePart = a.map((v, i) => (v + b[i]!) / 2);
      const steady = noisePart.subarray(Math.floor(0.1 * SR), noisePart.length - Math.floor(0.1 * SR));
      // within 0.2 dB: the window holds a slice of the noise file, whose power varies slightly from the whole
      expect(Math.abs(db(activeRms(speechPart, SR) / rms(steady)) - snr)).toBeLessThan(0.2);
    });
  }
  it('never clips', () => {
    const out = mixSamples(burst(0.95), noise(), SR, -10);
    expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(0.98 + 1e-6);
  });
  it('pads with noise before and after the speech', () => {
    expect(mixSamples(burst(), noise(), SR, 10).length).toBe(Math.floor(0.45 * SR) + burst().length + Math.floor(0.3 * SR));
  });
});

describe('mixTracks / mixEnvelopes (the noise floor under the bars)', () => {
  it('the noise track is exactly what was added under the speech', () => {
    const sp = burst(0.3);
    const t = mixTracks(sp, noise(), SR, 5, { lead: 0.2, tail: 0.1 });
    const lead = Math.floor(0.2 * SR);
    for (const i of [10, lead - 1, lead + sp.length + 5]) expect(t.mix[i]).toBeCloseTo(t.noise[i]!, 6);
    const i = lead + Math.round(0.3 * SR);
    expect(t.mix[i]! - t.noise[i]!).toBeCloseTo(sp[i - lead]!, 5);
  });
  it('a lower SNR raises the floor relative to the loudest bar', () => {
    const floorAt = (snr: number) => {
      const t = mixTracks(burst(0.3), noise(), SR, snr);
      const e = mixEnvelopes(t.mix, t.noise, SR, 30);
      return Math.max(...e.floor) / Math.max(...e.env);
    };
    expect(floorAt(0)).toBeGreaterThan(floorAt(10));
    expect(floorAt(10)).toBeGreaterThan(floorAt(20));
    const t = mixTracks(burst(0.3), noise(), SR, 10);
    const e = mixEnvelopes(t.mix, t.noise, SR, 30);
    expect(e.env).toHaveLength(30);
    expect(Math.max(...e.env)).toBeCloseTo(1, 5);
    e.floor.forEach((f, k) => expect(f).toBeLessThanOrEqual(e.env[k]! + 0.05));
  });
});
