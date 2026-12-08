/**
 * buildTrack(text | alignment, options) → Track   (build time: G2P, timing, coarticulation, constraints, layers)
 * evaluate(track, t) → Params                       (every frame: one binary search per channel, no allocation)
 *
 * A Track is JSON-serialisable (integers only in the keyframe lists) so the server can precompute it later.
 */
import { CH_INDEX, applyClosure, blend, closureWindows, resolveSegments, sampleGrid, type ResolvedSegment } from './coart.ts';
import { buildLayers } from './layers.ts';
import { mulberry32 } from './rng.ts';
import { LAYERS, PRESETS } from './table.ts';
import { alignedTimeline, defaultPoses, synthTimeline, type Timeline } from './timing.ts';
import {
  CHANNELS,
  LAYER_NAMES,
  MOUTH_CHANNELS,
  type BuildOptions,
  type Channel,
  type LayerName,
  type LayerSetting,
  type Params,
  type Track,
  type TrackInput,
  type TrackSettings,
} from './types.ts';

export const DEFAULT_LAYERS: Record<LayerName, LayerSetting> = {
  blink: { on: true, intensity: 1 },
  gaze: { on: true, intensity: 1 },
  head: { on: true, intensity: 1 },
  brow: { on: true, intensity: 1 },
  breath: { on: true, intensity: 1 },
  expression: { on: true, intensity: 0.5 },
};

/** Keyframe tolerance per channel kind (max deviation from the 200 Hz curve before quantisation). */
const TOL: Partial<Record<Channel, number>> = { gazeX: 0.006, gazeY: 0.006, headPitch: 0.004, headYaw: 0.004, headRoll: 0.004 };
const TOL_DEFAULT = 0.002;

export function resolveSettings(opts: BuildOptions = {}, timing: 'synthetic' | 'aligned' = 'synthetic'): TrackSettings {
  const preset = opts.preset ?? 'clear';
  const p = PRESETS[preset];
  const mode = opts.mode ?? 'lipreading';
  const layers = {} as Record<LayerName, LayerSetting>;
  for (const name of LAYER_NAMES) {
    const o = opts.layers?.[name];
    const d = DEFAULT_LAYERS[name];
    layers[name] = { on: o?.on ?? d.on, intensity: Math.min(1, Math.max(0, o?.intensity ?? d.intensity)) };
  }
  return {
    preset,
    jaw: opts.jali?.jaw ?? p.jaw,
    lip: opts.jali?.lip ?? p.lip,
    tempo: p.tempo,
    speed: Math.min(2, Math.max(0.25, opts.speed ?? 1)),
    mode,
    seed: opts.rng ? null : (opts.seed ?? 1),
    layers,
    headCapDeg: LAYERS.head.capDeg[mode],
    timing,
  };
}

