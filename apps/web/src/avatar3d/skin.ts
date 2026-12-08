/**
 * The skin: one structured grid cast from the head field (sdf.ts), cut open along the lips, with the inner lips, a
 * forward relief for the lips / philtrum / chin, vertex colours (tone, warmth, occlusion) and one morph target per
 * articulatory channel.
 *
 * Grid: columns are directions around the vertical axis (φ, 0 = straight ahead), rows are elevations (λ). Each vertex
 * is the outermost hit of the ray from the origin along (φ, λ). Around the mouth the rows are placed per column so that
 * the upper vermilion border, the lip seam and the lower vermilion border are exact grid rows; the mouth corners are
 * exact columns. Between the corners the seam row is duplicated (the slit): the upper copy belongs to the upper lip, the
 * lower copy to the lower lip, so the lips can part. Each lip carries a short strip curling back into the mouth (the
 * inner lip) that is seen when they part.
 *
 * Morph targets are built at a reference engine value and driven with influence = value / ref (pose.ts). The jaw is a
 * rotation about the jaw pivot weighted per vertex. Channels that open the lips (lipPart, upperLip, roundOpen) are
 * driven × (1 − closure); jawSeal cancels the jaw's opening at the lips under closure, so a bilabial closure seals with
 * the jaw slightly open, which is what the engine asks for (CLOSURE.jawMax 0.2).
 */
import { EYE, JAW_PIVOT, MOUTH, castOut, clamp01, cone, earProxy, ell, headSdf, mix, sdfNormal, sdfOcclusion, smin, smoothstep } from './sdf';
import { lin, mixRgb, morphNormalDelta, vertexNormals, type MeshData } from './mesh';

const DEG = Math.PI / 180;

export const FACE_MORPHS = ['jaw', 'jawSeal', 'lipPart', 'upperLip', 'width', 'round', 'roundOpen', 'roundSeal', 'protrude', 'philtrum', 'press', 'smile'] as const;
export type FaceMorph = (typeof FACE_MORPHS)[number];

/** Engine value each target is built at: influence = engine value / REF (pose.ts). */
export const REF = { jaw: 0.6, lipPart: 0.4, upperLip: 0.35, width: 0.45, round: 0.9, protrude: 0.85, philtrum: 0.7, press: 0.8, smile: 1 } as const;
/** engine jaw 1.0 ≈ 22° of jaw rotation (avatar-motion table.ts) */
export const JAW_DEG = 22;
/** skin tones (sRGB) shared by the face, lids and ears so their seams do not show */
export const SKIN_HEX = { skin: 0xecc6ab, warm: 0xe5a690, neck: 0xdfb69c, lid: 0xe2b097, crease: 0xc98f7a, ear: 0xe4b49a } as const;
/** where the sealed seam meets under closure: share of the jaw's lip drop the upper lip follows */
const SEAL_SHARE = 0.3;
const ROUND_SEAL_SHARE = 0.35;
/** inner-lip strip: depth back into the mouth and curl (up for the upper lip, down for the lower), cm */
const LINING = [
  [0.18, 0.0],
  [0.38, 0.03],
  [0.56, 0.14],
  [0.68, 0.38],
  [0.74, 0.72],
] as const;

// ── lip outline (cm, front projection) ─────────────────────────────────────────────────────────────────────────────
const W = MOUTH.w;
const tOf = (x: number) => Math.abs(x) / W;
/** the lip seam (stomion line), corners a millimetre up */
export const seamY = (x: number) => {
  const t = Math.min(1, tOf(x));
  return MOUTH.y + 0.1 * t * t;
};
/** upper vermilion height above the seam: cupid's bow (two peaks, a dip on the philtrum), nothing at the corners */
export function upperH(x: number): number {
  const t = Math.min(1, tOf(x));
  const bow = 0.9 - 0.09 * Math.exp(-((x / 0.3) ** 2)) + 0.05 * Math.exp(-(((Math.abs(x) - 0.55) / 0.24) ** 2));
  return bow * Math.pow(Math.max(0, 1 - Math.pow(t, 2.3)), 0.6);
}
/** lower vermilion height below the seam: fuller, rounder */
export function lowerH(x: number): number {
  const t = Math.min(1, tOf(x));
  return 1.0 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.0)), 0.55);
}
const NOSE_BASE_Y = -3.75;
const CHIN_Y = -9.2;

/**
 * Forward relief added to the sampled skin (cm along +z, a function of the front-projected position): the lips, the
 * vermilion border ridge, the philtrum, the mentolabial sulcus and the mouth corners.
 */
