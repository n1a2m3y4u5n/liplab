/**
 * Everything on the head besides the skin: teeth and gums, tongue, the dark of the mouth, eyes, lids, brows, hair,
 * ears. Each builder returns plain MeshData in head space (cm, see sdf.ts), or in a part's own space where it moves
 * rigidly (eyes and lids about the eye centre; lower teeth and tongue ride the jaw in head space).
 */
import { EYE, JAW_PIVOT, RIDGE, castOut, clamp01, headSdf, mix, sdfNormal, smoothstep } from './sdf';
import { Builder, lin, mixRgb, morphNormalDelta, vertexNormals, type MeshData } from './mesh';
import { JAW_DEG, REF, SKIN_HEX } from './skin';

const DEG = Math.PI / 180;

// ── teeth ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** labial face of each arch at height of the crowns: z as a function of x */
const archZ = (upper: boolean) => (x: number) => (upper ? 9.3 - 0.2 * x * x - 0.036 * x ** 4 : 9.02 - 0.22 * x * x - 0.042 * x ** 4);

type ToothSpec = { w: number; h: number; t: number; cusp?: boolean };
const UPPER_TEETH: ToothSpec[] = [
  { w: 0.86, h: 1.05, t: 0.68 },
  { w: 0.66, h: 0.9, t: 0.6 },
  { w: 0.76, h: 1.0, t: 0.78, cusp: true },
  { w: 0.7, h: 0.82, t: 0.86 },
  { w: 0.66, h: 0.76, t: 0.86 },
  { w: 1.0, h: 0.7, t: 1.0 },
];
const LOWER_TEETH: ToothSpec[] = [
  { w: 0.54, h: 0.9, t: 0.58 },
  { w: 0.6, h: 0.95, t: 0.6 },
  { w: 0.68, h: 1.02, t: 0.74, cusp: true },
  { w: 0.7, h: 0.8, t: 0.82 },
  { w: 0.72, h: 0.76, t: 0.86 },
  { w: 1.08, h: 0.7, t: 1.0 },
];
/** incisal edge height of the upper and lower front teeth (2 mm overbite, the lower ones behind) */
export const UPPER_EDGE = -6.12;
export const LOWER_EDGE = -5.92;

/**
 * One arch of teeth and its gum. Each tooth is a tapered rounded box standing on the arch, its labial face on the arch
 * curve; teeth further back get darker (the mouth's own shadow, which a single light cannot give).
 */
