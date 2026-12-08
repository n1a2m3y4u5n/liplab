/**
 * Minimal Web Audio engine: decode + cache, play at a rate with an analyser tap,
 * and a static RMS envelope for drawing the sound's shape before/after playback.
 */
let ctx: AudioContext | null = null;
const cache = new Map<string, Promise<AudioBuffer>>();

export function audioContext(): AudioContext {
  if (!ctx) ctx = new AudioContext({ latencyHint: 'interactive' });
  return ctx;
}

export async function unlock() {
  const c = audioContext();
  if (c.state === 'suspended') await c.resume();
}

export function load(url: string): Promise<AudioBuffer> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`audio ${r.status}`);
        return r.arrayBuffer();
      })
      .then((b) => audioContext().decodeAudioData(b));
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

/** RMS envelope normalised to 0..1, trimmed of leading/trailing near-silence. */
export function envelope(buf: AudioBuffer, bins = 40): number[] {
  const data = buf.getChannelData(0);
  const win = Math.floor(buf.sampleRate * 0.01);
  const rms: number[] = [];
  for (let i = 0; i + win <= data.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += data[j] * data[j];
    rms.push(Math.sqrt(s / win));
  }
  const peak = Math.max(...rms, 1e-6);
  let a = rms.findIndex((v) => v > peak * 0.06);
  let b = rms.length - 1 - [...rms].reverse().findIndex((v) => v > peak * 0.06);
  if (a < 0) { a = 0; b = rms.length - 1; }
  const seg = rms.slice(a, b + 1);
  const out: number[] = [];
  for (let k = 0; k < bins; k++) {
    const s0 = Math.floor((k / bins) * seg.length);
    const s1 = Math.max(s0 + 1, Math.floor(((k + 1) / bins) * seg.length));
    out.push(Math.max(...seg.slice(s0, s1)) / peak);
  }
  return out.map((v) => Math.pow(v, 0.7));
}

export type Playback = {
  analyser: AnalyserNode;
  startedAt: number; // ctx time
  duration: number; // seconds of real time
  done: Promise<void>;
  stop: () => void;
};

export function play(buf: AudioBuffer, opts: { rate?: number; gainDb?: number } = {}): Playback {
  const c = audioContext();
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = opts.rate ?? 1;
  const gain = c.createGain();
  gain.gain.value = Math.pow(10, (opts.gainDb ?? 0) / 20);
  const analyser = c.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.6;
  src.connect(gain).connect(analyser).connect(c.destination);
  const startedAt = c.currentTime + 0.02;
  src.start(startedAt);
  const done = new Promise<void>((res) => { src.onended = () => res(); });
  return { analyser, startedAt, duration: buf.duration / (opts.rate ?? 1), done, stop: () => { try { src.stop(); } catch { /* already stopped */ } } };
}

export function level(an: AnalyserNode): number {
  const arr = new Uint8Array(an.fftSize);
  an.getByteTimeDomainData(arr);
  let s = 0;
  for (const v of arr) { const x = (v - 128) / 128; s += x * x; }
  return Math.min(1, Math.sqrt(s / arr.length) * 4);
}

export function haptic(kind: 'tap' | 'success' | 'retry') {
  // Web fallback; Capacitor Haptics replaces this in native builds.
  const nav = navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
  if (!nav.vibrate || document.documentElement.dataset.haptics === 'off') return;
  nav.vibrate(kind === 'success' ? [12, 40, 18] : kind === 'retry' ? [30] : 8);
}