export function relief(x: number, y: number): number {
  const ax = Math.abs(x);
  const t = ax / W;
  const V = y - seamY(x);
  const hu = upperH(x), hl = lowerH(x);
  // 1 across the vermilion's width, 0 from the corners outward
  const inLip = t < 1 ? Math.pow(1 - Math.pow(t, 2.6), 0.75) : 0;
  // the upper lip's skin bulges over the teeth; outside the mouth it fades into the cheek
  const latU = Math.exp(-((ax / 2.55) ** 4));
  const latL = Math.exp(-((ax / 2.4) ** 3));
  const M = 0.58 * latU;
  let r: number;
  if (V >= 0) {
    const decay = 1 - smoothstep(0, 1.75, V - hu);
    // vermilion: rolls out from the seam, fullest two thirds of the way up, meets the skin at the border
    let U: number;
    if (V <= hu && hu > 1e-3) {
      const s = V / hu;
      U = 0.16 + 0.6 * Math.pow(Math.sin(Math.min(1, s / 0.62) * Math.PI * 0.5), 0.8) - 0.18 * smoothstep(0.62, 1, s);
    } else U = 0.58 * decay;
    r = inLip * U + (1 - inLip) * M * (V <= hu ? 1 : decay);
    // border ridge (white roll)
    r += 0.05 * Math.exp(-(((V - hu) / 0.1) ** 2)) * inLip;
    // philtrum: two soft columns and the groove between them, from the bow peaks to the nose
    const ph = smoothstep(hu - 0.05, hu + 0.25, V) * (1 - smoothstep(hu + 0.9, hu + 1.65, V));
    r += ph * (0.07 * Math.exp(-(((ax - 0.46) / 0.17) ** 2)) - 0.045 * Math.exp(-((x / 0.24) ** 2)));
  } else {
    const D = -V;
    // below the lower border: the lip rolls under into the mentolabial sulcus, then the chin takes over
    const B = (b: number) => 0.5 * (1 - smoothstep(0, 0.75, b)) - 0.3 * Math.exp(-(((b - 0.85) / 0.4) ** 2));
    let L: number;
    if (D <= hl && hl > 1e-3) {
      const s = D / hl;
      L = 0.16 + 0.62 * Math.pow(Math.sin(Math.min(1, s / 0.42) * Math.PI * 0.5), 0.7) - (0.62 + 0.16 - B(0)) * smoothstep(0.42, 1, s);
    } else L = B(D - hl);
    const skin = mix(M, B(Math.max(0, D - hl)) * latL, smoothstep(0, Math.max(hl, 0.6), D));
    r = inLip * L + (1 - inLip) * skin;
    r += 0.035 * Math.exp(-(((D - hl) / 0.1) ** 2)) * inLip;
  }
  // the mouth corners sit in a small hollow (modiolus)
  r -= 0.2 * Math.exp(-(((ax - W - 0.05) / 0.42) ** 2) - (((y - seamY(W)) / 0.5) ** 2));
  return r;
}

// ── jaw weights ───────────────────────────────────────────────────────────────────────────────────────────────────
/** distance to the mandible (body, rami, chin): skin far from it does not ride the jaw */
function mandibleSdf(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  let d = ell(x, y + 5.6, z - 4.6, 4.75, 3.8, 4.7);
  d = smin(d, cone(ax, y, z, 4.2, -6.9, 0.9, 1.75, -9.35, 6.35, 0.9, 1.0), 1.2);
  d = smin(d, cone(ax, y, z, 4.55, -1.5, 0.2, 4.05, -6.6, 0.5, 0.95, 0.8), 1.2);
  d = smin(d, ell(x, y + 8.75, z - 7.1, 2.3, 1.75, 2.35), 1.0);
  // the alveolar bone under the lower incisors, which carries the lower lip
  return smin(d, ell(x, y + 7.1, z - 8.4, 2.7, 1.5, 2.0), 0.8);
}
/** the hinge line: the mouth seam, continued from each corner back toward the jaw joint */
const hingeY = (x: number) => (tOf(x) <= 1 ? seamY(x) : seamY(W) + (Math.abs(x) - W) * 2.1);

/** How much of the jaw's rotation a skin point follows. `side`: +1 upper lip, −1 lower lip (the slit), 0 elsewhere. */
export function jawWeight(x: number, y: number, z: number, side: number): number {
  const t = tOf(x);
  const V = y - hingeY(x);
  const k = smoothstep(0.45, 1, Math.min(t, 1));
  const wu = t <= 1 ? 0.03 + 0.42 * k : 0.45;
  const wl = t <= 1 ? 0.92 - 0.47 * k : 0.45;
  const du = 0.55 + 1.7 * smoothstep(1, 2.2, t);
  const dl = 1.5 + 1.0 * smoothstep(1, 2.2, t);
  const upper = side > 0 || (side === 0 && V >= 0);
  const w = upper ? wu * (1 - smoothstep(0, du, Math.max(0, V))) : mix(wl, 1, smoothstep(0, dl, Math.max(0, -V)));
  return w * (1 - smoothstep(0.2, 2.1, mandibleSdf(x, y, z)));
}

