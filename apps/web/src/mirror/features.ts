/**
 * Face Landmarker output → mouth measurements, per frame. Pure: points and blendshape scores in, numbers out.
 *
 * Two kinds of evidence, each where it is strongest:
 * - geometry from the 478-point mesh (3D, pixels; z on the x scale): inner-lip aperture and mouth width, divided by the
 *   inter-ocular distance (eye-corner midpoints) so the numbers do not change with distance to the camera or a modest
 *   head turn;
 * - blendshape scores (ARKit-52 names) for what a monocular mesh sees poorly: rounding (mouthPucker, mouthFunnel).
 *
 * A 2-second neutral-face calibration (Calibrator) gives each person's resting values; `shapeOf` reports everything
 * relative to that rest, so a naturally wide or slightly open mouth is not mistaken for ㅣ or ㅏ.
 */

export type Pt = { x: number; y: number; z: number };

/** Indices in the MediaPipe face mesh (canonical 468 + 10 iris points). */
export const LM = {
  upperInner: 13,
  lowerInner: 14,
  upperOuter: 0,
  lowerOuter: 17,
  cornerA: 61,
  cornerB: 291,
  innerCornerA: 78,
  innerCornerB: 308,
  eyeAOut: 33,
  eyeAIn: 133,
  eyeBIn: 362,
  eyeBOut: 263,
  nose: 1,
  chin: 152,
} as const;

/** Lip outline for the overlay (outer ring, then inner ring), mesh indices in drawing order. */
export const LIP_OUTER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146] as const;
export const LIP_INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95] as const;

/** Blendshapes the mirror reads (left/right pairs are averaged, so a mirrored image changes nothing). */
export const MOUTH_BLENDS = [
  'jawOpen',
  'mouthClose',
  'mouthFunnel',
  'mouthPucker',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthStretchLeft',
  'mouthStretchRight',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthPressLeft',
  'mouthPressRight',
] as const;

export function blendOf(cats: readonly { categoryName: string; score: number }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of cats) if ((MOUTH_BLENDS as readonly string[]).includes(c.categoryName)) out[c.categoryName] = c.score;
  return out;
}

/** One frame, scale-free. Geometry is in inter-ocular distances (IOD ≈ 6.3 cm on an adult). */
export type Raw = {
  /** inner-lip vertical aperture (13–14) / IOD */
  gap: number;
  /** mouth corner to corner (61–291) / IOD */
  width: number;
  /** outer lip height (0–17) / IOD */
  height: number;
  jaw: number;
  pucker: number;
  funnel: number;
  /** mean of smile L/R and stretch L/R */
  spreadBs: number;
  /** mean of press L/R and roll lower/upper */
  press: number;
  /** nose tip offset along the eye line / IOD, signed (head turn proxy: ≈ 0.15 at 15°, 0.28 at 30°) */
  yaw: number;
  /** nose tip offset down from the eye line / IOD (nod proxy; compare with the calibrated value) */
  pitch: number;
  /** inter-ocular distance in pixels (face size; tiny faces measure poorly) */
  iodPx: number;
};

export const RAW_KEYS = ['gap', 'width', 'height', 'jaw', 'pucker', 'funnel', 'spreadBs', 'press', 'yaw', 'pitch', 'iodPx'] as const satisfies readonly (keyof Raw)[];

const d3 = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });

/** Measurements of one detected face. `pts` in pixels (x·W, y·H, z·W). Null when the face is too small to measure. */
export function rawOf(pts: readonly Pt[], blend: Readonly<Record<string, number>>): Raw | null {
  const p = (i: number) => pts[i]!;
  const eA = mid(p(LM.eyeAOut), p(LM.eyeAIn));
  const eB = mid(p(LM.eyeBIn), p(LM.eyeBOut));
  const iod = d3(eA, eB);
  if (!(iod > 8)) return null;
  const b = (k: string) => blend[k] ?? 0;
  const eyeMid = mid(eA, eB);
  // signed: the nose tip moves sideways of the eye midline as the head turns (2D, along the eye line)
  const ex = (eB.x - eA.x) / iod;
  const ey = (eB.y - eA.y) / iod;
  const nx = p(LM.nose).x - eyeMid.x;
  const ny = p(LM.nose).y - eyeMid.y;
  const yaw = (nx * ex + ny * ey) / iod;
  const pitch = (-nx * ey + ny * ex) / iod;
  return {
    gap: d3(p(LM.upperInner), p(LM.lowerInner)) / iod,
    width: d3(p(LM.cornerA), p(LM.cornerB)) / iod,
    height: d3(p(LM.upperOuter), p(LM.lowerOuter)) / iod,
    jaw: b('jawOpen'),
    pucker: b('mouthPucker'),
    funnel: b('mouthFunnel'),
    spreadBs: (b('mouthSmileLeft') + b('mouthSmileRight') + b('mouthStretchLeft') + b('mouthStretchRight')) / 4,
    press: (b('mouthPressLeft') + b('mouthPressRight') + b('mouthRollLower') + b('mouthRollUpper')) / 4,
    yaw,
    pitch,
    iodPx: iod,
  };
}

// ── smoothing ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Exponential smoothing with a time constant (ms), so the result does not depend on the camera's frame rate. 60 ms
 * takes the jitter out of the mesh but keeps a 70–100 ms lip closure (ㅁ ㅂ ㅍ) visible; the attempt analysis also reads
 * the unsmoothed aperture for closures.
 */
