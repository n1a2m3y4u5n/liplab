import { describe, expect, it } from 'vitest';
import { emptyParams, type Params } from '@liplab/avatar-motion';
import { buildHead, type HeadModel } from './model';
import { faceInfluences, jawAngle, morphed, rotateJaw, tongueInfluences } from './pose';
import { FACE_MORPHS } from './skin';
import { TONGUE_MORPHS } from './parts';
import { RIDGE } from './sdf';

// one build for the whole file (a few hundred ms); the determinism test builds a second one
const head: HeadModel = buildHead();
const { skin, skinInfo: info } = head;

const pose = (p: Partial<Params>): Params => ({ ...emptyParams(), closure: 0, ...p });

/** the mouth opening seen from the front: area between the upper and lower seam copies (cm²) */
function aperture(p: Params): number {
  const infl = faceInfluences(p);
  let area = 0;
  let prev: { x: number; gap: number } | null = null;
  for (let k = 0; k < info.seamUpper.length; k++) {
    const u = morphed(skin, info.seamUpper[k]!, infl), l = morphed(skin, info.seamLower[k]!, infl);
    const cur = { x: (u[0]! + l[0]!) / 2, gap: Math.max(0, u[1]! - l[1]!) };
    if (prev) area += ((cur.gap + prev.gap) / 2) * Math.abs(cur.x - prev.x);
    prev = cur;
  }
  return area;
}
/** the smallest vertical distance between the lips, anywhere along the slit */
function minGap(p: Params): number {
  const infl = faceInfluences(p);
  let m = Infinity;
  for (let k = 0; k < info.seamUpper.length; k++) {
    const u = morphed(skin, info.seamUpper[k]!, infl), l = morphed(skin, info.seamLower[k]!, infl);
    m = Math.min(m, Math.hypot(u[0]! - l[0]!, u[1]! - l[1]!, u[2]! - l[2]!));
  }
  return m;
}
const mouthWidth = (p: Params) => {
  const infl = faceInfluences(p);
  return morphed(skin, info.corners[1], infl)[0]! - morphed(skin, info.corners[0], infl)[0]!;
};
const meanLipDz = (p: Params) => {
  const infl = faceInfluences(p);
  let s = 0;
  for (const v of info.lips) s += morphed(skin, v, infl)[2]! - skin.position[v * 3 + 2]!;
  return s / info.lips.length;
};

describe('procedural head: geometry', () => {
  it('has one morph target per face channel, finite everywhere, and a sane size', () => {
    expect(skin.morphs?.names).toEqual(FACE_MORPHS);
    expect(head.tongue.morphs?.names).toEqual(TONGUE_MORPHS);
    for (const m of [skin, head.hair, head.ears, head.brows, head.eyeball, head.teethUpper, head.teethLower, head.tongue, head.cavity]) {
      expect(m.position.every(Number.isFinite)).toBe(true);
      expect(m.normal.every(Number.isFinite)).toBe(true);
      expect(m.index.every((i) => i < m.position.length / 3)).toBe(true);
    }
    for (const t of skin.morphs!.position) expect(t.every(Number.isFinite)).toBe(true);
    // budget for a mid phone: well under 50k vertices in all
    expect(head.stats.vertices).toBeLessThan(50_000);
  });

  it('is deterministic: two builds are identical', () => {
    const again = buildHead();
    const same = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.prototype.every.call(a, (v: number, i: number) => v === b[i]);
    expect(same(again.skin.position, skin.position)).toBe(true);
    expect(same(again.skin.index, skin.index)).toBe(true);
    again.skin.morphs!.position.forEach((t, k) => expect(same(t, skin.morphs!.position[k]!)).toBe(true));
    expect(same(again.tongue.position, head.tongue.position)).toBe(true);
    expect(same(again.eyeTexture.data, head.eyeTexture.data)).toBe(true);
  });
});

describe('procedural head: the mouth follows the engine', () => {
  it('closure = 1 seals the lips with no gap, whatever the jaw (ㅁㅂㅍ)', () => {
    for (const jaw of [0, 0.05, 0.14, 0.3, 0.45, 0.6]) {
      for (const extra of [{}, { press: 0.8 }, { round: 0.6, protrude: 0.5 }, { width: 0.3, lipPart: 0.3, upperLip: 0.3 }]) {
        expect(minGap(pose({ jaw, closure: 1, ...extra }))).toBeLessThan(1e-4);
      }
    }
  });

  it('the opening grows with the jaw', () => {
    const areas = [0.05, 0.15, 0.25, 0.35, 0.45, 0.6].map((jaw) => aperture(pose({ jaw, lipPart: 0.08 })));
    for (let k = 1; k < areas.length; k++) expect(areas[k]!).toBeGreaterThan(areas[k - 1]!);
    // ㅏ (jaw .45) opens clearly: more than a square centimetre seen from the front
    expect(aperture(pose({ jaw: 0.45, lipPart: 0.07 }))).toBeGreaterThan(1.0);
  });

  it('rounding narrows the mouth, spreading widens it', () => {
    const rest = mouthWidth(pose({}));
    expect(mouthWidth(pose({ round: 0.45 }))).toBeLessThan(rest - 0.3);
    expect(mouthWidth(pose({ round: 0.75 }))).toBeLessThan(mouthWidth(pose({ round: 0.45 })));
    expect(mouthWidth(pose({ width: 0.32 }))).toBeGreaterThan(rest + 0.3);
  });

  it('protrusion pushes the lips forward more than rounding does (ㅗ reads in profile)', () => {
    const p = meanLipDz(pose({ protrude: 0.6 }));
    const r = meanLipDz(pose({ round: 0.6 }));
    expect(p).toBeGreaterThan(0.4);
    expect(p).toBeGreaterThan(r * 1.5);
  });

  it('the tongue tip reaches the ridge behind the upper teeth at tongueTip = 1 (ㄷㄴㄹ), open jaw or not', () => {
    const tip = head.tongueInfo.tip;
    for (const jaw of [0, 0.14, 0.3]) {
      const p = pose({ jaw, tongueTip: 1 });
      const q = morphed(head.tongue, tip, tongueInfluences(p));
      rotateJaw(q[1]!, q[2]!, jawAngle(p), q);
      expect(Math.hypot(q[0]! - RIDGE.x, q[1]! - RIDGE.y, q[2]! - RIDGE.z)).toBeLessThan(0.4);
    }
    // at rest it lies low, behind the lower teeth
    const rest = morphed(head.tongue, tip, tongueInfluences(pose({})));
    expect(RIDGE.y - rest[1]!).toBeGreaterThan(0.8);
  });
});
