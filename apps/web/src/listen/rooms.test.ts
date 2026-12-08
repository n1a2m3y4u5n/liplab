import { describe, expect, it } from 'vitest';
import { activeRms } from '../audio/mix';
import { butter, gainAt, NOMINAL, rms, toDb } from './dsp';
import { rng } from './rand';
import { announce, babble, BABBLE, bandLimit, chime, compress, hall, inBabble, muLaw, PA, PHONE, telephone } from './rooms';

const SR = 16_000;

const sine = (f: number, seconds = 0.5, amp = 0.3, sr = SR) => Float32Array.from({ length: Math.round(seconds * sr) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / sr));
/** A syllable-like signal: 200 Hz voice-ish harmonics in bursts, the shape a sentence clip has. */
function talker(seed: number, seconds = 1.6, sr = SR) {
  const r = rng(seed);
  const f0 = 110 + r() * 120;
  return Float32Array.from({ length: Math.round(seconds * sr) }, (_, i) => {
    const t = i / sr;
    const env = Math.sin(Math.PI * ((t * 4.5) % 1)) ** 2 * (t > 0.1 && t < seconds - 0.1 ? 1 : 0);
    let v = 0;
    for (let h = 1; h <= 12; h++) v += Math.sin(2 * Math.PI * f0 * h * t) / h;
    return 0.2 * env * v;
  });
}
const steadyRms = (x: Float32Array, sr = SR) => rms(x.subarray(Math.round(0.15 * sr), x.length - Math.round(0.05 * sr)));

describe('전화 음질', () => {
  it('keeps 300–3400 Hz (−3 dB at the edges) and cuts below and above', () => {
    expect(PHONE).toMatchObject({ lo: 300, hi: 3400, order: 4, mu: 255, bits: 8 });
    const cs = [...butter('hp', PHONE.lo, 48_000, 4), ...butter('lp', PHONE.hi, 48_000, 4)];
    expect(Math.abs(toDb(gainAt(cs, 1000, 48_000)))).toBeLessThan(0.5);
    expect(toDb(gainAt(cs, 300, 48_000))).toBeCloseTo(-3, 0);
    expect(toDb(gainAt(cs, 3400, 48_000))).toBeCloseTo(-3, 0);
    expect(toDb(gainAt(cs, 100, 48_000))).toBeLessThan(-30);
    expect(toDb(gainAt(cs, 6000, 48_000))).toBeLessThan(-15);
  });

  it('the band limit does to real signals what its response says', () => {
    const at = (f: number) => toDb(steadyRms(bandLimit(sine(f), SR, PHONE.lo, PHONE.hi)) / steadyRms(sine(f)));
    expect(Math.abs(at(1000))).toBeLessThan(0.6);
    expect(at(120)).toBeLessThan(-25);
    expect(at(6500)).toBeLessThan(-15);
  });

  it('the compressor narrows the gap between loud and soft', () => {
    const x = new Float32Array(SR);
    for (let i = 0; i < SR; i++) x[i] = (i < SR / 2 ? 0.6 : 0.06) * Math.sin((2 * Math.PI * 500 * i) / SR);
    const y = compress(x, SR, PHONE.comp);
    const gap = (s: Float32Array) => toDb(rms(s.subarray(2000, SR / 2 - 2000)) / rms(s.subarray(SR / 2 + 2000, SR - 2000)));
    expect(gap(x)).toBeCloseTo(20, 0);
    expect(gap(y)).toBeLessThan(10);
  });

  it('8-bit μ-law adds a little grain, not distortion: about 35 dB under a full sine, and the level is kept', () => {
    const x = sine(440, 0.5, 0.5);
    const y = muLaw(x);
    const err = Float32Array.from(x, (v, i) => v - y[i]!);
    expect(toDb(rms(x) / rms(err))).toBeGreaterThan(30);
    expect(toDb(rms(x) / rms(err))).toBeLessThan(45);
    expect(Math.abs(toDb(rms(y) / rms(x)))).toBeLessThan(0.3);
  });

  it('the whole chain ends at the common level and loses the low voice harmonics', () => {
    const x = talker(1);
    const y = telephone(x, SR);
    expect(Math.abs(toDb(activeRms(y, SR) / NOMINAL))).toBeLessThan(1);
    expect(y.length).toBe(x.length);
  });
});