export function buildTeeth(upper: boolean): { teeth: MeshData; gum: MeshData } {
  const z = archZ(upper);
  const specs = upper ? UPPER_TEETH : LOWER_TEETH;
  const edge = upper ? UPPER_EDGE : LOWER_EDGE;
  const dirY = upper ? 1 : -1; // from the edge toward the gum
  const b = new Builder();
  const ENAMEL = lin(0xf3ede2), NECK = lin(0xe0d1bc);
  // walk the arch by arc length
  const arc = (x0: number, len: number) => {
    let x = x0, s = 0;
    const dx = 0.002;
    while (s < len) {
      const dz = z(x + dx) - z(x);
      s += Math.sqrt(dx * dx + dz * dz);
      x += dx;
    }
    return x;
  };
  const gumPts: { x: number; z: number; top: number }[] = [];
  for (const sgn of [-1, 1]) {
    let x0 = 0.015;
    specs.forEach((sp, k) => {
      const x1 = arc(x0, sp.w);
      const xc = (x0 + x1) / 2;
      // tangent along the arch and the labial normal
      const tz = (z(xc + 0.01) - z(xc - 0.01)) / 0.02;
      const tl = Math.sqrt(1 + tz * tz);
      const tx0 = 1 / tl, tzz = tz / tl;
      const nx = -tzz, nz = tx0; // outward (labial) for x > 0
      const cx = sgn * xc, cz = z(xc);
      const ux = sgn * tx0, uz = tzz;
      const ox = sgn * nx, oz = nz;
      const e = edge + (upper ? 1 : -1) * (k === 0 ? 0 : k === 1 ? 0.1 : k === 2 ? 0.02 : 0.12 + 0.03 * k);
      const back = clamp01((9.3 - cz) / 3.4);
      const shade = mix(1, 0.42, back);
      const start = b.count;
      const R = 9, C = 16;
      for (let r = 0; r <= R; r++) {
        const v = r / R; // 0 at the edge, 1 at the gum
        const yy = e + dirY * v * (sp.h + 0.35);
        const taper = 0.22 + 0.78 * Math.sqrt(Math.min(1, v * 1.6)); // thin at the incisal edge
        const widthK = (sp.cusp && v < 0.25 ? 0.55 + 1.8 * v : 1) * (1 - 0.12 * v);
        for (let c = 0; c < C; c++) {
          const a = (c / C) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const px = Math.sign(ca) * Math.pow(Math.abs(ca), 0.45) * (sp.w / 2 - 0.015) * widthK;
          const pz = (Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * 0.5 - 0.5) * sp.t * taper; // labial face at 0
          // rounded incisal edge
          const round = v < 0.06 ? 0.03 * (1 - v / 0.06) : 0;
          const X = cx + ux * px + ox * pz;
          const Z = cz + uz * px + oz * pz;
          const col = mixRgb(ENAMEL, NECK, smoothstep(0.45, 1, v));
          const lingual = sa < 0 ? 0.82 : 1;
          b.vert(X, yy + dirY * round, Z, col.map((q) => q * shade * lingual));
        }
      }
      // close the edge with a cap
      const t0 = b.tris;
      const cap = b.vert(cx + ox * -sp.t * 0.12, e - dirY * 0.01, cz + oz * -sp.t * 0.12, ENAMEL.map((q) => q * shade));
      for (let c = 0; c < C; c++) b.tri(cap, start + c, start + ((c + 1) % C));
      b.grid(start, R + 1, C, true);
      // outward from the tooth's own axis (a little toward the gum, so the flat cap at the edge faces away from it)
      b.orient(t0, (_x, y) => {
        const v = clamp01(((y - e) * dirY) / (sp.h + 0.35));
        const half = 0.5 * sp.t * (0.22 + 0.78 * Math.sqrt(Math.min(1, v * 1.6)));
        return [cx - ox * half, y + dirY * 0.06, cz - oz * half];
      });
      if (sgn > 0) gumPts.push({ x: xc, z: cz, top: e + dirY * sp.h });
      x0 = x1 + 0.02;
    });
  }
  const teeth = b.done();
  // gum: a band over the necks of the teeth, scalloped between them, on the labial side and over the top
  const g = new Builder();
  const GUM = lin(0xd88a86), GUM_D = lin(0x9c5056);
  const N = 60;
  const xs: number[] = [];
  const xmax = arc(0.015, specs.reduce((a, s) => a + s.w + 0.02, 0));
  for (let k = 0; k <= N; k++) xs.push(-xmax + (2 * xmax * k) / N);
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    for (const x of xs) {
      const ax = Math.abs(x);
      // neck height along the arch, with papillae reaching toward the edge between teeth
      let top = gumPts[gumPts.length - 1]!.top;
      let best = 9;
      for (const p of gumPts) if (Math.abs(p.x - ax) < best) ((best = Math.abs(p.x - ax)), (top = p.top));
      const nearest = gumPts.reduce((m, p) => Math.min(m, Math.abs(p.x - ax)), 9);
      const pap = 0.2 * Math.exp(-((ax / 0.25) ** 2)) + 0.16 * (1 - Math.exp(-((nearest / 0.12) ** 2))) * 0;
      const y0 = top - dirY * (0.22 + pap);
      const tz = (z(ax + 0.01) - z(ax - 0.01)) / 0.02;
      const tl = Math.sqrt(1 + tz * tz);
      const nx = (-tz / tl) * Math.sign(x || 1), nz = 1 / tl;
      // rows: labial edge → labial face → over the ridge → lingual
      const prof = [
        [0.07, 0],
        [0.12, 0.25],
        [0.1, 0.55],
        [-0.05, 0.85],
        [-0.45, 0.95],
        [-0.9, 0.7],
      ][r]!;
      const yy = y0 + dirY * prof[1]!;
      g.vert(x + nx * prof[0]!, yy, z(ax) + nz * prof[0]!, r < 3 ? GUM : GUM_D);
    }
  }
  g.grid(0, rows, xs.length, false);
  // outward: away from a line inside the gum ridge, above the necks and behind the labial face
  const ridgeY = gumPts[0]!.top + dirY * 0.45;
  g.orient(0, (x) => [x * 0.92, ridgeY, z(Math.abs(x)) - 0.45]);
  return { teeth, gum: g.done() };
}

