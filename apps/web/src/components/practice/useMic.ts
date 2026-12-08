import { useCallback, useEffect, useRef, useState } from 'react';

export type MicState = 'idle' | 'asking' | 'live' | 'denied' | 'unsupported' | 'error';
export type Frame = { db: number; hz: number | null; clarity: number };

/**
 * Pitch by normalised autocorrelation (70–500 Hz), with an octave guard:
 * take the shortest lag whose correlation is within 90% of the best, then refine with a parabola.
 */
export function detectPitch(buf: Float32Array, sr: number): { hz: number | null; clarity: number } {
  const n = buf.length;
  const minLag = Math.floor(sr / 500);
  const maxLag = Math.min(Math.floor(sr / 70), Math.floor(n / 2));
  const size = n - maxLag;
  let e0 = 0;
  for (let i = 0; i < size; i++) e0 += buf[i] * buf[i];
  if (e0 < 1e-6) return { hz: null, clarity: 0 };
  const corr = new Float32Array(maxLag + 2);
  let eLag = 0;
  for (let i = minLag; i < minLag + size; i++) eLag += buf[i] * buf[i];
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i < size; i++) s += buf[i] * buf[i + lag];
    const c = s / Math.sqrt(e0 * eLag + 1e-12);
    corr[lag] = c;
    if (c > best) best = c;
    // slide the energy window by one sample
    const out = buf[lag];
    const inn = buf[lag + size] ?? 0;
    eLag += inn * inn - out * out;
  }
  if (best < 0.55) return { hz: null, clarity: best };
  let lag = minLag;
  for (let l = minLag + 1; l < maxLag; l++) {
    if (corr[l] >= best * 0.9 && corr[l] >= corr[l - 1] && corr[l] >= corr[l + 1]) { lag = l; break; }
  }
  const a = corr[lag - 1] ?? corr[lag];
  const b = corr[lag];
  const c = corr[lag + 1] ?? corr[lag];
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  const refined = lag + (Number.isFinite(shift) && Math.abs(shift) < 1 ? shift : 0);
  return { hz: sr / refined, clarity: best };
}

/**
 * Microphone → AnalyserNode. Frames are read and dropped. `graph()` lets a caller tap the same input (the S5 take
 * recorder); what it records is its own business and it must keep nothing after use.
 */
export function useMic() {
  const [state, setState] = useState<MicState>('idle');
  const io = useRef<{ ctx: AudioContext; stream: MediaStream; src: MediaStreamAudioSourceNode; an: AnalyserNode; buf: Float32Array<ArrayBuffer> } | null>(null);

  const stop = useCallback(() => {
    const cur = io.current;
    io.current = null;
    if (cur) {
      cur.stream.getTracks().forEach((t) => t.stop());
      cur.ctx.close().catch(() => {});
    }
    setState((s) => (s === 'live' || s === 'asking' ? 'idle' : s));
  }, []);

  const start = useCallback(async () => {
    if (io.current) return true;
    if (!navigator.mediaDevices?.getUserMedia) { setState('unsupported'); return false; }
    setState('asking');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') await ctx.resume();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      src.connect(an);
      io.current = { ctx, stream, src, an, buf: new Float32Array(an.fftSize) };
      setState('live');
      return true;
    } catch (e) {
      const name = (e as DOMException)?.name;
      setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error');
      return false;
    }
  }, []);

  const read = useCallback((): Frame | null => {
    const cur = io.current;
    if (!cur) return null;
    cur.an.getFloatTimeDomainData(cur.buf);
    let s = 0;
    for (let i = 0; i < cur.buf.length; i++) s += cur.buf[i] * cur.buf[i];
    const rms = Math.sqrt(s / cur.buf.length);
    const db = 20 * Math.log10(rms + 1e-9);
    const p = db > -50 ? detectPitch(cur.buf, cur.ctx.sampleRate) : { hz: null, clarity: 0 };
    return { db, hz: p.hz, clarity: p.clarity };
  }, []);

  useEffect(() => () => {
    const cur = io.current;
    if (cur) { cur.stream.getTracks().forEach((t) => t.stop()); cur.ctx.close().catch(() => {}); }
  }, []);

  const graph = useCallback(() => (io.current ? { ctx: io.current.ctx, source: io.current.src as AudioNode } : null), []);

  return { state, start, stop, read, graph };
}
