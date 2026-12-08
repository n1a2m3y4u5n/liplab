import { activeRms, mixEnvelopes, mixTracks } from '../audio/mix';
import { butter, fade, filter, mixInto, NOMINAL, peak, rms, setLevel } from './dsp';
import { rng } from './rand';

/**
 * L6 실생활: the same recorded sentence, changed on the device at play time (no new audio files).
 *
 * - 전화 음질: what a phone line keeps — 300–3400 Hz (4th-order Butterworth both sides), a fast compressor that
 *   flattens loud and soft, and 8-bit μ-law coding (the grain of an 8 kHz telephone channel).
 * - 안내 방송: a three-note chime first, then the sentence; both through a horn speaker (250–4500 Hz, a little
 *   overdrive) into a large hall (feedback-delay reverb, about 1.6 s to fade by 60 dB).
 * - 소음: multi-talker babble built from six other recorded sentences in four voices, looped out of step, mixed at a set
 *   speech-to-babble ratio (audio/mix: SNR from the active speech level).
 *
 * Every chain ends at the units' common level (dsp NOMINAL). Pure functions; the screen turns the result into an
 * AudioBuffer.
 */
export const PHONE = {
  lo: 300,
  hi: 3400,
  order: 4 as const,
  comp: { thresholdDb: -18, ratio: 4, attackMs: 4, releaseMs: 70 },
  mu: 255,
  bits: 8,
} as const;

export const PA = {
  lo: 250,
  hi: 4500,
  drive: 2.2,
  reverb: { rt60: 1.6, wet: 0.4, predelayMs: 28, damp: 0.3 },
  chime: { notes: [523.25, 659.25, 783.99], step: 0.42, after: 0.55 },
} as const;

export const BABBLE = { talkers: 6, seconds: 8, lead: 0.6, tail: 0.45 } as const;

// ---- phone -------------------------------------------------------------------------------------------------------------

export function bandLimit(x: Float32Array, sr: number, lo: number, hi: number, order: 2 | 4 = 4): Float32Array {
  return filter(x, [...butter('hp', lo, sr, order), ...butter('lp', Math.min(hi, sr * 0.45), sr, order)]);
}

/**
 * Feed-forward compressor on a peak envelope (attack/release): above the threshold (dB under the signal's own peak),
 * level changes are divided by `ratio`.
 */
export function compress(x: Float32Array, sr: number, o: { thresholdDb: number; ratio: number; attackMs: number; releaseMs: number }): Float32Array {
  const thr = (peak(x) || 1) * Math.pow(10, o.thresholdDb / 20);
  const att = Math.exp(-1 / ((o.attackMs / 1000) * sr));
  const rel = Math.exp(-1 / ((o.releaseMs / 1000) * sr));
  const out = new Float32Array(x.length);
  let env = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]!);
    env = a > env ? att * env + (1 - att) * a : rel * env + (1 - rel) * a;
    const g = env > thr ? Math.pow(env / thr, 1 / o.ratio - 1) : 1;
    out[i] = x[i]! * g;
  }
  return out;
}

/** μ-law encode → `bits`-bit quantise → decode (the telephone channel's companding). Input is scaled into ±0.98 first. */
export function muLaw(x: Float32Array, mu: number = PHONE.mu, bits: number = PHONE.bits): Float32Array {
  const p = peak(x) || 1;
  const s = p > 0.98 ? 0.98 / p : 1;
  const steps = Math.pow(2, bits - 1) - 1;
  const ln = Math.log1p(mu);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = x[i]! * s;
    const y = (Math.sign(v) * Math.log1p(mu * Math.abs(v))) / ln;
    const q = Math.round(y * steps) / steps;
    out[i] = ((Math.sign(q) * (Math.pow(1 + mu, Math.abs(q)) - 1)) / mu) / s;
  }
  return out;
}

export function telephone(x: Float32Array, sr: number): Float32Array {
  const band = bandLimit(x, sr, PHONE.lo, PHONE.hi, PHONE.order);
  const squeezed = compress(band, sr, PHONE.comp);
  return setLevel(muLaw(setLevel(squeezed, sr), PHONE.mu, PHONE.bits), sr);
}

// ---- announcement ------------------------------------------------------------------------------------------------------

/** Freeverb-style hall: 8 damped feedback combs in parallel, 4 allpasses in series; comb feedback set from RT60. */
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASS = [556, 441, 341, 225];

/** The reverberant tail alone (wet only), `x.length + rt60` long. */
export function hall(x: Float32Array, sr: number, o: { rt60: number; predelayMs: number; damp: number }): Float32Array {
  const scale = sr / 44_100;
  const pre = Math.round((o.predelayMs / 1000) * sr);
  const n = x.length + pre + Math.round(o.rt60 * sr);
  const input = new Float32Array(n);
  input.set(x, pre);
  const wet = new Float32Array(n);
  for (const d0 of COMBS) {
    const d = Math.max(1, Math.round(d0 * scale));
    const g = Math.pow(10, (-3 * d) / (o.rt60 * sr));
    const line = new Float32Array(d);
    let idx = 0, lp = 0;
    for (let i = 0; i < n; i++) {
      const y = line[idx]!;
      lp = y * (1 - o.damp) + lp * o.damp;
      line[idx] = input[i]! + lp * g;
      wet[i]! += y;
      idx = (idx + 1) % d;
    }
  }
  let cur = wet;
  for (const d0 of ALLPASS) {
    const d = Math.max(1, Math.round(d0 * scale));
    const line = new Float32Array(d);
    const next = new Float32Array(n);
    let idx = 0;
    for (let i = 0; i < n; i++) {
      const b = line[idx]!;
      next[i] = -cur[i]! + b;
      line[idx] = cur[i]! + b * 0.5;
      idx = (idx + 1) % d;
    }
    cur = next;
  }
  return cur;
}