// ── tongue ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const TONGUE_MORPHS = ['tongueTip', 'tipReach', 'tongueBody'] as const;
export type TongueInfo = { tip: number };

/**
 * The tongue in jaw space (it rides the jaw): a flattened, tapered body lying behind the lower teeth, its tip the
 * front pole. Morphs: the tip curls up to the alveolar ridge (tongueTip), an extra lift that cancels the jaw's own
 * opening so the tip still reaches the ridge on an open jaw (tipReach), and the back rising to the palate (tongueBody).
 */
export function buildTongue(): { mesh: MeshData; info: TongueInfo } {
  const b = new Builder();
  const R = 26, C = 28;
  const cx = 0, cy = -6.25, cz = 5.55, rx = 2.05, ry = 0.72, rz = 2.85;
  const TOP = lin(0xcf746f), SIDE = lin(0xb85d5c), UNDER = lin(0x8c3f45);
  // front pole (the tip) first so it has a known index
  const ring = (th: number, c: number) => {
    const ps = (c / C) * Math.PI * 2;
    const sx = Math.sin(th) * Math.cos(ps), sy = Math.sin(th) * Math.sin(ps), sz = Math.cos(th);
    const zn = sz; // +1 tip, −1 root
    // taper toward the tip, flatter underside, the back rises toward the palate
    const narrow = 1 - 0.42 * smoothstep(-0.1, 1, zn);
    let x = cx + rx * sx * narrow;
    let y = cy + ry * sy * (sy < 0 ? 0.75 : 1) + 0.55 * smoothstep(0.2, -1, zn) + 0.12 * smoothstep(0.6, -0.2, zn);
    const z = cz + rz * sz;
    // midline groove on the dorsum
    if (sy > 0) y -= 0.08 * Math.exp(-((x / 0.35) ** 2)) * smoothstep(0.9, 0.2, zn);
    x += 0;
    const shadeBack = mix(1, 0.4, smoothstep(0.4, -0.9, zn));
    const col = sy > 0.2 ? TOP : sy > -0.35 ? SIDE : UNDER;
    return { x, y, z, col: col.map((q) => q * shadeBack) };
  };
  const tipV = b.vert(cx, cy + 0.12, cz + rz, TOP);
  for (let r = 1; r < R; r++) {
    const th = (r / R) * Math.PI;
    for (let c = 0; c < C; c++) {
      const p = ring(th, c);
      b.vert(p.x, p.y, p.z, p.col);
    }
  }
  const back = b.vert(cx, cy + 0.6, cz - rz, UNDER.map((q) => q * 0.4));
  for (let c = 0; c < C; c++) {
    const c1 = (c + 1) % C;
    b.tri(tipV, 1 + c, 1 + c1);
    b.tri(back, 1 + (R - 2) * C + c1, 1 + (R - 2) * C + c);
  }
  b.grid(1, R - 1, C, true, false);
  const mesh = b.done();
  // fix the winding if needed: the tip normal must point forward
  if (mesh.normal[tipV * 3 + 2]! < 0) {
    for (let i = 0; i < mesh.index.length; i += 3) {
      const t = mesh.index[i + 1]!;
      mesh.index[i + 1] = mesh.index[i + 2]!;
      mesh.index[i + 2] = t;
    }
    mesh.normal = vertexNormals(mesh.position, mesh.index);
  }
  const P = mesh.position;
  const n = P.length / 3;
  const tip0 = [P[tipV * 3]!, P[tipV * 3 + 1]!, P[tipV * 3 + 2]!];
  // the ridge, seen from jaw space when the jaw is open by the reference angle
  const a = -REF.jaw * JAW_DEG * DEG;
  const dy = RIDGE.y - JAW_PIVOT.y, dz = RIDGE.z - JAW_PIVOT.z;
  const reach = [0, JAW_PIVOT.y + dy * Math.cos(a) - dz * Math.sin(a) - RIDGE.y, JAW_PIVOT.z + dy * Math.sin(a) + dz * Math.cos(a) - RIDGE.z];
  const lift = [0, RIDGE.y - tip0[1]!, RIDGE.z - tip0[2]!];
  const tipT = new Float32Array(n * 3), reachT = new Float32Array(n * 3), bodyT = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const y = P[v * 3 + 1]!, z = P[v * 3 + 2]!;
    const s = tip0[2]! - z; // distance back from the tip
    const w = Math.pow(1 - smoothstep(0, 2.7, s), 1.35);
    // the blade curls: the underside comes forward a little, the top behind the tip rises less
    const top = y > cy ? 1 : 0.85;
    tipT[v * 3 + 1] = lift[1]! * w * top;
    tipT[v * 3 + 2] = lift[2]! * w + 0.12 * w * (1 - w);
    reachT[v * 3 + 1] = reach[1]! * w;
    reachT[v * 3 + 2] = reach[2]! * w;
    const wb = Math.exp(-(((z - 4.4) / 1.9) ** 2)) * smoothstep(cy - 0.4, cy + 0.6, y);
    bodyT[v * 3 + 1] = 0.78 * wb;
    bodyT[v * 3 + 2] = -0.05 * wb;
  }
  const targets = [tipT, reachT, bodyT];
  mesh.morphs = {
    names: TONGUE_MORPHS,
    position: targets,
    normal: [
      morphNormalDelta(P, mesh.index, mesh.normal, [tipT], [1]),
      morphNormalDelta(P, mesh.index, mesh.normal, [tipT, reachT], [1, 1]).map((q, k) => q - morphNormalDelta(P, mesh.index, mesh.normal, [tipT], [1])[k]!),
      morphNormalDelta(P, mesh.index, mesh.normal, [bodyT], [1]),
    ],
  };
  return { mesh, info: { tip: tipV } };
}

