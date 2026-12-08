/**
 * Audio for the sound check. Builds on audio/engine (shared context, decode cache, Playback shape)
 * and adds: clip lookup with voice fallback, synthesized Ling sounds, a live-gain player for the
 * level calibration, and one-buffer digits-in-noise stimuli with RMS-true SNR.
 */
import clips from '../../data/devClips.json';
import { audioContext, haptic, load, play, unlock, type Playback } from '../../audio/engine';

export type Voice = 'f1' | 'm1' | 'f2' | 'm2' | 'm3';
type ClipIndex = Record<string, Partial<Record<Voice, { id: string; ms: number }>>>;
const CLIPS = clips as unknown as ClipIndex;

/** m3 is the old library's "검사용" voice: one steady male voice for the whole check. */
export const CHECK_VOICES: Voice[] = ['m3', 'f1', 'm1'];
export const LING_VOICES: Voice[] = ['f1', 'm1'];
export const DIGIT_VOICES: Voice[] = ['m1', 'f1'];
export const NOISE_URL = '/dev-sound/noise/ssn.ogg';

export function clipUrlFor(text: string, voices: Voice[]): string | null {
  const e = CLIPS[text];
  if (!e) return null;
  for (const v of voices) {
    const c = e[v];
    if (c) return `/dev-sound/${c.id}.ogg`;
  }
  return null;
}

export function loadText(text: string, voices: Voice[]): Promise<AudioBuffer> {
  const url = clipUrlFor(text, voices);
  return url ? load(url) : Promise.reject(new Error(`no clip for ${text}`));
}

export const dbToGain = (db: number) => Math.pow(10, db / 20);

/** [start, end) sample range of the audible part (frames within 30 dB of the loudest). */
export function activeRange(buf: AudioBuffer): [number, number] {
  const d = buf.getChannelData(0);
  const win = Math.max(1, Math.floor(buf.sampleRate * 0.01));
  const e: number[] = [];
  for (let i = 0; i + win <= d.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += d[j] * d[j];
    e.push(s / win);
  }
  const peak = Math.max(...e, 1e-12);
  const a = e.findIndex((v) => v > peak * 1e-3);
  const b = e.length - 1 - [...e].reverse().findIndex((v) => v > peak * 1e-3);
  if (a < 0) return [0, d.length];
  return [a * win, Math.min(d.length, (b + 1) * win)];
}

/** RMS over the speech-active frames only, so short and long clips compare fairly. */
export function activeRms(buf: AudioBuffer): number {
  const d = buf.getChannelData(0);
  const win = Math.max(1, Math.floor(buf.sampleRate * 0.02));
  const frames: number[] = [];
  for (let i = 0; i + win <= d.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += d[j] * d[j];
    frames.push(s / win);
  }
  const peak = Math.max(...frames, 1e-12);
  const act = frames.filter((f) => f > peak * 0.01);
  return Math.sqrt(act.reduce((a, b) => a + b, 0) / Math.max(1, act.length));
}

// ── Synthesized Ling sounds ─────────────────────────────────────────────────────────────────
/*
 * SYNTHESIZED, NOT RECORDED. The old clip library (manifest v2) has 아·우·이 but no 쉬, 스 or 음,
 * so these three are generated here with plain DSP and labelled "합성 소리" on screen:
 *   쉬 /ʃ/  white noise band-limited to ≈1.8–4.5 kHz (2× 2nd-order HP + 2× LP, 24 dB/oct skirts)
 *   스 /s/  white noise band-limited to ≈4–9 kHz
 *   음 /m/  a 190 Hz harmonic hum (5 partials, slight 5 Hz vibrato) low-passed at 500 Hz: a nasal murmur
 * Levels follow conversational Ling-6 practice relative to the recorded vowel: 음 −4 dB, 쉬 −6 dB,
 * 스 −10 dB (the /s/ is the softest of the six). Replace with recorded tokens when the new voice set lands.
 */
export type SynthLing = '쉬' | '스' | '음';
const SYNTH_LEVEL_DB: Record<SynthLing, number> = { 음: -4, 쉬: -6, 스: -10 };

function biquad(x: Float32Array, type: 'lp' | 'hp', f: number, sr: number) {
  const w = (2 * Math.PI * f) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const [b0, b1, b2] = type === 'lp' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const y = (b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = xi; y2 = y1; y1 = y;
    x[i] = y;
  }
}

