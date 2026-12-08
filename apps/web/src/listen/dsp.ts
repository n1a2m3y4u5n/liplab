import { activeRms } from '../audio/mix';

/**
 * Small DSP kit for the sounds made on the device (L0, Ling-6) and the L6 conditions (전화, 방송, 소음). Pure functions
 * on Float32Array, so every chain can be measured in a unit test without Web Audio. Loaded lazily with the practice
 * screen, never in the entry bundle.
 */
const TAU = Math.PI * 2;

export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

/** RBJ cookbook low-pass. Q = 1/√2 is one Butterworth section. */
export function lowpass(fc: number, sr: number, q = Math.SQRT1_2): Biquad {
  const w = (TAU * fc) / sr, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
  return { b0: (1 - cos) / 2 / a0, b1: (1 - cos) / a0, b2: (1 - cos) / 2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}
export function highpass(fc: number, sr: number, q = Math.SQRT1_2): Biquad {
  const w = (TAU * fc) / sr, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
  return { b0: (1 + cos) / 2 / a0, b1: -(1 + cos) / a0, b2: (1 + cos) / 2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}
/** Band-pass with 0 dB at the centre. */
export function bandpass(fc: number, sr: number, q: number): Biquad {
  const w = (TAU * fc) / sr, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
  return { b0: alpha / a0, b1: 0, b2: -alpha / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

/** Butterworth sections for order 2 or 4 (4: two sections with Q 0.541 and 1.307). */
export function butter(kind: 'lp' | 'hp', fc: number, sr: number, order: 2 | 4 = 4): Biquad[] {
  const qs = order === 4 ? [0.5411961, 1.3065630] : [Math.SQRT1_2];
  return qs.map((q) => (kind === 'lp' ? lowpass(fc, sr, q) : highpass(fc, sr, q)));
}

/** Run a cascade of biquads over a signal (a new array; direct form I). */
export function filter(x: Float32Array, cs: Biquad[]): Float32Array {
  let cur = x;
  for (const c of cs) {
    const y = new Float32Array(cur.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < cur.length; i++) {
      const v = cur[i]!;
      const o = c.b0 * v + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = o;
      y[i] = o;
    }
    cur = y;
  }
  return cur;
}

/** The cascade's gain at `f` Hz (linear), from its transfer function: what the tests and the copy quote. */
export function gainAt(cs: Biquad[], f: number, sr: number): number {
  const w = (TAU * f) / sr;
  let g = 1;
  for (const c of cs) {
    const re = (z: number[]) => z[0]! + z[1]! * Math.cos(w) + z[2]! * Math.cos(2 * w);
    const im = (z: number[]) => -(z[1]! * Math.sin(w) + z[2]! * Math.sin(2 * w));
    const num = [c.b0, c.b1, c.b2], den = [1, c.a1, c.a2];
    g *= Math.hypot(re(num), im(num)) / Math.hypot(re(den), im(den));
  }
  return g;
}

export const toDb = (g: number) => 20 * Math.log10(Math.max(g, 1e-12));
export const fromDb = (db: number) => Math.pow(10, db / 20);

export function rms(x: Float32Array): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, x.length));
}
export function peak(x: Float32Array): number {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]!));
  return p;
}

/**
 * The level every sound in the units is set to: active RMS 0.1 (−20 dBFS), about where the voice clips sit. A level
 * named elsewhere ("20 dB 작게") is relative to this, so it moves with the device volume.
 */
export const NOMINAL = 0.1;

/** Scale to an active RMS (frames within 30 dB of the loudest), then pull the peak under 0.95 if needed. */
export function setLevel(x: Float32Array, sr: number, target = NOMINAL): Float32Array {
  const a = activeRms(x, sr);
  if (a <= 0) return x;
  let g = target / a;
  const p = peak(x) * g;
  if (p > 0.95) g *= 0.95 / p;
  for (let i = 0; i < x.length; i++) x[i]! *= g;
  return x;
}

/** Raised-cosine fade in/out of `ms` at both ends, in place. */
export function fade(x: Float32Array, sr: number, ms = 10): Float32Array {
  const n = Math.min(Math.floor(x.length / 2), Math.round((ms / 1000) * sr));
  for (let i = 0; i < n; i++) {
    const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
    x[i]! *= g;
    x[x.length - 1 - i]! *= g;
  }
  return x;
}

/** `x` with `lead` seconds of silence before and `tail` after. */
export function pad(x: Float32Array, sr: number, lead: number, tail: number): Float32Array {
  const a = Math.round(lead * sr);
  const out = new Float32Array(a + x.length + Math.round(tail * sr));
  out.set(x, a);
  return out;
}

/** Add `src` into `dst` from sample `at` (clipped at the end), scaled by `g`. */
export function mixInto(dst: Float32Array, src: Float32Array, at: number, g = 1) {
  for (let i = 0; i < src.length; i++) {
    const j = at + i;
    if (j >= 0 && j < dst.length) dst[j]! += src[i]! * g;
  }
}