// ── the dark of the mouth ─────────────────────────────────────────────────────────────────────────────────────────
/**
 * A rounded box behind the teeth, drawn from the inside only (BackSide, unlit): every line of sight that enters the
 * parted lips ends on it, dark red near the front, near black deep in.
 */
export function buildCavity(): MeshData {
  const b = new Builder();
  const R = 16, C = 24;
  const c = [0, -5.7, 5.7], h = [2.75, 2.2, 3.25];
  const FRONT = lin(0x3e1517), BACK = lin(0x100506);
  for (let r = 0; r <= R; r++) {
    const th = (r / R) * Math.PI;
    for (let k = 0; k < C; k++) {
      const ps = (k / C) * Math.PI * 2;
      const nx = Math.sin(th) * Math.cos(ps), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ps);
      const e = 0.62;
      const x = c[0]! + h[0]! * Math.sign(nx) * Math.abs(nx) ** e;
      const y = c[1]! + h[1]! * Math.sign(ny) * Math.abs(ny) ** e;
      const z = c[2]! + h[2]! * Math.sign(nz) * Math.abs(nz) ** e;
      const col = mixRgb(BACK, FRONT, smoothstep(3.4, 8.6, z) * (1 - 0.5 * smoothstep(-4.3, -3.6, y)));
      b.vert(x, y, z, col);
    }
  }
  b.grid(0, R + 1, C, true);
  // faces point out: drawn BackSide, only the far walls show, never the near wall in front of the teeth
  b.orient(0, () => c);
  return b.done();
}

// ── eyes ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Iris angular radius (from the eye centre) and pupil. */
const IRIS = 28 * DEG, PUPIL = 9.5 * DEG;

/** Eyeball in its own space (centre at 0, looking down +z), with a slight corneal bulge and texture coordinates: u
 *  around the visual axis, v = angle from it / π. */