const JAW_RAD = REF.jaw * JAW_DEG * DEG;
const COS = Math.cos(JAW_RAD), SIN = Math.sin(JAW_RAD);
/** displacement of a point carried rigidly by the jaw at the reference opening */
function jawShift(y: number, z: number, out: number[]) {
  const dy = y - JAW_PIVOT.y, dz = z - JAW_PIVOT.z;
  out[0] = 0;
  out[1] = JAW_PIVOT.y + dy * COS - dz * SIN - y;
  out[2] = JAW_PIVOT.z + dy * SIN + dz * COS - z;
}

// ── shape fields (lips and the skin around them) ──────────────────────────────────────────────────────────────────
type Field = (x: number, y: number, z: number, out: number[]) => void;
const vfall = (V: number, s: number) => Math.exp(-((V / s) ** 2));
const front = (z: number) => smoothstep(1.5, 5, z);
const lat = (t: number, k: number) => (t <= 1 ? 1 : Math.exp(-(t - 1) * k));

const FIELDS: Partial<Record<FaceMorph, Field>> = {
  width(x, y, z, o) {
    const t = tOf(x), V = y - seamY(x), s = Math.sign(x), f = front(z);
    const h = t <= 1 ? t : Math.exp(-(t - 1) * 1.3);
    const v = vfall(V, 1.5);
    o[0] = 0.72 * s * h * v * f;
    o[1] = (0.07 * h * v - 0.12 * Math.tanh(V / 0.55) * vfall(V, 1.5) * Math.max(0, 1 - t * t)) * f;
    o[2] = -0.34 * h * h * v * f;
  },
  round(x, y, z, o) {
    const t = tOf(x), V = y - seamY(x), s = Math.sign(x), f = front(z);
    const h = t <= 1 ? Math.pow(t, 1.1) : Math.exp(-(t - 1) * 1.1);
    const v = vfall(V, 1.7);
    o[0] = -0.95 * s * h * v * f;
    o[1] = 0.1 * Math.tanh(V / 0.55) * vfall(V, 1.5) * Math.max(0, 1 - t * t) * f;
    o[2] = (0.26 + 0.5 * Math.min(1, t) ** 2) * v * lat(t, 1.6) * f;
  },
  protrude(x, y, z, o) {
    const t = tOf(x), V = y - seamY(x), s = Math.sign(x), f = front(z);
    const l = t <= 1 ? 1 - 0.3 * t * t : 0.7 * Math.exp(-(t - 1) * 1.8);
    const p = Math.exp(-((Math.max(0, Math.abs(V) - 0.6) / 1.05) ** 2));
    o[0] = -0.22 * s * Math.min(1, t) * vfall(V, 1.4) * f;
    o[1] = 0.17 * Math.tanh(V / 0.45) * vfall(V, 1.3) * l * f;
    o[2] = 0.98 * p * l * f;
  },
  philtrum(x, y, z, o) {
    const t = tOf(x), V = y - seamY(x), f = front(z);
    const hu = upperH(Math.min(Math.abs(x), W * 0.98)), hl = lowerH(Math.min(Math.abs(x), W * 0.98));
    const l = t <= 1 ? 1 - 0.6 * t * t : 0.4 * Math.exp(-(t - 1) * 2);
    let ph: number;
    if (V >= hu) ph = 1 - smoothstep(hu, hu + 1.7, V);
    else if (V >= 0) ph = mix(0.4, 1, V / Math.max(hu, 0.05));
    else ph = 0.4 * (1 - smoothstep(0, hl + 0.2, -V));
    o[0] = 0;
    o[1] = -0.3 * ph * l * f;
    o[2] = -0.05 * smoothstep(hu, hu + 0.3, V) * (1 - smoothstep(hu + 0.9, hu + 1.6, V)) * l * f;
  },
  press(x, y, z, o) {
    const t = tOf(x), V = y - seamY(x), f = front(z);
    const l = t <= 1 ? 1 - 0.4 * t * t : 0.6 * Math.exp(-(t - 1) * 2);
    o[0] = 0;
    o[1] = -0.15 * Math.tanh(V / 0.4) * vfall(V, 1.2) * l * f;
    o[2] = (-0.13 * vfall(V, 1.0) + 0.05 * Math.exp(-(((Math.abs(V) - 1.55) / 0.4) ** 2))) * l * f;
  },
  smile(x, y, z, o) {
    const t = tOf(x), V = y - seamY(x), s = Math.sign(x), f = front(z);
    const h = t <= 1 ? t * t : Math.exp(-(t - 1) * 0.9);
    const v = vfall(V, 1.6);
    const cheek = Math.exp(-(((Math.abs(x) - 3.3) / 1.3) ** 2) - (((y + 3.3) / 1.3) ** 2));
    o[0] = 0.2 * s * h * v * f;
    o[1] = (0.26 * h * v + 0.12 * cheek) * f;
    o[2] = (-0.12 * h * v + 0.05 * cheek) * f;
  },
};

