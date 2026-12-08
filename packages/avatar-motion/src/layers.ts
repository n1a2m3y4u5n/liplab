/**
 * Secondary layers (07-ml-avatar 4.5): blinks, gaze micro-saccades, head nods, brows, breathing, resting expression.
 * They only drive the upper face and head; the lower face belongs to the visemes (the expression layer is masked to 0
 * while speaking). Every layer has an intensity and can be switched off; off means exactly 0.
 * All randomness comes from the injected RNG, one sub-stream per layer so switching one layer off does not reshuffle
 * the others.
 */
import { mulberry32 } from './rng.ts';
import { LAYERS } from './table.ts';
import type { LayerName, LayerSetting, Mode, Segment, TrackSyllable } from './types.ts';

export interface LayerContext {
  times: Float64Array;
  duration: number;
  segments: readonly Segment[];
  syllables: readonly TrackSyllable[];
  speech: [number, number];
  inhale: [number, number];
  question: boolean;
  /** blended jaw channel on `times` (energy proxy for nods) */
  jaw: Float64Array;
  mode: Mode;
  headCapDeg: number;
  layers: Record<LayerName, LayerSetting>;
}

export interface LayerCurves {
  blink: Float64Array | null;
  gazeX: Float64Array | null;
  gazeY: Float64Array | null;
  headPitch: Float64Array | null;
  headYaw: Float64Array | null;
  headRoll: Float64Array | null;
  brow: Float64Array | null;
  breath: Float64Array | null;
  smile: Float64Array | null;
  /** blink start times (s), for inspection */
  blinks: number[];
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const on = (l: LayerSetting) => l.on && l.intensity > 0;

/** Blink shape: close, hold, open. Returns 0..1. */
function blinkShape(dt: number): number {
  const B = LAYERS.blink;
  const c = B.closeMs / 1000;
  const h = B.holdMs / 1000;
  const o = B.openMs / 1000;
  if (dt <= 0 || dt >= c + h + o) return 0;
  if (dt < c) return smooth(dt / c);
  if (dt < c + h) return 1;
  return 1 - smooth((dt - c - h) / o);
}

/** Blink onsets: rate-driven, snapped to phrase boundaries while speaking, never within ±150 ms of a nucleus. */
export function placeBlinks(ctx: Pick<LayerContext, 'duration' | 'segments' | 'syllables' | 'speech' | 'inhale'>, rng: () => number): number[] {
  const B = LAYERS.blink;
  const len = (B.closeMs + B.holdMs + B.openMs) / 1000;
  const guard = B.nucleusGuardMs / 1000 + 0.012; // + one grid step of interpolation margin
  const zones = ctx.syllables.map((s) => [s.nucleus[0] - guard, s.nucleus[1] + guard] as const);
  const allowed = (b: number) => b >= 0.08 && b + len <= ctx.duration - 0.08 && zones.every(([z0, z1]) => b + len <= z0 || b >= z1);
  const anchors: number[] = [ctx.inhale[0] - len - 0.06, ctx.speech[1] + 0.12];
  for (const s of ctx.segments) if (s.role === 'pause') anchors.push((s.start + s.end) / 2 - len / 2);
  const speaking = (t: number) => t >= ctx.inhale[0] && t <= ctx.speech[1];
  const mean = (t: number) => 60 / (speaking(t) ? B.perMinSpeaking : B.perMinResting);
  const out: number[] = [];
  let t = 0.15 + rng() * mean(0) * 0.9;
  for (let guardLoop = 0; t < ctx.duration && guardLoop < 1000; guardLoop++) {
    let c = t;
    if (speaking(c) || speaking(c + len)) {
      let best = Infinity;
      for (const a of anchors) if (Math.abs(a - c) < Math.abs(best - c) && Math.abs(a - c) <= B.snapMs / 1000) best = a;
      if (best !== Infinity) c = best;
    }
    let placed: number | null = null;
    for (let k = 0; k <= 20 && placed === null; k++) {
      for (const sgn of k === 0 ? [0] : [1, -1]) {
        const b = c + sgn * k * 0.02;
        if (allowed(b) && out.every((o) => Math.abs(o - b) >= B.minGapMs / 1000)) {
          placed = b;
          break;
        }
      }
    }
    if (placed !== null) out.push(Math.round(placed * 1000) / 1000);
    t = c + mean(c) * (0.6 + 0.8 * rng());
  }
  return out.sort((a, b) => a - b);
}

function blinkCurve(ctx: LayerContext, starts: number[], gain: number): Float64Array {
  const v = new Float64Array(ctx.times.length);
  ctx.times.forEach((t, i) => {
    let m = 0;
    for (const b of starts) m = Math.max(m, blinkShape(t - b));
    v[i] = m * gain;
  });
  return v;
}

/** Micro-saccades of 1–3° (amplitude-proportional duration), returning to the camera between them. */
function gazeCurves(ctx: LayerContext, rng: () => number, gain: number): [Float64Array, Float64Array] {
  const G = LAYERS.gaze;
  type Ev = { t: number; dur: number; x0: number; y0: number; x1: number; y1: number };
  const evs: Ev[] = [];
  let x = 0;
  let y = 0;
  let t = (G.holdMs[0] + rng() * (G.holdMs[1] - G.holdMs[0])) / 1000;
  while (t < ctx.duration) {
    let nx: number;
    let ny: number;
    const off = Math.hypot(x, y) > 0.5;
    if (off) {
      nx = (rng() - 0.5) * 0.8;
      ny = (rng() - 0.5) * 0.5;
    } else {
      const amp = G.ampDeg[0] + rng() * (G.ampDeg[1] - G.ampDeg[0]);
      const ang = rng() * Math.PI * 2;
      nx = amp * Math.cos(ang);
      ny = amp * Math.sin(ang) * 0.6;
    }
    const amp = Math.hypot(nx - x, ny - y);
    const dur = (G.msPerDeg * amp + G.baseMs) / 1000;
    evs.push({ t, dur, x0: x, y0: y, x1: nx, y1: ny });
    x = nx;
    y = ny;
    t += dur + (G.holdMs[0] + rng() * (G.holdMs[1] - G.holdMs[0])) / 1000;
  }
  const gx = new Float64Array(ctx.times.length);
  const gy = new Float64Array(ctx.times.length);
  let e = 0;
  let cx = 0;
  let cy = 0;
  ctx.times.forEach((tt, i) => {
    while (e < evs.length && tt >= evs[e]!.t + evs[e]!.dur) {
      cx = evs[e]!.x1;
      cy = evs[e]!.y1;
      e++;
    }
    const ev = evs[e];
    if (ev && tt > ev.t) {
      const k = smooth((tt - ev.t) / ev.dur);
      gx[i] = (ev.x0 + (ev.x1 - ev.x0) * k) * gain;
      gy[i] = (ev.y0 + (ev.y1 - ev.y0) * k) * gain;
    } else {
      gx[i] = cx * gain;
      gy[i] = cy * gain;
    }
  });
  return [gx, gy];
}

/**
 * Head: nods follow the mouth's energy (jaw opening as the proxy until F0/energy from audio exist) 30–80 ms later,
 * plus a slow sway. The total rotation is soft-clipped below the cap (1° lip-reading, 3° normal).
 */
function headCurves(ctx: LayerContext, rng: () => number, gain: number): [Float64Array, Float64Array, Float64Array] {
  const H = LAYERS.head;
  const { times, jaw } = ctx;
  const n = times.length;
  const cap = ctx.headCapDeg;
  const nodGain = H.nodGain[ctx.mode];
  // centred moving average of the energy, then delayed by lagMs
  const half = H.smoothMs / 2000;
  const prefix = new Float64Array(n + 1);
  const energy = (i: number) => Math.max(0, jaw[i]! - 0.05);
  // trapezoid-free: average over samples inside the window (grid is near-uniform)
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i]! + energy(i);
  const avgAt = (t: number) => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (times[m]! < t - half) lo = m + 1;
      else hi = m;
    }
    const i0 = lo;
    hi = n;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (times[m]! <= t + half) lo = m + 1;
      else hi = m;
    }
    const i1 = lo;
    return i1 > i0 ? (prefix[i1]! - prefix[i0]!) / (i1 - i0) : 0;
  };
  const phase = () => rng() * Math.PI * 2;
  const freq = () => 0.15 + rng() * 0.3;
  const [f1, f2, f3, f4, f5] = [freq(), freq(), freq(), freq(), freq()];
  const [p1, p2, p3, p4, p5] = [phase(), phase(), phase(), phase(), phase()];
  const A = H.sway * cap;
  const pitch = new Float64Array(n);
  const yaw = new Float64Array(n);
  const roll = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = times[i]!;
    const nod = nodGain * avgAt(t - H.lagMs / 1000);
    const tau = 2 * Math.PI * t;
    let p = nod + 0.4 * A * Math.sin(tau * f1 + p1);
    let y = A * (Math.sin(tau * f2 + p2) + 0.5 * Math.sin(tau * f3 + p3)) / 1.5;
    let r = 0.6 * A * (Math.sin(tau * f4 + p4) + 0.5 * Math.sin(tau * f5 + p5)) / 1.5;
    p *= gain;
    y *= gain;
    r *= gain;
    const tot = Math.hypot(p, y, r);
    if (tot > 1e-9) {
      const k = (cap * Math.tanh(tot / cap)) / tot;
      p *= k;
      y *= k;
      r *= k;
    }
    pitch[i] = p;
    yaw[i] = y;
    roll[i] = r;
  }
  return [pitch, yaw, roll];
}