export function buildEyeball(): MeshData {
  const b = new Builder();
  const R = 40, C = 40;
  for (let r = 0; r <= R; r++) {
    const th = (r / R) * Math.PI;
    // the cornea: a smooth cap over the iris (no point at the apex, so the catchlight stays round)
    const bulge = 0.055 * clamp01(1 - (th / (IRIS * 1.08)) ** 2) ** 2;
    const rad = EYE.r + bulge;
    for (let c = 0; c <= C; c++) {
      const ps = (c / C) * Math.PI * 2;
      const x = rad * Math.sin(th) * Math.cos(ps), y = rad * Math.sin(th) * Math.sin(ps), z = rad * Math.cos(th);
      // the sclera falls into shadow toward the lids
      const shade = mix(1, 0.62, smoothstep(0.5, 1.5, th));
      b.vert(x, y, z, [shade, shade, shade], c / C, th / Math.PI);
    }
  }
  b.grid(0, R + 1, C + 1, false);
  b.orient(0, () => [0, 0, 0]);
  return b.done(true);
}

/** RGBA texture for the eyeball (sRGB bytes): pupil, a warm dark-brown iris with radial fibres, limbal ring, sclera. */
export function eyeTexture(w = 64, h = 256): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const PUP = [14, 10, 9], IN = [118, 80, 52], MID = [80, 52, 34], OUT = [50, 33, 23], LIMB = [30, 20, 15];
  const SCL = [236, 228, 220], SCL_D = [222, 200, 192];
  for (let j = 0; j < h; j++) {
    const th = ((j + 0.5) / h) * Math.PI;
    for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w;
      const fib = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 23 + Math.sin(u * 37) * 2.1) * Math.sin(u * Math.PI * 2 * 9 + 1.3);
      let c: number[];
      if (th < PUPIL) c = PUP;
      else if (th < IRIS) {
        const s = (th - PUPIL) / (IRIS - PUPIL);
        const base = s < 0.18 ? IN : s < 0.7 ? MID.map((q, k) => q + (IN[k]! - q) * (0.7 - s) * 0.8) : OUT;
        const ring = Math.exp(-(((s - 0.16) / 0.05) ** 2)) * 0.25;
        const k = 0.78 + 0.32 * fib + ring;
        c = base.map((q) => q * k);
        if (s > 0.86) c = c.map((q, k2) => q + (LIMB[k2]! - q) * smoothstep(0.86, 1, s));
      } else {
        const s = smoothstep(IRIS, IRIS + 4 * DEG, th);
        const scl = SCL.map((q, k) => q + (SCL_D[k]! - q) * smoothstep(60 * DEG, 110 * DEG, th));
        c = LIMB.map((q, k) => q + (scl[k]! - q) * s);
      }
      const o = (j * w + i) * 4;
      out[o] = Math.max(0, Math.min(255, Math.round(c[0]!)));
      out[o + 1] = Math.max(0, Math.min(255, Math.round(c[1]!)));
      out[o + 2] = Math.max(0, Math.min(255, Math.round(c[2]!)));
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * The open eye (degrees about the eye's x axis, + up): upper and lower lid margins at the middle, how far they reach
 * across (β, from the inner corner − to the outer corner +) and the outer corner's lift. The skin shader cuts this
 * almond out of the lid dome (sdf.ts LID_R); a blink brings the upper margin down to the lower one.
 */
export const LID = { span: 63, upper: 22, lower: -20, tilt: 3.5 } as const;

// ── surface helpers ───────────────────────────────────────────────────────────────────────────────────────────────
/** the skin point straight in front of (x, y): march along −z from in front of the face */
function onFace(x: number, y: number): number[] {
  let z = 16;
  for (let i = 0; i < 80; i++) {
    const d = headSdf(x, y, z);
    if (d < 0.002) break;
    z -= Math.max(d * 0.8, 0.005);
  }
  let lo = z, hi = z + 0.05;
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (headSdf(x, y, m) > 0) hi = m;
    else lo = m;
  }
  return [x, y, (lo + hi) / 2];
}

