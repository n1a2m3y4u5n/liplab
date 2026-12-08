import { REF } from '../speak/formants';
import { bandpass, butter, fade, filter, fromDb, lowpass, mixInto, NOMINAL, pad, setLevel } from './dsp';
import { rng } from './rand';
import type { LingId, SoundId, SynthSpec } from './sounds';

/**
 * Sounds made on the device ('기계로 만든 소리'): the L0 everyday sounds and the Ling-6 six. Each generator is a few
 * lines of plain synthesis — bells as decaying partials, a trill, bubbles as rising blips, knocks as damped low
 * resonances, vowels through formant resonators — seeded, so the same item always sounds the same (and a test can say
 * so). Everything is set to the units' common level (dsp NOMINAL) before any `gainDb`.
 *
 * They are stand-ins that carry the cues people listen for (two falling notes, a fast trill, a rising hiss), not
 * recordings of real appliances, and the screens say so.
 */
const TAU = Math.PI * 2;
const LEAD = 0.25;
const TAIL = 0.35;

type R = () => number;

/** A struck bell: partials at `ratios` × f, each decaying faster than the one below. */
function bell(out: Float32Array, sr: number, t0: number, f: number, ratios: number[], amps: number[], tau: number, gain = 1) {
  const n = Math.min(out.length - Math.round(t0 * sr), Math.round(tau * 6 * sr));
  const at = Math.round(t0 * sr);
  const attack = Math.round(0.004 * sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    for (let k = 0; k < ratios.length; k++) v += amps[k]! * Math.exp(-t / (tau / (1 + k * 0.7))) * Math.sin(TAU * f * ratios[k]! * t);
    out[at + i]! += gain * v * Math.min(1, i / attack);
  }
}

/** A plain tone with a little 3rd harmonic (a buzzer's beep), raised-cosine edges. */
function tone(out: Float32Array, sr: number, t0: number, dur: number, f: number, gain = 1, third = 0.2) {
  const at = Math.round(t0 * sr);
  const n = Math.round(dur * sr);
  const edge = Math.max(1, Math.round(0.008 * sr));
  for (let i = 0; i < n && at + i < out.length; i++) {
    const e = Math.min(1, i / edge, (n - 1 - i) / edge);
    const t = i / sr;
    out[at + i]! += gain * e * (Math.sin(TAU * f * t) + third * Math.sin(TAU * 3 * f * t));
  }
}

const buf = (sr: number, seconds: number) => new Float32Array(Math.round(seconds * sr));
const vary = (r: R, spread: number) => 1 + (r() - 0.5) * 2 * spread;

function doorbell(sr: number, r: R) {
  const k = vary(r, 0.04);
  const out = buf(sr, 1.9);
  // 딩 (E5) then 동 (C5): a falling major third
  bell(out, sr, 0, 659.25 * k, [1, 2, 3, 4.07], [1, 0.32, 0.16, 0.05], 0.75);
  bell(out, sr, 0.5 + r() * 0.06, 523.25 * k, [1, 2, 3, 4.07], [1, 0.32, 0.16, 0.05], 0.95);
  return out;
}

function phone(sr: number, r: R) {
  const k = vary(r, 0.04);
  const out = buf(sr, 2.3);
  // a clapper between two bells, ~22 strikes a second, two rings
  const rate = 21 + r() * 3;
  for (const start of [0, 1.25]) {
    for (let j = 0, t = start; t < start + 0.95; j++, t += 1 / rate) {
      bell(out, sr, t, (j % 2 ? 1420 : 1180) * k, [1, 2.71], [1, 0.3], 0.06, 0.8);
    }
  }
  return out;
}

function microwave(sr: number, r: R) {
  const out = buf(sr, 1.9);
  // 땡: one strike, inharmonic partials of a small bell, long ring
  bell(out, sr, 0, 1568 * vary(r, 0.04), [1, 2.76, 5.4, 8.93], [1, 0.45, 0.2, 0.06], 0.6);
  return out;
}

function alarm(sr: number, r: R) {
  const f = 2000 * vary(r, 0.05);
  const out = buf(sr, 1.6);
  // 삐삐삐삐, twice
  for (const g of [0, 0.88]) for (let b = 0; b < 4; b++) tone(out, sr, g + b * 0.16, 0.09, f, 1, 0.25);
  return out;
}

function kettle(sr: number, r: R) {
  const out = buf(sr, 2.0);
  const f0 = 1850 * vary(r, 0.05);
  const noise = new Float32Array(out.length);
  for (let i = 0; i < noise.length; i++) noise[i] = r() * 2 - 1;
  const breath = filter(noise, [bandpass(f0, sr, 6), bandpass(f0, sr, 6)]);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const swell = Math.min(1, t / 0.75) ** 2 * Math.min(1, (out.length - i) / (0.12 * sr));
    const f = f0 * (1 + 0.03 * Math.min(1, t / 1.5)) * (1 + 0.012 * Math.sin(TAU * 5.5 * t));
    ph += (TAU * f) / sr;
    out[i] = swell * (Math.sin(ph) + 1.6 * breath[i]!);
  }
  return out;
}

