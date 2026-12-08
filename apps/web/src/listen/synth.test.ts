import { describe, expect, it } from 'vitest';
import { activeRms } from '../audio/mix';
import { formants, REF } from '../speak/formants';
import { NOMINAL } from './dsp';
import { SHAPES, SOUNDS } from './bank';
import { DETECT_WINDOW, SOUND_IDS, type SynthSpec } from './sounds';
import { ling, render, soundSpan } from './synth';

const SR = 16_000;
const db = (x: number) => 20 * Math.log10(x);

/** Share of the power between lo and hi Hz (naive DFT over the loudest 2048 samples). */
function bandShare(x: Float32Array, sr: number, lo: number, hi: number): number {
  const n = 2048;
  let best = 0, at = 0;
  for (let i = 0; i + n <= x.length; i += 512) {
    let s = 0;
    for (let j = i; j < i + n; j++) s += x[j]! * x[j]!;
    if (s > best) { best = s; at = i; }
  }
  let inBand = 0, all = 0;
  for (let k = 1; k < n / 2; k++) {
    let re = 0, im = 0;
    for (let j = 0; j < n; j++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (n - 1));
      const v = x[at + j]! * w;
      re += v * Math.cos((2 * Math.PI * k * j) / n);
      im -= v * Math.sin((2 * Math.PI * k * j) / n);
    }
    const p = re * re + im * im;
    const f = (k * sr) / n;
    all += p;
    if (f >= lo && f <= hi) inBand += p;
  }
  return inBand / all;
}

/** Bursts: runs of 10 ms frames above a third of the loudest frame. */
function bursts(x: Float32Array, sr: number): number[] {
  const win = Math.round(0.01 * sr);
  const fr: number[] = [];
  for (let i = 0; i + win <= x.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += x[j]! * x[j]!;
    fr.push(Math.sqrt(s / win));
  }
  const top = Math.max(...fr);
  const out: number[] = [];
  let len = 0;
  for (const v of [...fr, 0]) {
    if (v > top / 3) len++;
    else if (len) { out.push(len * 0.01); len = 0; }
  }
  return out;
}

const specs = (items: typeof SOUNDS) => items.flatMap((it) => (it.src.kind === 'synth' ? [it.src.spec] : []));

