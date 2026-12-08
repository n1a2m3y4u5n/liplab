/**
 * The whole procedural head as plain data, built once per page and kept (a few tens of milliseconds; nothing is
 * downloaded and no third-party mesh is involved).
 */
import { EYE } from './sdf';
import { buildSkin, type SkinInfo } from './skin';
import { buildBrows, buildCavity, buildEars, buildEyeball, buildHair, buildTeeth, buildTongue, eyeTexture, type TongueInfo } from './parts';
import type { MeshData } from './mesh';

export type HeadModel = {
  skin: MeshData;
  skinInfo: SkinInfo;
  hair: MeshData;
  ears: MeshData;
  brows: MeshData;
  /** one eyeball in eye space; placed at ±EYE.x */
  eyeball: MeshData;
  eyeTexture: { data: Uint8Array; width: number; height: number };
  teethUpper: MeshData;
  gumUpper: MeshData;
  /** lower teeth, gum and tongue are in head space at rest and rotate with the jaw */
  teethLower: MeshData;
  gumLower: MeshData;
  tongue: MeshData;
  tongueInfo: TongueInfo;
  cavity: MeshData;
  eyes: { x: number; y: number; z: number };
  stats: { vertices: number; triangles: number; buildMs: number };
};

export function buildHead(): HeadModel {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { mesh: skin, info: skinInfo } = buildSkin();
  const up = buildTeeth(true);
  const lo = buildTeeth(false);
  const { mesh: tongue, info: tongueInfo } = buildTongue();
  const m: Omit<HeadModel, 'stats'> = {
    skin,
    skinInfo,
    hair: buildHair(),
    ears: buildEars(),
    brows: buildBrows(),
    eyeball: buildEyeball(),
    eyeTexture: { data: eyeTexture(64, 256), width: 64, height: 256 },
    teethUpper: up.teeth,
    gumUpper: up.gum,
    teethLower: lo.teeth,
    gumLower: lo.gum,
    tongue,
    tongueInfo,
    cavity: buildCavity(),
    eyes: { x: EYE.x, y: EYE.y, z: EYE.z },
  };
  const meshes = [m.skin, m.hair, m.ears, m.brows, m.eyeball, m.eyeball, m.teethUpper, m.gumUpper, m.teethLower, m.gumLower, m.tongue, m.cavity];
  const vertices = meshes.reduce((a, x) => a + x.position.length / 3, 0);
  const triangles = meshes.reduce((a, x) => a + x.index.length / 3, 0);
  const buildMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return { ...m, stats: { vertices, triangles, buildMs } };
}

let cached: HeadModel | null = null;
/** The head for this page (built on first use). */
export function headModel(): HeadModel {
  return (cached ??= buildHead());
}