/** Brows: small raises at phrase starts/ends and a larger one at a question's end, slightly before the nucleus. */
function browCurve(ctx: LayerContext, gain: number): Float64Array {
  const W = LAYERS.brow;
  const bumps: { c: number; a: number }[] = [];
  const sy = ctx.syllables;
  if (!sy.length) return new Float64Array(ctx.times.length);
  const longBreakAfter = new Set<number>();
  ctx.segments.forEach((s, k) => {
    if (s.cls === 'longpause') {
      const prev = ctx.segments.slice(0, k).reverse().find((g) => g.syl >= 0);
      if (prev) longBreakAfter.add(prev.syl);
    }
  });
  sy.forEach((s, k) => {
    const phraseStart = k === 0 || longBreakAfter.has(k - 1);
    const phraseEnd = k === sy.length - 1 || longBreakAfter.has(k);
    if (phraseStart) bumps.push({ c: s.nucleus[0] - W.leadMs / 1000, a: W.phraseStart });
    if (phraseEnd && !(ctx.question && k === sy.length - 1)) bumps.push({ c: s.nucleus[1], a: W.phraseEnd });
    if (ctx.question && k === sy.length - 1) bumps.push({ c: (s.nucleus[0] + s.nucleus[1]) / 2 - W.leadMs / 1000, a: W.question });
  });
  const half = W.widthMs / 2000;
  const scale = ctx.mode === 'lipreading' ? W.lipreadingScale : 1;
  const v = new Float64Array(ctx.times.length);
  ctx.times.forEach((t, i) => {
    let m = 0;
    for (const b of bumps) {
      const x = (t - b.c) / half;
      if (x > -1 && x < 1) m = Math.max(m, b.a * 0.5 * (1 + Math.cos(Math.PI * x)));
    }
    v[i] = Math.min(1, m * scale * gain);
  });
  return v;
}