// ── brows ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Both brows: tapered ribbons lying on the brow ridge, soft at the edges, fuller at the inner end. */
export function buildBrows(): MeshData {
  const b = new Builder();
  const BROW = lin(0x3a2920), EDGE = lin(0x8a6450);
  // centre line (x, y) and half-thickness from the inner head to the tail
  const pts = [
    [1.0, 2.86, 0.25],
    [1.6, 3.04, 0.245],
    [2.3, 3.2, 0.225],
    [3.05, 3.3, 0.2],
    [3.8, 3.28, 0.165],
    [4.45, 3.12, 0.115],
    [4.95, 2.86, 0.06],
  ];
  const n = 20;
  const across = [-1, -0.55, 0, 0.55, 1];
  const nrm = [0, 0, 0];
  for (const s of [1, -1]) {
    const start = b.count;
    for (let k = 0; k <= n; k++) {
      const f = (k / n) * (pts.length - 1);
      const i = Math.min(pts.length - 2, Math.floor(f));
      const t = f - i;
      const p0 = pts[i]!, p1 = pts[i + 1]!;
      const x = p0[0]! + (p1[0]! - p0[0]!) * t, y = p0[1]! + (p1[1]! - p0[1]!) * t, hw = p0[2]! + (p1[2]! - p0[2]!) * t;
      // direction along the brow → perpendicular in the face plane
      const dx = p1[0]! - p0[0]!, dy = p1[1]! - p0[1]!;
      const l = Math.hypot(dx, dy);
      const px = -dy / l, py = dx / l;
      for (const a of across) {
        const q = onFace(s * (x + px * a * hw), y + py * a * hw);
        sdfNormal(headSdf, q[0]!, q[1]!, q[2]!, nrm);
        const lift = 0.035 + 0.035 * (1 - a * a);
        const col = mixRgb(BROW, EDGE, Math.abs(a) > 0.9 ? 0.75 : 0.1 + 0.25 * (k / n));
        b.vert(q[0]! + nrm[0]! * lift, q[1]! + nrm[1]! * lift, q[2]! + nrm[2]! * lift, col);
      }
    }
    b.grid(start, n + 1, across.length);
  }
  b.orient(0, (_x, y) => [0, y, 0]);
  return b.done();
}

// ── hair ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** periodic smooth interpolation through (φ°, value) control points over |φ| ∈ [0, 180] */
function curve(pts: number[][], phiDeg: number): number {
  const a = Math.abs(phiDeg);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!;
    if (a <= x1!) {
      const t = (a - x0!) / (x1! - x0!);
      const ym = i > 0 ? pts[i - 1]![1]! : y0!, yp = i + 2 < pts.length ? pts[i + 2]![1]! : y1!;
      // Catmull-Rom
      const t2 = t * t, t3 = t2 * t;
      return 0.5 * (2 * y0! + (-ym + y1!) * t + (2 * ym - 5 * y0! + 4 * y1! - yp) * t2 + (-ym + 3 * y0! - 3 * y1! + yp) * t3);
    }
  }
  return pts[pts.length - 1]![1]!;
}
/** hairline elevation (degrees) around the head */
const HAIRLINE = [
  [0, 46],
  [22, 44.5],
  [42, 39],
  [58, 31],
  [70, 20],
  [80, 13],
  [92, 15],
  [106, 16],
  [122, 6],
  [140, -6],
  [160, -22],
  [180, -27],
];
/** thickness (cm) around the head at the sides; the top is fuller */
const SIDE_T = [
  [0, 1.0],
  [45, 0.9],
  [85, 0.55],
  [120, 0.7],
  [180, 0.85],
];

/**
 * Hairline elevation (degrees) at azimuth φ (degrees, + toward the avatar's left): the line round the head, then a
 * side-swept fringe over the forehead, deeper on the avatar's left, its edge broken into soft strands.
 */
function hairline(phiDeg: number): number {
  const fringe = 13.5 * Math.exp(-(((phiDeg - 14) / 31) ** 2)) + 5 * Math.exp(-(((phiDeg + 24) / 15) ** 2));
  const strands = (0.7 * Math.sin(phiDeg * 0.26 + 0.7) + 0.25 * Math.sin(phiDeg * 0.55 + 2.1)) * Math.exp(-((phiDeg / 50) ** 2));
  return curve(HAIRLINE, phiDeg) - fringe + strands;
}

/**
 * Short, soft hair: a shell over the skull, fuller on top, with a side-swept fringe. The edge keeps a little thickness
 * and turns in to the skin (a real edge that catches light and casts a line of shadow, not a painted-on border).
 */