function boil(sr: number, r: R) {
  const out = buf(sr, 2.2);
  // a low simmer under it
  const noise = new Float32Array(out.length);
  for (let i = 0; i < noise.length; i++) noise[i] = r() * 2 - 1;
  const rumble = filter(noise, [lowpass(320, sr), lowpass(320, sr)]);
  for (let i = 0; i < out.length; i++) out[i] = rumble[i]! * 0.5;
  // bubbles: short blips whose pitch rises as they pop, at random moments
  const count = Math.round(2.2 * (24 + r() * 8));
  for (let b = 0; b < count; b++) {
    const t0 = r() * 2.1;
    const f0 = 350 * Math.pow(3, r()) * vary(r, 0.02);
    const len = 0.015 + r() * 0.03;
    const amp = 0.25 + r() * 0.75;
    const at = Math.round(t0 * sr);
    let ph = 0;
    for (let i = 0; i < len * sr && at + i < out.length; i++) {
      const t = i / sr;
      ph += (TAU * f0 * (1 + 0.9 * (t / len))) / sr;
      out[at + i]! += amp * Math.exp(-t / (len / 3)) * Math.sin(ph);
    }
  }
  return fade(out, sr, 120);
}

/** One knock: damped low resonances of a wooden door and a short click. */
function knockAt(out: Float32Array, sr: number, t0: number, r: R, gain = 1) {
  const modes: [number, number, number][] = [[115, 0.055, 1], [290, 0.032, 0.7], [880, 0.012, 0.3], [2400, 0.004, 0.15]];
  const at = Math.round(t0 * sr);
  const n = Math.round(0.3 * sr);
  const w = vary(r, 0.04);
  const phase = modes.map(() => r() * TAU);
  for (let i = 0; i < n && at + i < out.length; i++) {
    const t = i / sr;
    let v = 0;
    modes.forEach(([f, tau, a], k) => { v += a * Math.exp(-t / tau) * Math.sin(TAU * f * w * t + phase[k]!); });
    if (i < 0.002 * sr) v += (r() * 2 - 1) * 0.6;
    out[at + i]! += gain * v;
  }
}

function knock(sr: number, r: R) {
  const out = buf(sr, 0.95);
  for (let k = 0; k < 3; k++) knockAt(out, sr, k * 0.19 + (r() - 0.5) * 0.02, r, k === 1 ? 0.9 : 1);
  return out;
}

function horn(sr: number, r: R) {
  const k = vary(r, 0.03);
  const out = buf(sr, 1.0);
  // two blasts of a two-note horn (about G#4 + C5), buzzy: harmonics falling as 1/n
  for (const [start, dur] of [[0, 0.36], [0.52, 0.4]] as const) {
    const at = Math.round(start * sr), n = Math.round(dur * sr), edge = Math.round(0.012 * sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const e = Math.min(1, i / edge, (n - 1 - i) / (edge * 2));
      let v = 0;
      for (const f of [415 * k, 523 * k]) for (let h = 1; h <= 10; h++) v += Math.sin(TAU * f * h * t * (1 - 0.01 * Math.exp(-t / 0.04))) / h;
      out[at + i]! += e * v;
    }
  }
  return out;
}

const SOUND: Record<SoundId, (sr: number, r: R) => Float32Array> = { doorbell, phone, microwave, alarm, kettle, boil, knock, horn };

/** n beeps (or one long/short one), evenly spaced and easy to count. */
function beeps(sr: number, n: number, hz: number, long = false) {
  const dur = n === 1 ? (long ? 1.1 : 0.18) : 0.16;
  const gap = 0.34;
  const out = buf(sr, n * dur + (n - 1) * gap);
  for (let b = 0; b < n; b++) tone(out, sr, b * (dur + gap), dur, hz, 1, 0.15);
  return out;
}

function knocks(sr: number, n: number, r: R) {
  const out = buf(sr, (n - 1) * 0.36 + 0.3);
  for (let k = 0; k < n; k++) knockAt(out, sr, k * 0.36 + (r() - 0.5) * 0.015, r);
  return out;
}

// ---- Ling-6 -----------------------------------------------------------------------------------------------------------

/** The two synthetic talkers: a low voice (the adult male reference formants) and a high one (adult female). */
export const LING_VOICE = { low: { f0: 120, set: 'm' as const, f3: 2500 }, high: { f0: 210, set: 'f' as const, f3: 2900 } };
export const LING_SECONDS = 0.8;

