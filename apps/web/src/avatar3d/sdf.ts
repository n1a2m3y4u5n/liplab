/**
 * The procedural head's shape as a signed distance field (centimetres, pure arithmetic, no allocation).
 *
 * Frame: origin halfway between the ear canals; +x is the avatar's left (the viewer's right in the front view), +y up,
 * +z forward (the face looks down +z). Proportions follow adult anthropometric means (tragion–subnasale ≈ 10 cm, mouth
 * width ≈ 4.8 cm, interpupillary distance ≈ 6.4 cm), softened a little toward a calm, friendly, stylised face.
 *
 * The field holds only the large, smooth masses (skull, face, jaw, nose, chin, neck, eye sockets). The lips, the
 * philtrum and the folds are added later as a forward relief on the sampled surface (build.ts), where the grid rows can
 * follow the vermilion borders exactly.
 */

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, v: number) => {
  const t = clamp01((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
/** polynomial smooth minimum (Quilez): blends two surfaces over a band of width k */
export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** ellipsoid bound (Quilez): exact on the surface, a good bound near it */
export function ell(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const ax = x / rx, ay = y / ry, az = z / rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / rx, by = ay / ry, bz = az / rz;
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}

/** distance to the segment a–b minus a radius that runs from ra (at a) to rb (at b) */
export function cone(x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number): number {
  const px = x - ax, py = y - ay, pz = z - az;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = clamp01((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz));
  const qx = px - dx * h, qy = py - dy * h, qz = pz - dz * h;
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - mix(ra, rb, h);
}

/** Landmarks shared by the shell, the eyes, the teeth and the tongue (cm). */
export const EYE = { x: 3.15, y: 1.15, z: 7.45, r: 1.24 } as const;
/** the eye socket: a hollow around the eyeball, filled again by the lid dome (the skin over the eye, radius LID_R) */
export const SOCKET = { dx: -0.3, dy: -0.1, rx: 1.62, ry: 1.42, rz: 1.62 } as const;
export const LID_R = 1.37;
/** temporomandibular pivot: the jaw opens by rotating about the x axis through this point */
export const JAW_PIVOT = { y: 0.3, z: 1.1 } as const;
/** the lip seam (stomion) at the centre and the mouth half-width at rest */
export const MOUTH = { y: -5.85, w: 2.42 } as const;
/** alveolar ridge: just behind the upper incisors, where ㄴ ㄷ ㅌ ㄹ put the tongue tip */
export const RIDGE = { x: 0, y: -4.85, z: 8.25 } as const;

/** The skin without the ears (the outermost surface along rays from the origin is the shell). */
export function headSdf(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  // skull: a long ellipsoid, a fuller forehead in front of it
  let d = ell(x, y - 2.5, z + 1.15, 7.25, 10.0, 9.75);
  d = smin(d, ell(x, y - 5.0, z - 2.7, 6.05, 6.1, 6.6), 2.6);
  // midface and cheekbones
  d = smin(d, ell(x, y + 1.1, z - 3.95, 5.7, 5.3, 5.35), 2.4);
  d = smin(d, ell(ax - 4.2, y - 0.1, z - 4.9, 2.15, 1.6, 2.5), 2.2);
  // the soft cheek below the cheekbone (fuller, younger)
  d = smin(d, ell(ax - 3.55, y + 3.7, z - 5.0, 2.65, 2.85, 2.6), 2.3);
  // mandible: body, rami, the line from the jaw angle to the chin
  d = smin(d, ell(x, y + 5.6, z - 4.6, 4.75, 3.8, 4.7), 2.0);
  d = smin(d, cone(ax, y, z, 4.55, -0.8, 0.2, 4.0, -6.5, 0.9, 0.95, 0.6), 2.4);
  d = smin(d, cone(ax, y, z, 4.1, -6.8, 1.2, 1.75, -9.35, 6.35, 0.7, 1.0), 2.5);
  // chin
  d = smin(d, ell(x, y + 8.75, z - 7.1, 2.3, 1.75, 2.35), 1.7);
  // the muzzle over the dental arch: the lips sit on it
  d = smin(d, ell(x, y + 5.35, z - 6.95, 3.35, 2.75, 2.85), 1.5);
  // brow ridge
  d = smin(d, ell(x, y - 3.35, z - 8.0, 5.25, 1.2, 1.5), 1.4);
  // nose: bridge, tip, wings, base
  const nose0 = cone(x, y, z, 0, 2.7, 8.85, 0, -1.55, 10.8, 0.55, 0.8);
  let nose = smin(nose0, ell(x, y + 1.95, z - 10.9, 1.02, 0.92, 0.98), 0.7);
  nose = smin(nose, ell(ax - 1.2, y + 2.5, z - 9.6, 0.72, 0.64, 0.9), 0.55);
  nose = smin(nose, ell(x, y + 2.9, z - 10.0, 0.7, 0.52, 0.82), 0.5);
  d = smin(d, nose, 0.75);
  // eye sockets: the eyeball and lids sit in them
  // eyes: a hollow round each eye, then the lid dome over the eyeball; the open eye is cut out of the dome in the skin
  // shader (scene.ts), so blinking moves no geometry and the surface never has a hole for the grid to stumble on
  const ex = ax - EYE.x, ey = y - EYE.y, ez = z - EYE.z;
  // the face steps back between the eye and the bridge of the nose, so the inner corner sits deep
  d = smax(d, -ell(ax - 2.25, y - 1.1, z - 9.5, 1.2, 1.5, 1.25), 1.15);
  d = smax(d, -ell(ex - SOCKET.dx, ey - SOCKET.dy, ez, SOCKET.rx, SOCKET.ry, SOCKET.rz), 0.6);
  d = smin(d, Math.sqrt(ex * ex + ey * ey + ez * ez) - LID_R, 0.4);
  // neck: an elliptic column leaning slightly forward, joined softly under the jaw and at the nape
  const nz = z + 1.35 + 0.13 * (y + 6);
  let neck = (Math.sqrt((x / 4.95) ** 2 + (nz / 4.6) ** 2) - 1) * 4.7;
  neck = Math.max(neck, y - 0.5);
  neck = Math.max(neck, -y - 34);
  return smin(d, neck, 2.2);
}

/** Ears for occlusion only (the ear meshes are separate): keeps the skin dark where an ear meets the head. */
export function earProxy(x: number, y: number, z: number): number {
  return ell(Math.abs(x) - 7.25, y - 0.05, z + 1.55, 0.85, 3.0, 1.75);
}

/** Outward unit normal of the field by central differences. */
export function sdfNormal(f: (x: number, y: number, z: number) => number, x: number, y: number, z: number, out: number[]): number[] {
  const e = 0.01;
  const nx = f(x + e, y, z) - f(x - e, y, z);
  const ny = f(x, y + e, z) - f(x, y - e, z);
  const nz = f(x, y, z + e) - f(x, y, z - e);
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  out[0] = nx / l;
  out[1] = ny / l;
  out[2] = nz / l;
  return out;
}

/**
 * Distance from the origin to the outermost surface along the unit direction (dx, dy, dz): march in from outside, then
 * bisect. Returns `rMax` if the ray misses (never happens for the head).
 */
export function castOut(f: (x: number, y: number, z: number) => number, dx: number, dy: number, dz: number, rMax = 26): number {
  let r = rMax;
  let prev = r;
  for (let i = 0; i < 96; i++) {
    const s = f(dx * r, dy * r, dz * r);
    if (s < 0.002) break;
    prev = r;
    r -= Math.max(s * 0.8, 0.01);
    if (r <= 0) return 0;
  }
  // refine between the last outside point and the first inside point
  let lo = r, hi = prev;
  for (let i = 0; i < 14; i++) {
    const m = (lo + hi) / 2;
    if (f(dx * m, dy * m, dz * m) > 0) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

/**
 * Ambient occlusion from the field (Quilez): how much of the space just outside a surface point is filled. 1 = open,
 * lower = tucked in (nostrils, mouth corners, eye sockets, under the jaw).
 */
export function sdfOcclusion(f: (x: number, y: number, z: number) => number, x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
  let occ = 0;
  let w = 1;
  for (let i = 1; i <= 5; i++) {
    const h = 0.18 * Math.pow(i, 1.45);
    const d = f(x + nx * h, y + ny * h, z + nz * h);
    occ += (h - d) * w;
    w *= 0.62;
  }
  return clamp01(1 - 0.42 * occ);
}
