import { describe, expect, it } from 'vitest';
import { REF, VOWELS, feedback, formants, lpc, nearest, roots, setForPitch, summarize, type F12 } from './formants';

/** Cascade formant synthesizer: a 2-pole resonator per formant, driven by a tilted glottal pulse train. */
function vowel(f: F12, { sr = 48_000, f0 = 120, n = 2048, f3 = 2600, seed = 0 } = {}): Float32Array {
  const len = n + 4000;
  let x = new Float64Array(len);
  const period = Math.round(sr / f0);
  for (let i = seed % period; i < len; i += period) x[i] = 1;
  // a real glottal source falls about 12 dB per octave; a flat pulse train would bias F1 upward after pre-emphasis
  for (let pass = 0; pass < 2; pass++) { let prev = 0; for (let i = 0; i < len; i++) { prev = x[i]! + 0.98 * prev; x[i] = prev; } }
  for (const [fc, bw] of [[f.f1, 70], [f.f2, 100], [f3, 140]] as const) {
    const r = Math.exp((-Math.PI * bw) / sr), th = (2 * Math.PI * fc) / sr;
    const a1 = 2 * r * Math.cos(th), a2 = -r * r;
    const y = new Float64Array(len);
    for (let i = 0; i < len; i++) y[i] = x[i]! + a1 * (i > 0 ? y[i - 1]! : 0) + a2 * (i > 1 ? y[i - 2]! : 0);
    x = y;
  }
  const out = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[len - n + i]!));
  for (let i = 0; i < n; i++) out[i] = (x[len - n + i]! / peak) * 0.5;
  return out;
}

describe('lpc / roots', () => {
  it('finds the roots of a known polynomial', () => {
    // (z - 0.5)(z + 0.25) = z^2 - 0.25 z - 0.125
    const r = roots([1, -0.25, -0.125]).map((c) => Math.round(c[0] * 1000) / 1000).sort((a, b) => a - b);
    expect(r).toEqual([-0.25, 0.5]);
  });
  it('a silent frame gives a flat filter', () => {
    expect(lpc(new Float32Array(256), 4)).toEqual([1, 0, 0, 0, 0]);
  });
});

describe('formants', () => {
  for (const set of ['m', 'f'] as const) {
    it(`recovers F1 (13%) and F2 (8%) of every synthetic vowel, ${set === 'm' ? 'low' : 'high'} voice`, () => {
      for (const v of VOWELS) {
        const ref = REF[set][v];
        const got = formants(vowel(ref, { f0: set === 'm' ? 120 : 210, f3: set === 'm' ? 2500 : 2900 }), 48_000);
        expect(got, v).not.toBeNull();
        expect(Math.abs(got!.f1 - ref.f1) / ref.f1, `${v} F1 ${got!.f1}`).toBeLessThan(0.13);
        expect(Math.abs(got!.f2 - ref.f2) / ref.f2, `${v} F2 ${got!.f2}`).toBeLessThan(0.08);
      }
    });
  }
  it('works at 44.1 kHz too', () => {
    const got = formants(vowel(REF.f.ㅏ, { sr: 44_100, f0: 210, f3: 2900 }), 44_100);
    expect(got && Math.abs(got.f1 - REF.f.ㅏ.f1) / REF.f.ㅏ.f1).toBeLessThan(0.15);
  });
});

describe('summarize, nearest, feedback', () => {
  it('drops a stray frame and takes the median', () => {
    const s = summarize([{ f1: 750, f2: 1300 }, { f1: 760, f2: 1290 }, { f1: 770, f2: 1310 }, { f1: 300, f2: 2200 }, { f1: 755, f2: 1305 }]);
    expect(s).toMatchObject({ f1: 760, f2: 1305, n: 4 });
  });
  it('names the nearest vowel and the mouth move', () => {
    expect(nearest(REF.m.ㅓ, 'm')).toBe('ㅓ');
    const fb = feedback({ f1: 420, f2: 1250 }, 'ㅏ', 'm'); // too closed for ㅏ
    expect(fb.inside).toBe(false);
    expect(fb.tips[0]).toBe('입을 조금 더 벌려 보세요.');
    expect(feedback(REF.f.ㅣ, 'ㅣ', 'f')).toMatchObject({ inside: true, tips: [] });
  });
  it('chooses the reference set by pitch', () => {
    expect(setForPitch(110)).toBe('m');
    expect(setForPitch(210)).toBe('f');
    expect(setForPitch(null)).toBe('m');
  });
});