/** A tilted glottal pulse train with a little jitter and a falling contour, `seconds` long. */
function glottal(sr: number, f0: number, seconds: number, r: R): Float32Array {
  const x = new Float32Array(Math.round(seconds * sr));
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / seconds / sr;
    ph += (f0 * (1.02 - 0.06 * t) * (1 + (r() - 0.5) * 0.004)) / sr;
    if (ph >= 1) { ph -= 1; x[i] = 1; }
  }
  // a real glottal source falls about 12 dB per octave
  for (let pass = 0; pass < 2; pass++) { let prev = 0; for (let i = 0; i < x.length; i++) { prev = x[i]! + 0.98 * prev; x[i] = prev; } }
  // remove the DC the integrators build up
  return filter(x, [{ b0: 1, b1: -1, b2: 0, a1: -0.995, a2: 0 }]);
}

/** Two-pole resonators in cascade (a formant each). */
function resonate(x: Float32Array, sr: number, formants: [number, number][]): Float32Array {
  let cur = x;
  for (const [fc, bw] of formants) {
    const rr = Math.exp((-Math.PI * bw) / sr), th = (TAU * fc) / sr;
    cur = filter(cur, [{ b0: 1 - rr, b1: 0, b2: 0, a1: -2 * rr * Math.cos(th), a2: rr * rr }]);
  }
  return cur;
}

function noise(sr: number, seconds: number, r: R): Float32Array {
  const x = new Float32Array(Math.round(seconds * sr));
  for (let i = 0; i < x.length; i++) x[i] = (r() + r() + r() + r() - 2) * 1.73;
  return x;
}

export function ling(id: LingId, voice: 'low' | 'high', sr: number, seed: number): Float32Array {
  const r = rng(seed);
  const v = LING_VOICE[voice];
  let out: Float32Array;
  if (id === 'sh' || id === 's') {
    // 쉬: hiss around 2–4 kHz; 스: 4–8 kHz (above Nyquist-safe limits at 16 kHz, the band shrinks with it)
    const [lo, hi] = id === 'sh' ? [2000, 4000] : [4000, Math.min(8000, sr * 0.45)];
    out = filter(noise(sr, LING_SECONDS, r), [...butter('hp', lo, sr, 4), ...butter('lp', hi, sr, 4)]);
  } else if (id === 'm') {
    // 음: a nasal murmur, one strong low resonance and the rest damped away
    const src = glottal(sr, v.f0, LING_SECONDS, r);
    out = filter(resonate(src, sr, [[250, 60], [1200, 250], [2300, 300]]), butter('lp', 600, sr, 4));
  } else {
    const ref = REF[v.set][id === 'a' ? 'ㅏ' : id === 'i' ? 'ㅣ' : 'ㅜ'];
    out = resonate(glottal(sr, v.f0, LING_SECONDS, r), sr, [[ref.f1, 70], [ref.f2, 100], [v.f3, 140], [3500, 200]]);
  }
  return setLevel(fade(out, sr, 40), sr);
}

/** The buffer for one item at sample rate `sr`: lead + sound + tail, at the nominal level (+ gainDb). */
export function render(spec: SynthSpec, sr: number): Float32Array {
  if (spec.type === 'silence') return new Float32Array(Math.round(spec.seconds * sr));
  if (spec.type === 'ling') return pad(ling(spec.ling, spec.voice, sr, spec.seed), sr, LEAD, TAIL);
  const r = rng(spec.seed * 7919 + 1);
  let core: Float32Array;
  if (spec.type === 'beeps') core = beeps(sr, spec.n, spec.hz, spec.long);
  else if (spec.type === 'knocks') core = knocks(sr, spec.n, r);
  else core = SOUND[spec.sound](sr, r);
  setLevel(core, sr, NOMINAL);
  if (spec.type === 'sound' && spec.gainDb) for (let i = 0; i < core.length; i++) core[i]! *= fromDb(spec.gainDb);
  if (spec.type === 'sound' && spec.window) {
    // a fixed window, the sound starting somewhere between 0.4 s and the latest moment it still fits
    const out = new Float32Array(Math.round(spec.window * sr));
    const latest = Math.max(0.4, spec.window - 0.3 - core.length / sr);
    mixInto(out, core, Math.round((0.4 + r() * (latest - 0.4)) * sr));
    return out;
  }
  return pad(core, sr, LEAD, TAIL);
}

/** Where the sound is inside a rendered buffer (seconds), for marking it once the answer is in. */
export function soundSpan(x: Float32Array, sr: number): { from: number; to: number } | null {
  const win = Math.max(1, Math.round(0.01 * sr));
  let first = -1, last = -1, top = 0;
  const frames: number[] = [];
  for (let i = 0; i + win <= x.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += x[j]! * x[j]!;
    frames.push(s / win);
    top = Math.max(top, s / win);
  }
  if (top === 0) return null;
  frames.forEach((p, k) => {
    if (p > top * 1e-3) { if (first < 0) first = k; last = k; }
  });
  return { from: (first * win) / sr, to: ((last + 1) * win) / sr };
}
