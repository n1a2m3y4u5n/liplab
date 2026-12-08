import { detectPitch } from '../components/practice/useMic';
import type { TakePoint } from '../components/practice/Voice';

export type { TakePoint };

/**
 * One read-aloud take, measured on the device: the graph is drawn from these numbers before (and without) any server
 * score (07-ml-avatar §2: "그래프는 기기에서 먼저 그린다"). Nothing here is stored.
 */
export type TakeGraph = { points: TakePoint[]; seconds: number; voiced: number; span: [number, number] | null };

const HOP_S = 0.02;
const WIN_S = 0.05;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

/** Loudness every 20 ms, pitch (semitones around the take's median) where the voice is clear. */
export function analyseTake(samples: Float32Array, rate: number): TakeGraph {
  const hop = Math.round(HOP_S * rate);
  const win = Math.round(WIN_S * rate);
  const raw: { t: number; db: number; hz: number | null }[] = [];
  for (let at = 0; at + hop <= samples.length; at += hop) {
    let s = 0;
    for (let i = at; i < at + hop; i++) s += samples[i] * samples[i];
    const db = 20 * Math.log10(Math.sqrt(s / hop) + 1e-9);
    let hz: number | null = null;
    if (db > -50 && at + win <= samples.length) {
      const p = detectPitch(samples.subarray(at, at + win), rate);
      if (p.hz && p.clarity > 0.8) hz = p.hz;
    }
    raw.push({ t: at / rate, db, hz });
  }
  const voicedHz = raw.flatMap((r) => (r.hz ? [r.hz] : []));
  const base = voicedHz.length ? median(voicedHz) : null;
  const st = raw.map((r) => (r.hz && base ? 12 * Math.log2(r.hz / base) : null));
  // 3-point median against single-frame octave slips; drop what is still implausible
  const points = raw.map((r, i) => {
    let v = st[i];
    if (v !== null) {
      const near = [st[i - 1], v, st[i + 1]].filter((x): x is number => x !== null && x !== undefined);
      v = near.length === 3 ? median(near) : v;
      if (Math.abs(v) > 12) v = null;
    }
    return { t: Math.round(r.t * 1000) / 1000, db: Math.max(-90, Math.round(r.db * 10) / 10), st: v === null ? null : Math.round(v * 100) / 100 };
  });
  return { points, seconds: samples.length / rate, voiced: points.filter((p) => p.st !== null).length, span: speechSpan(points) };
}

/** First and last moment clearly above the room (≥ 12 dB over the quietest tenth), or null for a silent take. */
export function speechSpan(points: TakePoint[]): [number, number] | null {
  if (points.length < 5) return null;
  const floor = [...points.map((p) => p.db)].sort((a, b) => a - b)[Math.floor(points.length * 0.1)];
  const thr = Math.max(floor + 12, -55);
  const loud = points.filter((p) => p.db > thr);
  if (loud.length < 3) return null;
  return [loud[0].t, loud[loud.length - 1].t + HOP_S];
}

export type EndEvent = 'waiting' | 'speaking' | 'pause' | 'stop' | 'max';

/**
 * Auto-stop for a read-aloud take: learns the room in the first 0.3 s, counts speech once the level is clearly above
 * it, and stops after `quietS` of quiet that follows at least `minSpeechS` of speech — or at `maxS`.
 * Thresholds are relative to the room so a quiet voice still counts; the learner can always stop by hand.
 */
export class EndDetector {
  private floor = 0;
  private learned = 0;
  private t = 0;
  private speech = 0;
  private quiet = 0;

  private readonly opts: { quietS: number; minSpeechS: number; maxS: number };

  constructor(opts = { quietS: 1.4, minSpeechS: 0.3, maxS: 12 }) {
    this.opts = opts;
  }

  feed(db: number, seconds: number): EndEvent {
    this.t += seconds;
    if (this.t >= this.opts.maxS) return 'max';
    if (this.learned < 0.3) {
      this.floor = this.learned === 0 ? db : Math.min(this.floor, db);
      this.learned += seconds;
      return 'waiting';
    }
    const speakAt = Math.max(this.floor + 14, -60);
    const quietAt = Math.max(this.floor + 7, -66);
    if (db > speakAt) {
      this.speech += seconds;
      this.quiet = 0;
      return this.speech >= this.opts.minSpeechS ? 'speaking' : 'waiting';
    }
    if (this.speech < this.opts.minSpeechS) return 'waiting';
    this.quiet = db < quietAt ? this.quiet + seconds : Math.max(0, this.quiet - seconds / 2);
    return this.quiet >= this.opts.quietS ? 'stop' : 'pause';
  }
}

/** Records the mic graph's input (mono) until `stop`. ScriptProcessor, not an AudioWorklet: the worklet would need a
 * module URL that a strict `script-src 'self'` CSP may refuse as blob:, and a 12-second take doesn't need more. */
export class TakeRecorder {
  private chunks: Float32Array[] = [];
  private proc: ScriptProcessorNode | null = null;
  readonly rate: number;

  private readonly ctx: AudioContext;
  private readonly source: AudioNode;
  private readonly onFrame: (db: number, seconds: number) => void;

  constructor(ctx: AudioContext, source: AudioNode, onFrame: (db: number, seconds: number) => void) {
    this.ctx = ctx;
    this.source = source;
    this.onFrame = onFrame;
    this.rate = ctx.sampleRate;
  }

  start(): void {
    const proc = this.ctx.createScriptProcessor(2048, 1, 1);
    proc.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0);
      this.chunks.push(x.slice());
      let s = 0;
      for (let i = 0; i < x.length; i++) s += x[i] * x[i];
      this.onFrame(20 * Math.log10(Math.sqrt(s / x.length) + 1e-9), x.length / this.rate);
    };
    this.source.connect(proc);
    proc.connect(this.ctx.destination); // output stays silent; Chrome only runs connected processors
    this.proc = proc;
  }

  /** Stops and hands over the samples once; the recorder keeps nothing. */
  stop(): Float32Array {
    if (this.proc) {
      this.proc.onaudioprocess = null;
      try { this.source.disconnect(this.proc); } catch { /* already gone */ }
      this.proc.disconnect();
      this.proc = null;
    }
    const n = this.chunks.reduce((a, c) => a + c.length, 0);
    const out = new Float32Array(n);
    let at = 0;
    for (const c of this.chunks) { out.set(c, at); at += c.length; }
    this.chunks = [];
    return out;
  }
}