/** The three-note chime before an announcement (딩동댕, rising), soft vibraphone-like bars. */
export function chime(sr: number, o: { notes: readonly number[]; step: number } = PA.chime): Float32Array {
  const out = new Float32Array(Math.round((o.step * (o.notes.length - 1) + 1.1) * sr));
  o.notes.forEach((f, k) => {
    const at = Math.round(k * o.step * sr);
    for (let i = 0; at + i < out.length; i++) {
      const t = i / sr;
      const v = Math.exp(-t / 0.45) * Math.sin(2 * Math.PI * f * t) + 0.25 * Math.exp(-t / 0.12) * Math.sin(2 * Math.PI * f * 4 * t);
      out[at + i]! += v * Math.min(1, i / (0.003 * sr));
    }
  });
  return fade(out, sr, 30);
}

/**
 * Chime, a pause, the sentence; then the speaker and the hall. `offset` is where the sentence starts in the result
 * (seconds), so a keyword can still be replayed on its own.
 */
export function announce(x: Float32Array, sr: number): { out: Float32Array; offset: number } {
  const ch = setLevel(chime(sr), sr, NOMINAL * 0.6);
  const start = Math.round((PA.chime.step * (PA.chime.notes.length - 1) + PA.chime.after) * sr);
  const dry = new Float32Array(start + x.length);
  mixInto(dry, ch, 0);
  mixInto(dry, setLevel(Float32Array.from(x), sr), start);
  // horn speaker: band-limited and a little overdriven
  const band = bandLimit(dry, sr, PA.lo, PA.hi, 2);
  const p = peak(band) || 1;
  const k = Math.tanh(PA.drive);
  for (let i = 0; i < band.length; i++) band[i] = Math.tanh((PA.drive * band[i]!) / p) / k;
  const tail = hall(band, sr, PA.reverb);
  const wetGain = (PA.reverb.wet / (1 - PA.reverb.wet)) * ((rms(band) || 1) / (rms(tail) || 1));
  const out = new Float32Array(tail.length);
  out.set(band);
  for (let i = 0; i < tail.length; i++) out[i]! += tail[i]! * wetGain;
  return { out: setLevel(fade(out, sr, 20), sr), offset: start / sr };
}

// ---- babble ------------------------------------------------------------------------------------------------------------

/** A clip without its silent lead-in and tail (frames within 35 dB of the loudest). */
function trim(x: Float32Array, sr: number): Float32Array {
  const win = Math.max(1, Math.round(0.01 * sr));
  const pw: number[] = [];
  for (let i = 0; i + win <= x.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += x[j]! * x[j]!;
    pw.push(s / win);
  }
  const top = Math.max(...pw, 0);
  const a = pw.findIndex((p) => p > top * 3e-4);
  const b = pw.length - 1 - [...pw].reverse().findIndex((p) => p > top * 3e-4);
  return a < 0 ? x : x.subarray(a * win, (b + 1) * win);
}

/**
 * Multi-talker babble, `seconds` long and loopable: each talker's sentence is repeated with short random pauses from a
 * random starting point, written round the buffer (so the end runs into the start without a click), every talker at the
 * same active level; the sum is set to RMS 0.1.
 */
export function babble(talkers: Float32Array[], sr: number, seconds: number = BABBLE.seconds, seed = 1): Float32Array {
  const r = rng(seed);
  const n = Math.round(seconds * sr);
  const out = new Float32Array(n);
  for (const raw of talkers) {
    const x = trim(raw, sr);
    if (!x.length) continue;
    const g = 0.1 / (activeRms(x, sr) || 1);
    let pos = Math.floor(r() * n);
    let written = 0;
    while (written < n) {
      for (let i = 0; i < x.length && written < n; i++, written++) out[(pos + i) % n]! += x[i]! * g;
      const pause = Math.round((0.08 + r() * 0.22) * sr);
      pos = (pos + x.length + pause) % n;
      written += pause;
    }
  }
  const level = rms(out) || 1;
  for (let i = 0; i < n; i++) out[i]! *= 0.1 / level;
  return out;
}

/** The sentence in babble at `snr` dB (speech active level − babble level), with bar heights for speech and floor. */
export function inBabble(x: Float32Array, bed: Float32Array, sr: number, snr: number, seed = 1, bins = 64) {
  const offset = Math.floor(rng(seed)() * Math.max(1, bed.length - 1));
  const t = mixTracks(setLevel(Float32Array.from(x), sr), bed, sr, snr, { lead: BABBLE.lead, tail: BABBLE.tail, offset });
  return { out: t.mix, offset: BABBLE.lead, ...mixEnvelopes(t.mix, t.noise, sr, bins) };
}