/** Ramer–Douglas–Peucker on (t, v); returns kept indices (first and last always kept). */
export function simplify(t: ArrayLike<number>, v: ArrayLike<number>, tol: number): number[] {
  const n = t.length;
  if (n <= 2) return Array.from({ length: n }, (_, i) => i);
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ta = t[a]!;
    const va = v[a]!;
    const tb = t[b]!;
    const vb = v[b]!;
    let worst = -1;
    let wi = -1;
    for (let i = a + 1; i < b; i++) {
      const lin = va + ((vb - va) * (t[i]! - ta)) / (tb - ta);
      const e = Math.abs(v[i]! - lin);
      if (e > worst) {
        worst = e;
        wi = i;
      }
    }
    if (worst > tol && wi > 0) {
      keep[wi] = 1;
      stack.push([a, wi], [wi, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  return out;
}

function encode(times: Float64Array, v: Float64Array | null, tol: number): number[] {
  if (!v) return [];
  let any = false;
  for (let i = 0; i < v.length; i++) if (v[i] !== 0) any = true;
  if (!any) return [];
  const idx = simplify(times, v, tol);
  const out: number[] = [];
  let lastMs = -1;
  for (const i of idx) {
    const tm = Math.round(times[i]! * 1000);
    const val = Math.round(v[i]! * 1000);
    if (tm === lastMs) {
      out[out.length - 1] = val;
      continue;
    }
    out.push(tm, val);
    lastMs = tm;
  }
  return out;
}

function timelineFor(input: TrackInput, s: TrackSettings, opts: BuildOptions): Timeline {
  const poses = defaultPoses(opts.poses);
  const o = { tempo: s.tempo, speed: s.speed, poses };
  if (typeof input === 'string') return synthTimeline(input, o);
  if (input.alignment && input.alignment.length) return alignedTimeline(input.alignment, input.text, { ...o, tempo: 1 });
  return synthTimeline(input.text ?? '', o);
}

export interface BuildDebug {
  resolved: ResolvedSegment[];
  times: Float64Array;
  mouth: Float64Array[];
  blinks: number[];
}

/** Build a track. `debug` (optional) receives the full-resolution curves for tests and the viewer's inspector. */
export function buildTrack(input: TrackInput, opts: BuildOptions = {}, debug?: (d: BuildDebug) => void): Track {
  const aligned = typeof input !== 'string' && !!input.alignment?.length;
  const s = resolveSettings(opts, aligned ? 'aligned' : 'synthetic');
  const tl = timelineFor(input, s, opts);
  const breath = s.layers.breath;
  const resolved = resolveSegments(tl.segments, { jaw: s.jaw, lip: s.lip, speed: s.speed, inhaleOpen: breath.on ? breath.intensity : 0 });
  const times = sampleGrid(tl.segments, tl.duration);
  const mouth = blend(resolved, times);
  const closures = closureWindows(tl.segments, s.speed);
  applyClosure(mouth, times, closures, { jaw: s.jaw, speed: s.speed });
  const rng = opts.rng ?? mulberry32(s.seed ?? 1);
  const layers = buildLayers(
    {
      times,
      duration: tl.duration,
      segments: tl.segments,
      syllables: tl.syllables,
      speech: tl.speech,
      inhale: tl.inhale,
      question: tl.question,
      jaw: mouth[CH_INDEX.jaw]!,
      mode: s.mode,
      headCapDeg: s.headCapDeg,
      layers: s.layers,
    },
    rng,
  );
  debug?.({ resolved, times, mouth, blinks: layers.blinks });
  const ch = {} as Record<Channel, number[]>;
  MOUTH_CHANNELS.forEach((c, i) => {
    ch[c] = encode(times, mouth[i]!, TOL[c] ?? TOL_DEFAULT);
  });
  for (const c of ['blink', 'gazeX', 'gazeY', 'headPitch', 'headYaw', 'headRoll', 'brow', 'breath', 'smile'] as const) {
    ch[c] = encode(times, layers[c], TOL[c] ?? TOL_DEFAULT);
  }
  return {
    format: 'liplab-avatar-track',
    version: 1,
    text: tl.text,
    pron: tl.pron,
    duration: tl.duration,
    speech: tl.speech,
    inhale: tl.inhale,
    settings: s,
    syllables: tl.syllables,
    segments: tl.segments,
    closures,
    ch,
  };
}

function sample(a: readonly number[], ms: number): number {
  const n = a.length >> 1;
  if (n === 0) return 0;
  if (ms <= a[0]!) return a[1]!;
  const lastT = a[2 * n - 2]!;
  if (ms >= lastT) return a[2 * n - 1]!;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (a[2 * mid]! <= ms) lo = mid;
    else hi = mid;
  }
  const t0 = a[2 * lo]!;
  const t1 = a[2 * hi]!;
  const v0 = a[2 * lo + 1]!;
  const v1 = a[2 * hi + 1]!;
  return v0 + ((v1 - v0) * (ms - t0)) / (t1 - t0);
}

export function emptyParams(): Params {
  const p = {} as Params;
  for (const c of CHANNELS) p[c] = 0;
  return p;
}

/** Parameters at track time `t` (seconds). Pass `out` to reuse an object every frame. */
export function evaluate(track: Track, t: number, out: Params = emptyParams()): Params {
  const ms = t * 1000;
  const ch = track.ch;
  for (let i = 0; i < CHANNELS.length; i++) {
    const c = CHANNELS[i]!;
    out[c] = sample(ch[c], ms) / 1000;
  }
  return out;
}

/** Visible vertical lip separation 0..~0.6 (for inspection and tests): jaw and parting, cancelled by closure. */
export function lipGap(p: Pick<Params, 'jaw' | 'lipPart' | 'upperLip' | 'closure'>): number {
  return Math.max(0, (0.8 * p.jaw + p.lipPart + 0.3 * p.upperLip) * (1 - p.closure));
}

/** Index of the syllable sounding at `t` (its onset..coda span), or -1 in pauses and poses. */
export function syllableAt(track: Track, t: number): number {
  const s = track.syllables;
  let lo = 0;
  let hi = s.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    const y = s[m]!;
    if (t < y.start) hi = m - 1;
    else if (t >= y.end) lo = m + 1;
    else return m;
  }
  return -1;
}

/** Index of the segment at `t`. */
export function segmentAt(track: Track, t: number): number {
  const s = track.segments;
  let lo = 0;
  let hi = s.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    const y = s[m]!;
    if (t < y.start) hi = m - 1;
    else if (t >= y.end) lo = m + 1;
    else return m;
  }
  return t >= track.duration ? s.length - 1 : -1;
}

/** Per-segment resolved targets (after JALI scaling) for plotting target ticks next to the blended curves. */
export function segmentTargets(track: Track): { start: number; end: number; holdStart: number; holdEnd: number; target: Record<(typeof MOUTH_CHANNELS)[number], number> }[] {
  const s = track.settings;
  const res = resolveSegments(track.segments, { jaw: s.jaw, lip: s.lip, speed: s.speed, inhaleOpen: s.layers.breath.on ? s.layers.breath.intensity : 0 });
  return res.map((r) => ({
    start: r.seg.start,
    end: r.seg.end,
    holdStart: r.holdStart,
    holdEnd: r.holdEnd,
    target: Object.fromEntries(MOUTH_CHANNELS.map((c, i) => [c, r.target[i]!])) as Record<(typeof MOUTH_CHANNELS)[number], number>,
  }));
}