function fade(x: Float32Array, sr: number, attack: number, release: number) {
  const a = Math.floor(attack * sr);
  const r = Math.floor(release * sr);
  for (let i = 0; i < a; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
  for (let i = 0; i < r; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / r);
}

export function synthLing(kind: SynthLing, refRms: number): AudioBuffer {
  const c = audioContext();
  const sr = c.sampleRate;
  const dur = kind === '음' ? 0.78 : 0.72;
  const n = Math.floor(dur * sr);
  const x = new Float32Array(n);
  if (kind === '음') {
    const amps = [1, 0.55, 0.22, 0.08, 0.03];
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const f0 = 190 * (1 + 0.008 * Math.sin((2 * Math.PI * 5 * i) / sr));
      ph += (2 * Math.PI * f0) / sr;
      let s = 0;
      for (let k = 0; k < amps.length; k++) s += amps[k] * Math.sin((k + 1) * ph);
      x[i] = s;
    }
    biquad(x, 'lp', 500, sr);
    biquad(x, 'lp', 500, sr);
  } else {
    for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1;
    const [lo, hi] = kind === '쉬' ? [1800, 4500] : [4000, Math.min(9000, sr / 2 - 1000)];
    biquad(x, 'hp', lo, sr); biquad(x, 'hp', lo, sr);
    biquad(x, 'lp', hi, sr); biquad(x, 'lp', hi, sr);
  }
  fade(x, sr, kind === '음' ? 0.06 : 0.05, 0.12);
  let s = 0;
  for (let i = 0; i < n; i++) s += x[i] * x[i];
  const rms = Math.sqrt(s / n) || 1;
  const k = (refRms * dbToGain(SYNTH_LEVEL_DB[kind])) / rms;
  const buf = c.createBuffer(1, n, sr);
  const out = buf.getChannelData(0);
  for (let i = 0; i < n; i++) out[i] = x[i] * k;
  return buf;
}

// ── Live-gain player (stage 0) ──────────────────────────────────────────────────────────────
export type LivePlayback = Playback & { setGain: (db: number) => void };

export function playLive(buf: AudioBuffer, gainDb: number): LivePlayback {
  const c = audioContext();
  const src = c.createBufferSource();
  src.buffer = buf;
  const gain = c.createGain();
  gain.gain.value = dbToGain(gainDb);
  const analyser = c.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.6;
  src.connect(gain).connect(analyser).connect(c.destination);
  const startedAt = c.currentTime + 0.02;
  src.start(startedAt);
  const done = new Promise<void>((res) => { src.onended = () => res(); });
  return {
    analyser, startedAt, duration: buf.duration, done,
    stop: () => { try { src.stop(); } catch { /* already stopped */ } },
    setGain: (db) => gain.gain.setTargetAtTime(dbToGain(db), c.currentTime, 0.03),
  };
}

// ── Digits in noise (stage 4) ───────────────────────────────────────────────────────────────
/**
 * One trial rendered into a single buffer so the waveform shows exactly what is heard.
 * Speech-shaped noise runs from 0 s, digits start at 0.5 s with 0.2 s gaps, noise ends 0.35 s after.
 * Levels are set from active RMS so the SNR is in real dB; the louder of speech/noise sits at the
 * reference, so turning the SNR down never makes the whole thing louder.
 */
export function mixDin(digits: AudioBuffer[], noise: AudioBuffer, snr: number): AudioBuffer {
  const c = audioContext();
  const sr = c.sampleRate;
  const parts = digits.map((d) => {
    const [a, b] = activeRange(d);
    return { data: d.getChannelData(0).subarray(a, b), rms: activeRms(d) };
  });
  const ref = parts.reduce((s, p) => s + p.rms, 0) / Math.max(1, parts.length);
  const lead = Math.floor(0.5 * sr);
  const gap = Math.floor(0.2 * sr);
  const tail = Math.floor(0.35 * sr);
  const speechLen = parts.reduce((s, p) => s + p.data.length, 0) + gap * (parts.length - 1);
  const n = lead + speechLen + tail;
  const out = c.createBuffer(1, n, sr);
  const y = out.getChannelData(0);

  const speechGain = snr < 0 ? dbToGain(snr) : 1;
  const noiseTarget = snr < 0 ? ref : ref / dbToGain(snr);
  const nd = noise.getChannelData(0);
  let ns = 0;
  for (let i = 0; i < nd.length; i++) ns += nd[i] * nd[i];
  const noiseGain = noiseTarget / (Math.sqrt(ns / nd.length) || 1);
  const off = Math.floor(Math.random() * Math.max(1, nd.length - n));
  const ramp = Math.floor(0.08 * sr);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / ramp, (n - 1 - i) / ramp);
    y[i] = nd[(off + i) % nd.length] * noiseGain * env;
  }
  let at = lead;
  for (const p of parts) {
    const k = (ref / (p.rms || 1)) * speechGain;
    for (let i = 0; i < p.data.length; i++) y[at + i] += p.data[i] * k;
    at += p.data.length + gap;
  }
  // keep SNR, avoid clipping
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(y[i]));
  if (peak > 0.95) for (let i = 0; i < n; i++) y[i] *= 0.95 / peak;
  return out;
}

// ── Guarded play ────────────────────────────────────────────────────────────────────────────
/**
 * Play with the comfortable gain, a haptic tick, and a silence check: if the AudioContext still isn't
 * 'running' after resume (muted tab, iOS silent switch, lost Bluetooth), return null so the screen can
 * open the "소리가 안 들리나요?" helper instead of collecting an answer that would be counted wrong.
 */
export async function guardedPlay(buf: AudioBuffer, gainDb: number): Promise<Playback | null> {
  await unlock().catch(() => {});
  if (audioContext().state !== 'running') return null;
  haptic('tap');
  return play(buf, { gainDb });
}

export function audioRunning(): boolean {
  return audioContext().state === 'running';
}
