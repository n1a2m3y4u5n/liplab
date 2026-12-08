/**
 * Coarticulation (07-ml-avatar 4.3): Cohen–Massaro dominance blending per channel, JALI jaw/lip scaling, and the
 * bilabial closure constraint. Runs once per track (build time), never per frame.
 *
 *   D_s,p(t) = α · exp(−3 · (τ / reach)^c)   τ = distance to segment s's hold, 0 inside it
 *   value_p(t) = Σ_s D_s,p(t) · target_s,p  /  Σ_s D_s,p(t)
 *
 * The hold of a segment is [start, start + 75 % of its duration] (JALI time curve); `reach` defaults to 120 ms
 * (onset 120 ms before the peak, 120 ms decay) and is longer for rounding/protrusion so ㅗ/ㅜ show early.
 */
import {
  CHANNEL_INFO,
  CLASS_DOMINANCE,
  CLASS_TARGET,
  CLOSURE,
  JALI_AXIS,
  LIQUID_ONSET_DOM,
  TIME_CURVE,
  VISEMES,
  type Dom,
} from './table.ts';
import { GROUP_OF, MOUTH_CHANNELS, type MouthChannel, type Segment } from './types.ts';

const NC = MOUTH_CHANNELS.length;
export const CH_INDEX: Record<MouthChannel, number> = Object.fromEntries(MOUTH_CHANNELS.map((c, i) => [c, i])) as Record<MouthChannel, number>;

export interface ResolvedSegment {
  seg: Segment;
  /** per mouth channel, MOUTH_CHANNELS order */
  target: number[];
  alpha: number[];
  /** reach in seconds */
  pre: number[];
  post: number[];
  holdStart: number;
  holdEnd: number;
}

export interface BlendSettings {
  jaw: number;
  lip: number;
  speed: number;
  /** 0..1: how much the inhale opens the mouth (breath layer intensity, 0 when off) */
  inhaleOpen: number;
}

function rowFor(seg: Segment) {
  return VISEMES[seg.sym] ?? (seg.cls === 'aspiration' ? VISEMES['ㅌʰ'] : seg.cls === 'longpause' || seg.cls === 'pause' ? VISEMES['_'] : undefined);
}

/** Resolve the table into per-segment targets and dominance (JALI scaling applied). */
export function resolveSegments(segs: readonly Segment[], s: BlendSettings): ResolvedSegment[] {
  return segs.map((seg, k) => {
    const row = rowFor(seg);
    const cls = seg.cls;
    const target: number[] = [];
    const alpha: number[] = [];
    const pre: number[] = [];
    const post: number[] = [];
    for (const c of MOUTH_CHANNELS) {
      const info = CHANNEL_INFO[c];
      let v = row?.target[c]?.[0] ?? CLASS_TARGET[cls][c] ?? info.rest;
      const axis = JALI_AXIS[c];
      if (axis) v = info.rest + (axis === 'jaw' ? s.jaw : s.lip) * (v - info.rest);
      if (cls === 'inhale') {
        // the inhale opening belongs to the breath layer: off → the mouth stays in the closed rest pose
        if (c === 'closure') v = 1 - s.inhaleOpen;
        else v = info.rest + s.inhaleOpen * (v - info.rest);
      }
      target.push(Math.min(info.max, Math.max(info.min, v)));
      const g = GROUP_OF[c];
      const base: Dom = CLASS_DOMINANCE[cls][g];
      const over = { ...(row?.dom?.[g] ?? {}), ...(cls === 'liquid' && seg.role === 'onset' ? (LIQUID_ONSET_DOM[g] ?? {}) : {}) };
      const d = { ...base, ...over };
      alpha.push(d.a);
      pre.push(d.pre / 1000 / s.speed);
      post.push(d.post / 1000 / s.speed);
    }
    const dur = seg.end - seg.start;
    let holdStart = seg.start;
    let holdEnd = seg.start + TIME_CURVE.holdFraction * dur;
    if (cls === 'bilabial' || cls === 'pause' || cls === 'longpause' || cls === 'rest' || cls === 'inhale') holdEnd = seg.end;
    // ㅎ takes the next vowel early (07 4.2): the vowel's hold starts at the ㅎ
    const prev = segs[k - 1];
    if (seg.role === 'nucleus' && prev && prev.sym === 'ㅎ' && prev.syl === seg.syl) holdStart = prev.start + 0.25 * (prev.end - prev.start);
    return { seg, target, alpha, pre, post, holdStart, holdEnd };
  });
}