describe('sounds made on the device (L0, Ling-6)', () => {
  it('are the same for the same seed, every one of them', () => {
    for (const spec of [...specs(SOUNDS), ...specs(SHAPES)]) {
      const a = render(spec, SR);
      const b = render(spec, SR);
      expect(a.length, JSON.stringify(spec)).toBe(b.length);
      expect(a.every((v, i) => v === b[i]), JSON.stringify(spec)).toBe(true);
    }
  });

  it('change with the seed where they have randomness', () => {
    for (const sound of ['boil', 'knock', 'kettle', 'phone'] as const) {
      const a = render({ type: 'sound', sound, seed: 1 }, SR);
      const b = render({ type: 'sound', sound, seed: 2 }, SR);
      expect(a.length === b.length && a.every((v, i) => v === b[i]), sound).toBe(false);
    }
    expect(ling('sh', 'low', SR, 1).every((v, i) => v === ling('sh', 'low', SR, 2)[i])).toBe(false);
  });

  it('every everyday sound sits at the common level, and 있음·없음 plays it 20 or 30 dB under it', () => {
    for (const sound of SOUND_IDS) {
      const x = render({ type: 'sound', sound, seed: 1 }, SR);
      expect(Math.abs(db(activeRms(x, SR) / NOMINAL)), sound).toBeLessThan(1);
      expect(Math.max(...x.map(Math.abs)), sound).toBeLessThanOrEqual(0.95 + 1e-6);
      for (const gainDb of [-20, -30]) {
        const q = render({ type: 'sound', sound, seed: 1, gainDb, window: DETECT_WINDOW }, SR);
        expect(Math.abs(db(activeRms(q, SR) / NOMINAL) - gainDb), `${sound} ${gainDb}`).toBeLessThan(1);
      }
    }
  });

  it('있음·없음: a sound and a quiet window are the same length, so time gives nothing away', () => {
    const detect = SOUNDS.filter((x) => x.step === 'detect');
    const lengths = new Set(specs(detect).map((s) => render(s, SR).length));
    expect(lengths).toEqual(new Set([Math.round(DETECT_WINDOW * SR)]));
    const none = detect.find((x) => x.answer === '없음')!;
    expect(render((none.src as { spec: SynthSpec }).spec, SR).every((v) => v === 0)).toBe(true);
    expect(detect.filter((x) => x.answer === '없음').length).toBe(4);
  });

  it('소리 수: n beeps or knocks are n separate bursts; long and short are clearly apart', () => {
    for (let n = 1; n <= 4; n++) {
      expect(bursts(render({ type: 'beeps', n, hz: 1000, seed: n }, SR), SR), `beeps ${n}`).toHaveLength(n);
      expect(bursts(render({ type: 'knocks', n, seed: 20 + n }, SR), SR), `knocks ${n}`).toHaveLength(n);
    }
    const long = bursts(render({ type: 'beeps', n: 1, hz: 600, long: true, seed: 1 }, SR), SR)[0]!;
    const short = bursts(render({ type: 'beeps', n: 1, hz: 600, seed: 1 }, SR), SR)[0]!;
    expect(long).toBeGreaterThan(0.9);
    expect(short).toBeLessThan(0.25);
  });

  it('초인종 is two notes, 알람 is beeps in fours, 경적 two blasts', () => {
    expect(bursts(render({ type: 'sound', sound: 'alarm', seed: 1 }, SR), SR)).toHaveLength(8);
    expect(bursts(render({ type: 'sound', sound: 'horn', seed: 1 }, SR), SR)).toHaveLength(2);
    const ding = render({ type: 'sound', sound: 'doorbell', seed: 1 }, SR);
    expect(bandShare(ding, SR, 480, 720)).toBeGreaterThan(0.6); // 딩 (E5) and 동 (C5): the fundamentals carry the sound
  });

  it('soundSpan finds where the sound is in a window', () => {
    const x = render({ type: 'sound', sound: 'knock', seed: 11, gainDb: -30, window: DETECT_WINDOW }, SR);
    const span = soundSpan(x, SR)!;
    expect(span.from).toBeGreaterThanOrEqual(0.39);
    expect(span.to).toBeLessThanOrEqual(DETECT_WINDOW);
    expect(soundSpan(new Float32Array(100), SR)).toBeNull();
  });
});

describe('Ling-6', () => {
  it('쉬 sits in 2–4 kHz, 스 above 4 kHz, 음 below 600 Hz', () => {
    expect(bandShare(ling('sh', 'low', SR, 3), SR, 1800, 4300)).toBeGreaterThan(0.8);
    expect(bandShare(ling('s', 'low', SR, 3), SR, 3800, 8000)).toBeGreaterThan(0.8);
    expect(bandShare(ling('m', 'low', SR, 3), SR, 0, 600)).toBeGreaterThan(0.85);
  });

  it('아·이·우 carry the reference formants of each voice (measured with the speaking unit\'s own analyser)', () => {
    for (const voice of ['low', 'high'] as const) {
      const set = voice === 'low' ? 'm' : 'f';
      for (const [id, v] of [['a', 'ㅏ'], ['i', 'ㅣ'], ['u', 'ㅜ']] as const) {
        const x = ling(id, voice, 48_000, 5);
        const mid = x.subarray(Math.round(0.3 * 48_000), Math.round(0.3 * 48_000) + 2048);
        const got = formants(mid, 48_000);
        const ref = REF[set][v];
        expect(got, `${voice} ${v}`).not.toBeNull();
        expect(Math.abs(got!.f1 - ref.f1) / ref.f1, `${voice} ${v} F1 ${got!.f1}`).toBeLessThan(0.2);
        expect(Math.abs(got!.f2 - ref.f2) / ref.f2, `${voice} ${v} F2 ${got!.f2}`).toBeLessThan(0.15);
      }
    }
  });

  it('every Ling item (and the quiet ones) lasts the same 1.4 s', () => {
    const ling = SHAPES.filter((x) => x.step === 'ling');
    expect(ling).toHaveLength(14);
    expect(new Set(specs(ling).map((s) => render(s, SR).length))).toEqual(new Set([Math.round(1.4 * SR)]));
  });
});