export function buildHair(): MeshData {
  const b = new Builder();
  const HAIR = lin(0x2a1f1a), HAIR_L = lin(0x3d2d24), UNDER = lin(0x1a1310);
  const C = 192, R = 30;
  const d = [0, 0, 0];
  const at = (phiDeg: number, lamDeg: number, lift: number, col: readonly number[]) => {
    const phi = phiDeg * DEG, lam = lamDeg * DEG;
    d[0] = Math.cos(lam) * Math.sin(phi);
    d[1] = Math.sin(lam);
    d[2] = Math.cos(lam) * Math.cos(phi);
    const rr = castOut(headSdf, d[0]!, d[1]!, d[2]!) + lift;
    return b.vert(d[0]! * rr, d[1]! * rr, d[2]! * rr, col);
  };
  for (let r = 0; r <= R; r++) {
    for (let c = 0; c < C; c++) {
      const phiDeg = -180 + (360 * c) / C;
      const hl = hairline(phiDeg);
      // rows closer together toward the edge, where the fringe thins and turns in
      const lamDeg = 89.3 - (89.3 - hl) * Math.pow(r / R, 0.75);
      const edge = (lamDeg - hl) / 6;
      const front = Math.exp(-((phiDeg / 62) ** 2));
      let T = mix(curve(SIDE_T, phiDeg), 1.5, smoothstep(36, 80, lamDeg));
      // the sweep of the fringe lifts off the forehead toward the avatar's left
      T += 0.42 * Math.exp(-(((phiDeg - 16) / 36) ** 2) - (((lamDeg - 50) / 13) ** 2));
      // gentle clumps along the flow
      T += 0.05 * Math.sin(phiDeg * 0.23 + lamDeg * 0.06) * smoothstep(0.3, 2, edge);
      // the edge: thin, but never zero (the fringe keeps a visible lip; sideburns and nape go thinner)
      T *= mix(mix(0.1, 0.38, front), 1, Math.pow(smoothstep(0, 1, edge), 0.6));
      // strands: a faint light/dark streak along the flow, lighter on top where the light falls
      const streak = 0.5 + 0.5 * Math.sin(phiDeg * 1.9 + 2.4 * Math.sin(lamDeg * 0.12));
      const col = mixRgb(HAIR, HAIR_L, smoothstep(50, 85, lamDeg) * 0.55 + 0.25 * streak).map((q) => q * (1 - 0.35 * (1 - smoothstep(0, 0.5, edge))));
      at(phiDeg, lamDeg, T + 0.015, col);
    }
  }
  // the lip: from the edge, in to the skin just past the hairline
  for (let c = 0; c < C; c++) {
    const phiDeg = -180 + (360 * c) / C;
    at(phiDeg, hairline(phiDeg) - 0.25, 0.01, UNDER);
  }
  // crown cap
  const top = b.vert(0, castOut(headSdf, 0, 1, 0) + 1.5, 0, HAIR_L);
  for (let c = 0; c < C; c++) b.tri(top, c, (c + 1) % C);
  b.grid(0, R + 2, C, true);
  b.orient(0, () => [0, 1.5, -0.6]);
  return b.done();
}

// ── ears ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Both ears: a rounded plate with a rolled rim (helix), an inner ridge (antihelix), the bowl (concha) and a soft lobe,
 * standing off the head toward the back. Built in the ear's own plane, then tilted and placed.
 */
