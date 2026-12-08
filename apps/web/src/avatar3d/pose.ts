/**
 * Engine parameters → this head. The procedural head's "rig profile": morph influences (including the non-linear ones:
 * what opens the lips is gated by 1 − closure, the seal grows with closure × jaw) and the rigid layers (jaw, eyes, lids,
 * brows, head). Pure and allocation-free per frame, so tests pose the head on the CPU exactly as the GPU does.
 *
 * The commissioned head will get its own mapping (an avatar-motion RigProfile); the engine does not change.
 */
import type { Params } from '@liplab/avatar-motion';
import { FACE_MORPHS, JAW_DEG, REF } from './skin';
import { TONGUE_MORPHS } from './parts';
import { JAW_PIVOT } from './sdf';
import type { MeshData } from './mesh';

const DEG = Math.PI / 180;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const pos = (v: number) => (v > 0 ? v : 0);

export const FACE = Object.fromEntries(FACE_MORPHS.map((n, i) => [n, i])) as Record<(typeof FACE_MORPHS)[number], number>;
export const TONGUE = Object.fromEntries(TONGUE_MORPHS.map((n, i) => [n, i])) as Record<(typeof TONGUE_MORPHS)[number], number>;

/** Morph influences for the skin, in FACE_MORPHS order. */
export function faceInfluences(p: Pick<Params, 'jaw' | 'lipPart' | 'upperLip' | 'width' | 'round' | 'protrude' | 'philtrum' | 'closure' | 'press' | 'smile'>, out: Float32Array | number[] = new Float32Array(FACE_MORPHS.length)) {
  const c = clamp01(p.closure);
  const open = 1 - c;
  const jaw = pos(p.jaw) / REF.jaw;
  const round = pos(p.round) / REF.round;
  out[FACE.jaw] = jaw;
  out[FACE.jawSeal] = c * jaw;
  out[FACE.lipPart] = (pos(p.lipPart) / REF.lipPart) * open;
  out[FACE.upperLip] = (pos(p.upperLip) / REF.upperLip) * open;
  out[FACE.width] = pos(p.width) / REF.width;
  out[FACE.round] = round;
  out[FACE.roundOpen] = round * open;
  out[FACE.roundSeal] = round * jaw * open;
  out[FACE.protrude] = pos(p.protrude) / REF.protrude;
  out[FACE.philtrum] = pos(p.philtrum) / REF.philtrum;
  out[FACE.press] = pos(p.press) / REF.press;
  out[FACE.smile] = pos(p.smile) / REF.smile;
  return out;
}

/** Morph influences for the tongue, in TONGUE_MORPHS order. */
export function tongueInfluences(p: Pick<Params, 'jaw' | 'tongueTip' | 'tongueBody'>, out: Float32Array | number[] = new Float32Array(TONGUE_MORPHS.length)) {
  const tip = clamp01(p.tongueTip);
  out[TONGUE.tongueTip] = tip;
  out[TONGUE.tipReach] = (tip * pos(p.jaw)) / REF.jaw;
  out[TONGUE.tongueBody] = clamp01(p.tongueBody);
  return out;
}

/** Jaw rotation (radians) about the x axis through JAW_PIVOT; positive opens. */
export const jawAngle = (p: Pick<Params, 'jaw'>) => pos(p.jaw) * JAW_DEG * DEG;

/** Rotate a head-space point about the jaw pivot (what the lower teeth and tongue do). */
export function rotateJaw(y: number, z: number, angle: number, out: number[]): number[] {
  const dy = y - JAW_PIVOT.y, dz = z - JAW_PIVOT.z;
  const c = Math.cos(angle), s = Math.sin(angle);
  out[1] = JAW_PIVOT.y + dy * c - dz * s;
  out[2] = JAW_PIVOT.z + dy * s + dz * c;
  return out;
}

/** Position of vertex `v` with morph influences applied (CPU copy of the GPU's relative morph targets). */
export function morphed(m: MeshData, v: number, infl: ArrayLike<number>, out: number[] = [0, 0, 0]): number[] {
  out[0] = m.position[v * 3]!;
  out[1] = m.position[v * 3 + 1]!;
  out[2] = m.position[v * 3 + 2]!;
  const t = m.morphs?.position ?? [];
  for (let k = 0; k < t.length; k++) {
    const w = infl[k] ?? 0;
    if (!w) continue;
    out[0] += t[k]![v * 3]! * w;
    out[1] += t[k]![v * 3 + 1]! * w;
    out[2] += t[k]![v * 3 + 2]! * w;
  }
  return out;
}

export type Layers = {
  /** 0 open … 1 shut (the skin shader closes the eye cut) */
  blink: number;
  /** the lids follow the eye's pitch a little (degrees) */
  lidFollow: number;
  eyeYaw: number;
  eyePitch: number;
  head: { pitch: number; yaw: number; roll: number };
  /** brow lift, cm */
  brow: number;
  /** breathing rise, cm */
  breath: number;
};
export const emptyLayers = (): Layers => ({ blink: 0, lidFollow: 0, eyeYaw: 0, eyePitch: 0, head: { pitch: 0, yaw: 0, roll: 0 }, brow: 0, breath: 0 });

/**
 * Upper face and head. `calm` (reduced motion) keeps speech and blinks but stills the idle sway: no head rotation, no
 * breathing, no drifting gaze.
 */
export function layers(p: Pick<Params, 'blink' | 'gazeX' | 'gazeY' | 'headPitch' | 'headYaw' | 'headRoll' | 'brow' | 'breath'>, calm: boolean, out: Layers = emptyLayers()): Layers {
  const blink = clamp01(p.blink);
  const gy = calm ? 0 : p.gazeY;
  out.eyeYaw = (calm ? 0 : p.gazeX) * DEG;
  out.eyePitch = gy * DEG;
  out.blink = blink;
  // the lids follow the eye a little when it looks up or down
  out.lidFollow = 0.4 * gy;
  out.head.pitch = calm ? 0 : p.headPitch * DEG;
  out.head.yaw = calm ? 0 : p.headYaw * DEG;
  out.head.roll = calm ? 0 : p.headRoll * DEG;
  out.brow = clamp01(p.brow) * 0.32;
  out.breath = calm ? 0 : clamp01(p.breath) * 0.05;
  return out;
}