/** Sample grid: every `step` seconds plus every segment edge (so constraints land exactly on window edges). */
export function sampleGrid(segs: readonly Segment[], duration: number, step = 0.005): Float64Array {
  const set = new Set<number>();
  for (let t = 0; t < duration; t += step) set.add(Math.round(t * 1000) / 1000);
  set.add(duration);
  for (const s of segs) {
    set.add(s.start);
    set.add(s.end);
  }
  return Float64Array.from([...set].filter((t) => t >= 0 && t <= duration).sort((a, b) => a - b));
}

function lowerBound(a: Float64Array, x: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m]! < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** Dominance-weighted blend for every mouth channel on the grid. */
export function blend(res: readonly ResolvedSegment[], times: Float64Array): Float64Array[] {
  const n = times.length;
  const out: Float64Array[] = [];
  const cexp = TIME_CURVE.exponent;
  for (let c = 0; c < NC; c++) {
    const num = new Float64Array(n);
    const den = new Float64Array(n);
    for (const r of res) {
      const a = r.alpha[c]!;
      if (a <= 0) continue;
      const T = r.target[c]!;
      const pre = r.pre[c]!;
      const post = r.post[c]!;
      const hs = r.holdStart;
      const he = r.holdEnd;
      const i0 = lowerBound(times, hs - 4 * pre);
      for (let i = i0; i < n; i++) {
        const t = times[i]!;
        if (t > he + 4 * post) break;
        let d: number;
        if (t < hs) {
          const x = (hs - t) / pre;
          d = a * Math.exp(-3 * (cexp === 1 ? x : x ** cexp));
        } else if (t > he) {
          const x = (t - he) / post;
          d = a * Math.exp(-3 * (cexp === 1 ? x : x ** cexp));
        } else d = a;
        num[i]! += d * T;
        den[i]! += d;
      }
    }
    const rest = CHANNEL_INFO[MOUTH_CHANNELS[c]!].rest;
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) v[i] = den[i]! > 1e-9 ? num[i]! / den[i]! : rest;
    out.push(v);
  }
  return out;
}

/**
 * Bilabial closure windows: every ㅁㅂㅍㅃ segment (for ㅍ only its closure, not the aspiration release). A coda ㅂ/ㅁ
 * followed by a pause or the end stays closed into it (unreleased, 07 4.2). Overlapping windows merge (엄마).
 */
export function closureWindows(segs: readonly Segment[], speed: number): [number, number][] {
  const out: [number, number][] = [];
  segs.forEach((s, k) => {
    if (s.cls !== 'bilabial') return;
    let end = s.end;
    const nx = segs[k + 1];
    if (s.role === 'coda' && nx && (nx.role === 'pause' || nx.role === 'rest')) end = Math.min(nx.end, s.end + CLOSURE.unreleasedHoldMs / 1000 / speed);
    end = Math.round(end * 1000) / 1000;
    const last = out[out.length - 1];
    if (last && s.start - last[1] < 0.0015) last[1] = Math.max(last[1], end);
    else out.push([s.start, end]);
  });
  return out;
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * Enforce the closure constraint in place: closure → 1 inside windows (smooth approach before, fast release after),
 * jaw capped while sealed. Weighted averaging alone never fully closes the lips (07 4.3).
 */
export function applyClosure(values: Float64Array[], times: Float64Array, windows: readonly [number, number][], s: { jaw: number; speed: number }): void {
  const closure = values[CH_INDEX.closure]!;
  const jaw = values[CH_INDEX.jaw]!;
  const approach = CLOSURE.approachMs / 1000 / s.speed;
  const release = 0.025 / s.speed;
  const jawCap = CHANNEL_INFO.jaw.rest + s.jaw * (CLOSURE.jawMax - CHANNEL_INFO.jaw.rest);
  for (const [ws, we] of windows) {
    const i0 = lowerBound(times, ws - approach);
    for (let i = i0; i < times.length; i++) {
      const t = times[i]!;
      if (t > we + release) break;
      const w = t < ws ? smooth(1 - (ws - t) / approach) : t > we ? smooth(1 - (t - we) / release) : 1;
      if (w <= 0) continue;
      closure[i] = Math.max(closure[i]!, closure[i]! + w * (CLOSURE.value - closure[i]!));
      if (jaw[i]! > jawCap) jaw[i] = jaw[i]! - w * (jaw[i]! - jawCap);
    }
  }
}