/** Breathing: 12–18/min at rest, a quick inhale before speech, a slow exhale through it. */
function breathCurve(ctx: LayerContext, rng: () => number, gain: number): Float64Array {
  const R = LAYERS.breath;
  const rate = R.perMinResting[0] + rng() * (R.perMinResting[1] - R.perMinResting[0]);
  const P = 60 / rate;
  const mid = (R.restLow + R.restHigh) / 2;
  const amp = (R.restHigh - R.restLow) / 2;
  const [i0, i1] = ctx.inhale;
  const [, s1] = ctx.speech;
  const v = new Float64Array(ctx.times.length);
  ctx.times.forEach((t, i) => {
    let b: number;
    if (t < i0) b = mid - amp * Math.cos((2 * Math.PI * (t - i0)) / P);
    else if (t < i1) b = R.restLow + (1 - R.restLow) * smooth((t - i0) / (i1 - i0));
    else if (t < s1) b = 1 + (R.speechEnd - 1) * ((t - i1) / Math.max(1e-6, s1 - i1));
    else b = mid - amp * Math.cos((2 * Math.PI * (t - s1)) / P);
    v[i] = b * gain;
  });
  return v;
}

/** Resting warmth on the lower face, masked out from just before the inhale until after speech. */
function smileCurve(ctx: LayerContext, gain: number): Float64Array {
  const E = LAYERS.expression;
  const ramp = E.maskRampMs / 1000;
  const m0 = ctx.inhale[0];
  const m1 = ctx.speech[1] + 0.1;
  const v = new Float64Array(ctx.times.length);
  ctx.times.forEach((t, i) => {
    const mask = t < m0 - ramp ? 0 : t < m0 ? smooth((t - (m0 - ramp)) / ramp) : t <= m1 ? 1 : t < m1 + ramp ? 1 - smooth((t - m1) / ramp) : 0;
    v[i] = E.smile * (1 - mask) * gain;
  });
  return v;
}

export function buildLayers(ctx: LayerContext, rng: () => number): LayerCurves {
  // one sub-stream per layer, always drawn in the same order
  const sub = () => mulberry32(Math.floor(rng() * 4294967296));
  const rBlink = sub();
  const rGaze = sub();
  const rHead = sub();
  const rBreath = sub();
  const L = ctx.layers;
  const blinks = on(L.blink) ? placeBlinks(ctx, rBlink) : [];
  const gaze = on(L.gaze) ? gazeCurves(ctx, rGaze, L.gaze.intensity) : null;
  const head = on(L.head) ? headCurves(ctx, rHead, L.head.intensity) : null;
  return {
    blink: on(L.blink) ? blinkCurve(ctx, blinks, L.blink.intensity) : null,
    gazeX: gaze ? gaze[0] : null,
    gazeY: gaze ? gaze[1] : null,
    headPitch: head ? head[0] : null,
    headYaw: head ? head[1] : null,
    headRoll: head ? head[2] : null,
    brow: on(L.brow) ? browCurve(ctx, L.brow.intensity) : null,
    breath: on(L.breath) ? breathCurve(ctx, rBreath, L.breath.intensity) : null,
    smile: on(L.expression) ? smileCurve(ctx, L.expression.intensity) : null,
    blinks,
  };
}