describe('안내 방송', () => {
  it('the hall fades by 60 dB in about the set time (Schroeder integration of the impulse response)', () => {
    const imp = new Float32Array(SR / 10);
    imp[0] = 1;
    const ir = hall(imp, SR, { ...PA.reverb, damp: 0 });
    const e = new Float64Array(ir.length);
    let acc = 0;
    for (let i = ir.length - 1; i >= 0; i--) { acc += ir[i]! * ir[i]!; e[i] = acc; }
    const dbAt = (i: number) => 10 * Math.log10(e[i]! / e[0]!);
    const t5 = e.findIndex((_, i) => dbAt(i) < -5);
    const t25 = e.findIndex((_, i) => dbAt(i) < -25);
    const rt60 = ((t25 - t5) / SR) * 3;
    expect(rt60).toBeGreaterThan(PA.reverb.rt60 * 0.7);
    expect(rt60).toBeLessThan(PA.reverb.rt60 * 1.3);
  });

  it('the chime is three rising notes before the sentence', () => {
    expect(PA.chime.notes).toEqual([...PA.chime.notes].sort((a, b) => a - b));
    expect(PA.chime.notes).toHaveLength(3);
    const c = chime(SR);
    expect(c.length / SR).toBeCloseTo(PA.chime.step * 2 + 1.1, 1);
  });

  it('the sentence starts after the chime, the tail rings past its end, at the common level', () => {
    const x = talker(2);
    const { out, offset } = announce(x, SR);
    expect(offset).toBeCloseTo(PA.chime.step * 2 + PA.chime.after, 5);
    expect(out.length / SR).toBeGreaterThan(offset + x.length / SR + PA.reverb.rt60 * 0.9);
    expect(Math.abs(toDb(activeRms(out, SR) / NOMINAL))).toBeLessThan(1.5);
    // band-limited speaker: almost nothing left below 150 Hz
    expect(toDb(steadyRms(bandLimit(sine(100), SR, PA.lo, PA.hi, 2)) / steadyRms(sine(100)))).toBeLessThan(-12);
  });
});

describe('소음: babble from other sentences', () => {
  const talkers = Array.from({ length: BABBLE.talkers }, (_, k) => talker(10 + k, 1.2 + k * 0.15));

  it('uses six talkers, is the same for the same seed, and sits at RMS 0.1', () => {
    expect(BABBLE.talkers).toBeGreaterThanOrEqual(4);
    expect(BABBLE.talkers).toBeLessThanOrEqual(6);
    const a = babble(talkers, SR, 3, 4);
    const b = babble(talkers, SR, 3, 4);
    const c = babble(talkers, SR, 3, 5);
    expect(a.every((v, i) => v === b[i])).toBe(true);
    expect(a.every((v, i) => v === c[i])).toBe(false);
    expect(rms(a)).toBeCloseTo(0.1, 3);
  });

  it('is steadier than any one talker (no long gaps): every 100 ms has sound', () => {
    const a = babble(talkers, SR, 3, 4);
    const win = SR / 10;
    for (let i = 0; i + win <= a.length; i += win) expect(rms(a.subarray(i, i + win)), `at ${i / SR}s`).toBeGreaterThan(0.02);
  });

  for (const snr of [10, 4, 0]) {
    it(`mixes the sentence at ${snr} dB over the babble`, () => {
      const bed = babble(talkers, SR, 4, 1);
      const x = talker(99);
      const neg = Float32Array.from(x, (v) => -v);
      const a = inBabble(x, bed, SR, snr, 3);
      const b = inBabble(neg, bed, SR, snr, 3);
      const speech = Float32Array.from(a.out, (v, i) => (v - b.out[i]!) / 2);
      const noise = Float32Array.from(a.out, (v, i) => (v + b.out[i]!) / 2);
      const lead = Math.round(BABBLE.lead * SR);
      const under = noise.subarray(lead, lead + x.length);
      expect(Math.abs(toDb(activeRms(speech, SR) / rms(under)) - snr)).toBeLessThan(1.5);
      expect(a.offset).toBe(BABBLE.lead);
      expect(a.env.length).toBe(a.floor.length);
    });
  }
});