export function buildEars(): MeshData {
  const b = new Builder();
  const EAR = lin(SKIN_HEX.ear), EAR_D = lin(0xc48a78);
  const R = 16, C = 40;
  for (const s of [1, -1]) {
    const start = b.count;
    // local plane: a forward (toward the face), v up, w out of the plane (lateral)
    const pt = (rho: number, ps: number, lateral: boolean) => {
      const ca = Math.cos(ps), sa = Math.sin(ps);
      const lobe = sa < 0 ? 1 - 0.2 * (-sa) : 1;
      const a = rho * 1.62 * ca * lobe;
      const v = rho * 3.0 * sa * (sa < 0 ? 1.02 : 1);
      // rim: along the top and back, fading at the front where it joins the head
      const rimOn = smoothstep(-0.35, 0.35, -ca + 0.55 * sa) * (1 - smoothstep(-0.55, -0.85, sa));
      const rim = 0.38 * Math.pow(Math.max(0, Math.sin(Math.PI * clamp01((rho - 0.7) / 0.3))), 0.7) * rimOn;
      const anti = 0.16 * Math.exp(-(((rho - 0.52) / 0.1) ** 2)) * smoothstep(-0.3, 0.3, -ca) * smoothstep(-0.8, -0.2, sa);
      const concha = -0.32 * Math.exp(-(((a - 0.25) / 0.6) ** 2) - (((v + 0.25) / 0.85) ** 2));
      const lobeT = 0.12 * smoothstep(-0.5, -0.9, sa) * (1 - rho);
      const base = 0.28 * (1 - rho * rho) + 0.08;
      const w = lateral ? base + rim + anti + concha + lobeT : -0.12 * (1 - rho * rho) - 0.04;
      const shade = lateral ? mix(1, 0.72, clamp01(-concha * 2.4)) : 0.85;
      return { a, v, w, col: mixRgb(EAR, EAR_D, lateral ? clamp01(-concha * 2) : 0.3).map((q) => q * shade) };
    };
    const place = (a: number, v: number, w: number): number[] => {
      // tilt the top back 14°, swing the back edge out 24°, then sit just behind the jaw joint
      const tb = 14 * DEG, sw = 24 * DEG;
      const a1 = a * Math.cos(tb) - v * Math.sin(tb);
      const v1 = a * Math.sin(tb) + v * Math.cos(tb);
      const w2 = w * Math.cos(sw) - a1 * Math.sin(sw);
      const a2 = a1 * Math.cos(sw) + w * Math.sin(sw);
      return [s * (6.95 + w2), 0.0 + v1, -1.55 + a2];
    };
    // built in the ear's own plane (a, v, w), where both faces are height fields over the plane: their outward side is
    // simply ±w, then placed on the head (mirrored for the avatar's right ear)
    const t0 = b.tris;
    const ring = (lateral: boolean) => {
      const first = b.count;
      for (let r = 0; r <= R; r++) {
        for (let c = 0; c < C; c++) {
          const p = pt(r / R, (c / C) * Math.PI * 2, lateral);
          b.vert(p.a, p.v, p.w, p.col);
        }
      }
      const tf = b.tris;
      b.grid(first, R + 1, C, true);
      b.orient(tf, (a, v) => [a, v, lateral ? -0.02 : 0.05]);
      return first;
    };
    const lat0 = ring(true), med0 = ring(false);
    // seal the rim between the faces
    const tr = b.tris;
    for (let c = 0; c < C; c++) {
      const c1 = (c + 1) % C;
      b.quad(lat0 + R * C + c, lat0 + R * C + c1, med0 + R * C + c1, med0 + R * C + c);
    }
    b.orient(tr, () => [0, 0, 0]);
    for (let v = start; v < b.count; v++) {
      const q = place(b.pos[v * 3]!, b.pos[v * 3 + 1]!, b.pos[v * 3 + 2]!);
      b.pos[v * 3] = q[0]!;
      b.pos[v * 3 + 1] = q[1]!;
      b.pos[v * 3 + 2] = q[2]!;
    }
    // (a, v, w) → (s·w, v, a) swaps two axes: on the left ear that turns the triangles inside out, the right ear's
    // mirror turns them back
    if (s > 0) {
      for (let t = t0; t < b.tris; t++) {
        const k = b.idx[t * 3 + 1]!;
        b.idx[t * 3 + 1] = b.idx[t * 3 + 2]!;
        b.idx[t * 3 + 2] = k;
      }
    }
  }
  const m = b.done();
  // occlusion where the ear meets the head
  for (let v = 0; v < m.position.length / 3; v++) {
    const x = m.position[v * 3]!, y = m.position[v * 3 + 1]!, z = m.position[v * 3 + 2]!;
    const k = mix(0.55, 1, smoothstep(0, 1.0, headSdf(x, y, z)));
    m.color[v * 3] *= k;
    m.color[v * 3 + 1] *= k;
    m.color[v * 3 + 2] *= k;
  }
  return m;
}