export class Smoother<K extends string> {
  private v: Record<K, number> | null = null;
  private t = 0;
  private readonly tauMs: number;
  constructor(tauMs = 60) {
    this.tauMs = tauMs;
  }
  reset() {
    this.v = null;
  }
  push(x: Readonly<Record<K, number>>, tMs: number): Record<K, number> {
    if (!this.v || tMs - this.t > 500) {
      this.v = { ...x };
    } else {
      const a = 1 - Math.exp(-Math.max(0, tMs - this.t) / this.tauMs);
      for (const k in x) this.v[k] += a * (x[k] - this.v[k]);
    }
    this.t = tMs;
    return { ...this.v };
  }
}

// ── calibration ────────────────────────────────────────────────────────────────────────────────────────────────

/** Head turn (yaw proxy, absolute or since calibration) and nod (pitch proxy, since calibration) beyond which frames
 *  are not read; see `turnedAway`. */
export const TURN = { yaw: 0.22, pitch: 0.07 } as const;

export const CALIBRATION = {
  /** how long the neutral face is collected */
  ms: 2000,
  /** at least this many measured frames (a slow camera stretches the 2 s) */
  minFrames: 12,
  /** a still face: robust spread (MAD) of the aperture and width below these (IOD units) */
  maxGapMad: 0.012,
  maxWidthMad: 0.015,
  /** a neutral face has the lips together or barely apart */
  maxGap: 0.09,
  /** faces smaller than this many pixels between the eyes measure poorly */
  minIodPx: 28,
} as const;

export type Baseline = Raw;
export type CalStatus = { state: 'collecting'; progress: number } | { state: 'done'; baseline: Baseline } | { state: 'retry'; reason: 'moving' | 'open' | 'small' | 'turned' };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2) : 0;
};
const mad = (xs: number[]) => {
  const m = median(xs);
  return median(xs.map((x) => Math.abs(x - m)));
};

/**
 * Neutral-face calibration: 2 s of a relaxed, closed mouth. Frames without a face pause the clock (they are skipped,
 * not counted). A moving or open mouth restarts it with a reason the screen can explain.
 */
export class Calibrator {
  private frames: Raw[] = [];
  private t0: number | null = null;
  reset() {
    this.frames = [];
    this.t0 = null;
  }
  push(r: Raw | null, tMs: number): CalStatus {
    if (!r) return { state: 'collecting', progress: this.progress(tMs) };
    if (this.t0 === null) this.t0 = tMs;
    this.frames.push(r);
    const elapsed = tMs - this.t0;
    if (elapsed < CALIBRATION.ms || this.frames.length < CALIBRATION.minFrames) return { state: 'collecting', progress: this.progress(tMs) };
    const f = this.frames;
    const col = (k: keyof Raw) => f.map((x) => x[k]);
    let reason: 'moving' | 'open' | 'small' | 'turned' | null = null;
    if (median(col('iodPx')) < CALIBRATION.minIodPx) reason = 'small';
    else if (Math.abs(median(col('yaw'))) > TURN.yaw) reason = 'turned';
    else if (mad(col('gap')) > CALIBRATION.maxGapMad || mad(col('width')) > CALIBRATION.maxWidthMad) reason = 'moving';
    else if (median(col('gap')) > CALIBRATION.maxGap) reason = 'open';
    this.reset();
    if (reason) return { state: 'retry', reason };
    const baseline = Object.fromEntries(RAW_KEYS.map((k) => [k, median(col(k))])) as Baseline;
    return { state: 'done', baseline };
  }
  private progress(tMs: number) {
    if (this.t0 === null) return 0;
    return Math.min(1, Math.min((tMs - this.t0) / CALIBRATION.ms, this.frames.length / CALIBRATION.minFrames));
  }
}

// ── relative shape ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * What the comparison works on, relative to the person's own neutral face:
 * - open: inner-lip aperture beyond rest, IOD units (≈ 0.17 for a clear ㅏ, ≈ 0 with the lips together)
 * - spread: mouth width change, fraction of the resting width (+0.1 ㅣ, −0.25 ㅜ)
 * - round: rounding, the rise of mouthPucker + mouthFunnel over rest (≈ 0.9 ㅜ ㅗ, ≈ 0 unrounded)
 */
export type Shape = { open: number; spread: number; round: number };
export const SHAPE_KEYS = ['open', 'spread', 'round'] as const satisfies readonly (keyof Shape)[];

export function shapeOf(r: Raw, b: Baseline): Shape {
  return {
    open: r.gap - b.gap,
    spread: b.width > 0 ? r.width / b.width - 1 : 0,
    round: Math.max(-0.4, Math.min(1.4, r.pucker + r.funnel - (b.pucker + b.funnel))),
  };
}

/**
 * The head has turned (> ~20°) or nodded (> ~10°) away from where it was at calibration. On avatar renders the
 * yaw proxy moves 0.15 per 15° and the nod proxy ±0.1 per 12°; agreement holds to 15° of turn and drops at 30° and at
 * a 12° nod down, so the mirror asks the learner to face the camera instead of reading those frames.
 */
export const turnedAway = (r: Raw, b: Baseline) => Math.abs(r.yaw) > TURN.yaw || Math.abs(r.yaw - b.yaw) > TURN.yaw || Math.abs(r.pitch - b.pitch) > TURN.pitch;