// ── the grid ──────────────────────────────────────────────────────────────────────────────────────────────────────
const dir = (phi: number, lam: number, o: number[]) => {
  o[0] = Math.cos(lam) * Math.sin(phi);
  o[1] = Math.sin(lam);
  o[2] = Math.cos(lam) * Math.cos(phi);
  return o;
};
const tmp = [0, 0, 0];
function hit(phi: number, lam: number, o: number[]): number[] {
  dir(phi, lam, o);
  const r = castOut(headSdf, o[0]!, o[1]!, o[2]!);
  o[0] *= r;
  o[1] *= r;
  o[2] *= r;
  return o;
}
/** elevation on column φ where the face reaches height y (front of the face, below the nose) */
function lamAtY(phi: number, y: number): number {
  let lo = -72 * DEG, hi = -14 * DEG;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    if (hit(phi, m, tmp)[1] > y) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}
/** elevation of a lip key row on column φ: the row's own height depends on where along the lip it lands */
function keyLam(phi: number, yOf: (x: number) => number): number {
  let lam = lamAtY(phi, yOf(9 * Math.sin(phi)));
  for (let k = 0; k < 3; k++) lam = lamAtY(phi, yOf(hit(phi, lam, tmp)[0]!));
  return lam;
}

export type SkinInfo = {
  /** upper / lower copies of the seam vertex for each slit column, left to right (x rising) */
  seamUpper: Uint32Array;
  seamLower: Uint32Array;
  /** the two corner vertices (x < 0, x > 0) */
  corners: [number, number];
  /** vermilion vertices (outer lip surface, both lips) */
  lips: Uint32Array;
  /** jaw weight per vertex (for tests and the debug view) */
  jawWeight: Float32Array;
};

export function buildSkin(): { mesh: MeshData; info: SkinInfo } {
  // corner column: where the seam reaches x = ±W
  let lo = 8 * DEG, hi = 28 * DEG;
  for (let i = 0; i < 22; i++) {
    const m = (lo + hi) / 2;
    if (hit(m, lamAtY(m, seamY(W)), tmp)[0]! < W) lo = m;
    else hi = m;
  }
  const phiC = (lo + hi) / 2;

  // columns: dense across the mouth, then widening toward the back
  const NM = 14, NF = 30, NB = 25;
  const half: number[] = [0];
  for (let k = 1; k <= NM; k++) half.push((phiC * k) / NM);
  for (let k = 1; k <= NF; k++) half.push(phiC + (58 * DEG - phiC) * Math.pow(k / NF, 1.3));
  for (let k = 1; k <= NB; k++) half.push(58 * DEG + (122 * DEG * k) / NB);
  const K = half.length - 1;
  const cols = [...half.slice(1, K).reverse().map((a) => -a), ...half];
  const NC = cols.length;
  const c0 = K - 1;
  const cL = c0 - NM, cR = c0 + NM;
  const isSlit = (i: number) => i > cL && i < cR;

  // row keys per column (radians)
  const lamC = lamAtY(phiC, seamY(W));
  const keyMouth = cols.map((phi, i) => {
    if (i < cL || i > cR) return null;
    if (i === cL || i === cR) {
      const nb = keyLam(phi, () => NOSE_BASE_Y), ch = keyLam(phi, () => CHIN_Y);
      return [nb, lamC, lamC, lamC, ch];
    }
    return [
      keyLam(phi, () => NOSE_BASE_Y),
      keyLam(phi, (x) => seamY(x) + upperH(x)),
      keyLam(phi, seamY),
      keyLam(phi, (x) => seamY(x) - lowerH(x)),
      keyLam(phi, () => CHIN_Y),
    ];
  });
  const cornerKeys = keyMouth[cR]!;
  const DEF = [-18 * DEG, -24 * DEG, -30 * DEG, -36.5 * DEG, -43.5 * DEG];
  const keys = cols.map((phi, i) => {
    const m = keyMouth[i];
    if (m) return m;
    const d = Math.abs(Math.abs(phi) - phiC);
    const b = smoothstep(0, 32 * DEG, d);
    const fan = [cornerKeys[0]!, lamC + 0.85 * d, lamC, lamC - 0.85 * d, cornerKeys[4]!];
    const k = fan.map((v, j) => mix(v, DEF[j]!, b));
    // keep the rows ordered
    k[1] = Math.min(k[1]!, k[0]! - 1.2 * DEG);
    k[3] = Math.max(k[3]!, k[4]! + 1.2 * DEG);
    return k;
  });

  // bands: [from, to, rows, clustering]
  const bands = (k: number[]): [number, number, number, number][] => [
    [89.4 * DEG, 34 * DEG, 22, 1],
    [34 * DEG, 0, 40, 1],
    [0, k[0]!, 16, 1],
    [k[0]!, k[1]!, 10, 1.55],
    [k[1]!, k[2]!, 9, 1],
    [k[2]!, k[3]!, 9, 1],
    [k[3]!, k[4]!, 10, 0.62],
    [k[4]!, -77 * DEG, 20, 1],
  ];
  const NR = bands(DEF).reduce((a, b) => a + b[2], 0) + 1;
  const J_UB = 22 + 40 + 16 + 10, J_M = J_UB + 9;

  const P: number[] = [];
  const side: number[] = [];
  const colOf: number[] = [];
  const lineK: number[] = [];
  const v3 = [0, 0, 0];
  const nrm = [0, 0, 0];
  const base: number[] = []; // base (pre-relief) points and their field normals, for occlusion
  for (let i = 0; i < NC; i++) {
    const phi = cols[i]!;
    const lams: number[] = [];
    for (const [a, b, n, c] of bands(keys[i]!)) for (let r = 0; r < n; r++) lams.push(a + (b - a) * Math.pow(r / n, c));
    lams.push(-77 * DEG);
    for (let j = 0; j < NR; j++) {
      hit(phi, lams[j]!, v3);
      sdfNormal(headSdf, v3[0]!, v3[1]!, v3[2]!, nrm);
      base.push(v3[0]!, v3[1]!, v3[2]!, nrm[0]!, nrm[1]!, nrm[2]!);
      const rel = relief(v3[0]!, v3[1]!) * smoothstep(0.25, 0.65, nrm[2]!);
      P.push(v3[0]!, v3[1]!, v3[2]! + rel);
      side.push(isSlit(i) ? (j <= J_M ? 1 : -1) : 0);
      colOf.push(i);
      lineK.push(0);
    }
  }
  const g = (i: number, j: number) => ((i + NC) % NC) * NR + j;
  // round the eyes the field has creases (socket, lid dome, inner corner), and the alar grooves on the sides of the nose,
  // that a ray grid samples as small steps: a few rounds of Taubin smoothing (λ|μ, no shrinking) there remove them
  {
    const near = new Float32Array(NC * NR);
    for (let v = 0; v < NC * NR; v++) {
      const dx = Math.abs(P[v * 3]!) - EYE.x, dy = P[v * 3 + 1]! - EYE.y;
      const eye = 1 - smoothstep(1.9, 2.7, Math.hypot(Math.min(dx * 0.85, dx * 0.6), dy));
      const ax = Math.abs(P[v * 3]!), ny = P[v * 3 + 1]!;
      const noseSide = smoothstep(0.35, 0.8, ax) * (1 - smoothstep(1.9, 2.6, ax)) * smoothstep(-3.6, -3.0, ny) * (1 - smoothstep(1.2, 2.2, ny));
      near[v] = P[v * 3 + 2]! > 4 ? Math.max(eye, 0.8 * noseSide) : 0;
    }
    const next = Float64Array.from(P.slice(0, NC * NR * 3));
    for (let it = 0; it < 20; it++) {
      const k = it % 2 === 0 ? 0.5 : -0.53;
      for (let i = 0; i < NC; i++) {
        for (let j = 1; j < NR - 1; j++) {
          const v = g(i, j);
          if (!near[v]) continue;
          const a = g(i - 1, j), b = g(i + 1, j), c = g(i, j - 1), e = g(i, j + 1);
          for (let q = 0; q < 3; q++) {
            const avg = (P[a * 3 + q]! + P[b * 3 + q]! + P[c * 3 + q]! + P[e * 3 + q]!) / 4;
            next[v * 3 + q] = P[v * 3 + q]! + k * near[v]! * (avg - P[v * 3 + q]!);
          }
        }
      }
      for (let q = 0; q < NC * NR * 3; q++) P[q] = next[q]!;
    }
  }
  // top pole
  const pole = P.length / 3;
  {
    const r = castOut(headSdf, 0, 1, 0);
    P.push(0, r, 0);
    base.push(0, r, 0, 0, 1, 0);
    side.push(0), colOf.push(c0), lineK.push(0);
  }
  // slit: lower copies of the seam vertices
  const dup = new Map<number, number>();
  for (let i = cL + 1; i < cR; i++) {
    const s = g(i, J_M);
    dup.set(i, P.length / 3);
    P.push(P[s * 3]!, P[s * 3 + 1]!, P[s * 3 + 2]!);
    base.push(...base.slice(s * 6, s * 6 + 6));
    side.push(-1), colOf.push(i), lineK.push(0);
  }
  const seamOf = (i: number, sd: number) => (sd < 0 && dup.has(i) ? dup.get(i)! : g(i, J_M));
  // inner lips: strips from the seam back into the mouth
  const lining = { up: new Map<number, number>(), lo: new Map<number, number>() };
  for (const sd of [1, -1]) {
    for (let i = cL; i <= cR; i++) {
      const s = seamOf(i, sd);
      const sx = P[s * 3]!, sy = P[s * 3 + 1]!, sz = P[s * 3 + 2]!;
      const phi = cols[i]!;
      const ix = -Math.sin(phi), iz = -Math.cos(phi);
      const q = i === cL || i === cR ? 0 : Math.pow(Math.max(0, 1 - Math.pow(tOf(sx), 3)), 0.5);
      (sd > 0 ? lining.up : lining.lo).set(i, P.length / 3);
      LINING.forEach(([depth, lift], k) => {
        P.push(sx + ix * depth * q, sy + sd * lift * q, sz + iz * depth * q);
        base.push(...base.slice(s * 6, s * 6 + 6));
        side.push(sd), colOf.push(i), lineK.push(k + 1);
      });
    }
  }
  const N = P.length / 3;

  // triangles
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
  for (let i = 0; i < NC; i++) {
    const i1 = (i + 1) % NC;
    for (let j = 0; j < NR - 1; j++) {
      const top = (c: number) => (j === J_M ? seamOf(c, -1) : g(c, j));
      quad(top(i), g(i, j + 1), g(i1, j + 1), top(i1));
    }
    idx.push(pole, g(i, 0), g(i1, 0));
  }
  for (let i = cL; i < cR; i++) {
    const u = (c: number, k: number) => (k === 0 ? seamOf(c, 1) : lining.up.get(c)! + k - 1);
    const l = (c: number, k: number) => (k === 0 ? seamOf(c, -1) : lining.lo.get(c)! + k - 1);
    for (let k = 0; k < LINING.length; k++) {
      quad(u(i, k), u(i, k + 1), u(i + 1, k + 1), u(i + 1, k));
      quad(l(i, k), l(i + 1, k), l(i + 1, k + 1), l(i, k + 1));
    }
  }
  const position = new Float32Array(P);
  const index = new Uint32Array(idx);
  const normal = vertexNormals(position, index);

  // ── morph targets ──
  const wj = new Float32Array(N);
  for (let v = 0; v < N; v++) {
    const seam = lineK[v]! > 0 ? seamOf(colOf[v]!, side[v]!) : v;
    wj[v] = jawWeight(P[seam * 3]!, P[seam * 3 + 1]!, P[seam * 3 + 2]!, side[v]!);
  }
  const targets: Record<FaceMorph, Float32Array> = Object.fromEntries(FACE_MORPHS.map((n) => [n, new Float32Array(N * 3)])) as Record<FaceMorph, Float32Array>;
  const o = [0, 0, 0];
  for (let v = 0; v < N; v++) {
    jawShift(P[v * 3 + 1]!, P[v * 3 + 2]!, o);
    targets.jaw.set([0, o[1]! * wj[v]!, o[2]! * wj[v]!], v * 3);
  }
  // shape fields: evaluated at the vertex (inner lips: at their seam vertex, fading with depth)
  for (const name of Object.keys(FIELDS) as FaceMorph[]) {
    const f = FIELDS[name]!;
    const out = targets[name];
    for (let v = 0; v < N; v++) {
      const k = lineK[v]!;
      const s = k > 0 ? seamOf(colOf[v]!, side[v]!) : v;
      f(P[s * 3]!, P[s * 3 + 1]!, P[s * 3 + 2]!, o);
      const fade = k > 2 ? 1 - 0.15 * (k - 2) : 1;
      out[v * 3] = o[0]! * fade;
      out[v * 3 + 1] = o[1]! * fade;
      out[v * 3 + 2] = o[2]! * fade;
    }
  }
  // opening channels and seals: only the slit columns, per side
  const fU = (V: number, hu: number, wide: number) => 1 - smoothstep(0, hu + wide, Math.max(0, V));
  const fL = (V: number, hl: number, wide: number) => 1 - smoothstep(0, hl + wide, Math.max(0, -V));
  for (let v = 0; v < N; v++) {
    const i = colOf[v]!, sd = side[v]!;
    if (!sd || !isSlit(i)) continue;
    const k = lineK[v]!;
    const s = k > 0 ? seamOf(i, sd) : v;
    const x = P[s * 3]!, y = P[s * 3 + 1]!;
    const V = k > 0 ? 0 : y - seamY(x);
    const t = Math.min(1, tOf(x));
    const hu = upperH(x), hl = lowerH(x);
    const f1 = sd > 0 ? fU(V, hu, 0.35) : fL(V, hl, 0.45);
    const f2 = sd > 0 ? fU(V, hu, 0.9) : fL(V, hl, 1.1);
    // the jaw's opening at this column's seam
    const su = seamOf(i, 1), sl = seamOf(i, -1);
    const d = [0, 1, 2].map((a) => targets.jaw[sl * 3 + a]! - targets.jaw[su * 3 + a]!);
    const put = (name: FaceMorph, dx: number, dy: number, dz: number) => {
      targets[name][v * 3] = dx;
      targets[name][v * 3 + 1] = dy;
      targets[name][v * 3 + 2] = dz;
    };
    const share = sd > 0 ? SEAL_SHARE : SEAL_SHARE - 1;
    put('jawSeal', d[0]! * share * f1, d[1]! * share * f1, d[2]! * share * f1);
    const rm = smoothstep(0.3, 0.72, t);
    const rshare = sd > 0 ? ROUND_SEAL_SHARE : ROUND_SEAL_SHARE - 1;
    put('roundSeal', d[0]! * rshare * rm * f1, d[1]! * rshare * rm * f1, d[2]! * rshare * rm * f1);
    const gp = Math.pow(Math.max(0, 1 - t * t), 0.7);
    put('lipPart', 0, (sd > 0 ? 0.34 : -0.44) * gp * f2, (sd > 0 ? 0.05 : 0.03) * gp * f2);
    const c = Math.sqrt(Math.max(0, 1 - (x / (0.52 * W)) ** 2));
    put('roundOpen', 0, (sd > 0 ? 0.17 : -0.21) * c * f1, 0.03 * c * f1);
    if (sd > 0) {
      const a = V <= hu ? 1 : 1 - smoothstep(hu, hu + 1.3, V);
      const gu = Math.pow(Math.max(0, 1 - t * t), 0.5);
      put('upperLip', 0, 0.3 * a * gu, 0.08 * a * gu);
    }
  }
  const morphPos = FACE_MORPHS.map((n) => targets[n]);
  // normals: corrective targets are measured on top of the pose they correct
  const at = (n: FaceMorph) => targets[n];
  const parent: Partial<Record<FaceMorph, FaceMorph[]>> = { jawSeal: ['jaw'], roundSeal: ['jaw', 'round', 'roundOpen'] };
  const morphNrm = FACE_MORPHS.map((n) => {
    const par = parent[n];
    if (!par) return morphNormalDelta(position, index, normal, [at(n)], [1]);
    const withP = morphNormalDelta(position, index, normal, [...par.map(at), at(n)], [...par.map(() => 1), 1]);
    const onlyP = morphNormalDelta(position, index, normal, par.map(at), par.map(() => 1));
    for (let k = 0; k < withP.length; k++) withP[k] -= onlyP[k]!;
    return withP;
  });

  // ── colour ──
  const SKIN = lin(SKIN_HEX.skin);
  const WARM = lin(SKIN_HEX.warm);
  const NECK = lin(SKIN_HEX.neck);
  const LIP_U = lin(0xb35a58);
  const LIP_L = lin(0xc0645f);
  const WET = lin(0x9e4446);
  const INNER = lin(0x4c1719);
  const DEEP = lin(0x260a0c);
  const color = new Float32Array(N * 3);
  const lip = new Float32Array(N);
  const lipList: number[] = [];
  for (let v = 0; v < N; v++) {
    const x = P[v * 3]!, y = P[v * 3 + 1]!, z = P[v * 3 + 2]!;
    let c: number[] = SKIN;
    // warmth: cheeks, nose tip, chin, a little on the lids; the neck a touch cooler and darker
    const ax = Math.abs(x);
    const cheek = Math.exp(-(((ax - 3.5) / 1.6) ** 2) - (((y + 2.1) / 1.5) ** 2));
    const nose = Math.exp(-((x / 0.9) ** 2) - (((y + 1.85) / 0.9) ** 2)) * smoothstep(10, 11.3, z);
    const chin = Math.exp(-((x / 1.6) ** 2) - (((y + 9.2) / 1.1) ** 2)) * smoothstep(7, 9, z);
    const lid = Math.exp(-(((ax - EYE.x) / 1.5) ** 2) - (((y - EYE.y - 0.6) / 0.8) ** 2));
    c = mixRgb(c, WARM, Math.min(0.62, 0.48 * cheek + 0.32 * nose + 0.22 * chin + 0.25 * lid));
    c = mixRgb(c, NECK, smoothstep(-10.8, -14.3, y) * (1 - smoothstep(5, 8, z)) + smoothstep(-8.3, -13.3, y) * smoothstep(1, -3, z) * 0.6);
    // lips: vermilion by the outline (the rows sit on its borders), the inner lip by depth
    const k = lineK[v]!;
    let m = 0;
    if (k > 0) {
      m = 1;
      c = k <= 1 ? (side[v]! > 0 ? LIP_U : LIP_L) : k === 2 ? WET : k === 3 ? INNER : DEEP;
    } else {
      const t = tOf(x), V = y - seamY(x);
      if (t < 1 && z > 7) {
        const inside = V >= 0 ? smoothstep(upperH(x) + 0.04, upperH(x) - 0.02, V) : smoothstep(lowerH(x) + 0.04, lowerH(x) - 0.02, -V);
        m = inside * (1 - smoothstep(0.93, 1, t));
        if (m > 0) {
          lipList.push(v);
          // the vermilion darkens toward the seam, where it turns in
          const edge = Math.exp(-((V / 0.16) ** 2));
          const L = mixRgb(V >= 0 ? LIP_U : LIP_L, WET, 0.35 * edge);
          c = mixRgb(c, L, m);
        }
      }
    }
    lip[v] = m;
    // occlusion from the field (with the ears), softened on the lips (the relief is not in the field)
    const b = v * 6;
    const ao = Math.min(
      sdfOcclusion(headSdf, base[b]!, base[b + 1]!, base[b + 2]!, base[b + 3]!, base[b + 4]!, base[b + 5]!),
      sdfOcclusion((a, bb, cc) => earProxy(a, bb, cc), base[b]!, base[b + 1]!, base[b + 2]!, base[b + 3]!, base[b + 4]!, base[b + 5]!) * 0.5 + 0.5,
    );
    // relief creases the field cannot see: the mouth corners and the sulcus
    const corner = Math.exp(-(((Math.abs(x) - W) / 0.35) ** 2) - (((y - seamY(W)) / 0.3) ** 2));
    const sulcus = Math.exp(-((x / 1.6) ** 2) - (((y - MOUTH.y + 2.55) / 0.3) ** 2)) * 0.35;
    const eyeArea = 1 - smoothstep(1.6, 2.8, Math.hypot(ax - EYE.x, (y - EYE.y) * 1.2));
    const occ = k > 0 ? 1 : clamp01(mix(1, ao, 0.85 * (1 - 0.65 * eyeArea)) - 0.38 * corner - 0.12 * sulcus);
    // nostrils: dark on the underside of the nose
    const nostril = Math.exp(-(((ax - 0.47) / 0.24) ** 2) - (((y + 3.18) / 0.2) ** 2) - (((z - 10.05) / 0.45) ** 2)) * smoothstep(-0.1, -0.6, base[b + 4]!);
    const shade = mix(0.5, 1, occ) * (1 - 0.72 * nostril);
    color[v * 3] = c[0]! * shade;
    color[v * 3 + 1] = c[1]! * shade;
    color[v * 3 + 2] = c[2]! * shade;
  }

  const seamUpper = new Uint32Array(cR - cL - 1);
  const seamLower = new Uint32Array(cR - cL - 1);
  for (let i = cL + 1; i < cR; i++) {
    seamUpper[i - cL - 1] = seamOf(i, 1);
    seamLower[i - cL - 1] = seamOf(i, -1);
  }
  return {
    mesh: { position, normal, color, index, lip, morphs: { names: FACE_MORPHS, position: morphPos, normal: morphNrm } },
    info: { seamUpper, seamLower, corners: [g(cL, J_M), g(cR, J_M)], lips: new Uint32Array(lipList), jawWeight: wj },
  };
}
