/**
 * Params → 2D mouth drawing (front and side). Pure: numbers in, numbers and SVG path strings out, no DOM.
 *
 * The engine (@liplab/avatar-motion) gives normalised articulatory parameters every frame; this file turns them into a
 * lower-face drawing in one fixed coordinate space shared by both views (front 240 wide, side 150 wide, the lip line at
 * y = CY in both, so the two views line up). Every derived length is a plain linear blend of the parameters, so the
 * invariants the tests check (sealed lips during bilabial closure, an open mouth on ㅏ, ㅗ forward of ㅜ in profile,
 * a visible tongue tip on ㄷ/ㄴ/ㄹ) follow directly from the engine's guarantees.
 *
 * The drawing is a teaching illustration, not a measurement: proportions follow the engine's preview targets, which
 * are pending speech-language pathologist review.
 */
import type { Params } from '@liplab/avatar-motion';

export type MouthParams = Pick<
  Params,
  'jaw' | 'lipPart' | 'width' | 'round' | 'protrude' | 'philtrum' | 'upperLip' | 'closure' | 'press' | 'tongueTip' | 'tongueBody' | 'smile' | 'headPitch' | 'headYaw' | 'headRoll'
>;

/** Shared frame: lip line height, front centre, nose base. */
export const CY = 118;
export const CX = 120;
export const NOSE = CY - 48;
/** viewBoxes (x y w h). Both start at the same y so front and side align when drawn at the same height. */
export const FRONT_VIEW = { x: 10, y: 52, w: 220, h: 164 } as const;
export const SIDE_VIEW = { x: 30, y: 52, w: 108, h: 164 } as const;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (e0: number, e1: number, v: number) => {
  const t = clamp01((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
/** one decimal is plenty at any size we draw (the viewBox is ~240 units across) */
const f = (v: number) => (Math.round(v * 10) / 10).toString();

export type Front = {
  /** corner half-width */
  W: number;
  /** inner edges of the upper and lower lip at the centre line */
  yU: number;
  yL: number;
  /** visible vertical opening between the lips (0 when sealed) */
  gap: number;
  /** half-width of the opening */
  iw: number;
  /** outer edges of the lips at the centre line */
  top: number;
  bottom: number;
  cornerY: number;
  /** 0 = lips apart, 1 = sealed seam drawn */
  seal: number;
  /** upper incisal edge (fixed to the skull) and lower incisal edge (rides the jaw) */
  upperTeeth: number;
  lowerTeeth: number;
  /** highest point of the tongue at the centre */
  tipY: number;
  /** the tongue tip shows between the lips, up against the upper teeth (ㄷ ㄴ ㅌ ㄹ) */
  tipShows: boolean;
  chinY: number;
  /** jaw drop in units (chin and lower teeth translate by this) */
  jawDrop: number;
  paths: {
    face: string;
    lips: string;
    upperLip: string;
    cavity: string;
    seam: string;
    tongue: string;
    philtrum: string;
    folds: string;
    sulcus: string;
    chin: string;
  };
  /** transform for the whole face group: the head layer (≤1° in lipreading mode) */
  head: string;
  /** lower teeth group transform (they ride the jaw) */
  lowerTeethShift: string;
};

/** Front view. Units: FRONT_VIEW space. */
export function front(p: MouthParams): Front {
  const c = clamp01(p.closure);
  const open = 1 - c;
  const jawDrop = Math.max(0, p.jaw) * 64;
  const r = clamp01(p.round / 0.72);
  const pr = clamp01(p.protrude);
  const wid = Math.max(0, p.width);
  const smile = Math.max(0, p.smile);

  // where the lips would be if nothing held them together …
  const up1 = (0.3 * p.upperLip + 0.5 * p.lipPart) * 72 + p.round * 3;
  const down1 = (0.8 * p.jaw + 0.5 * p.lipPart) * 72 + wid * 5 + p.round * 4;
  // … and the seam they meet on when they are sealed over a slightly open jaw (closure windows cap the jaw at 0.2)
  const seamY = CY + jawDrop * 0.3 + 0.5;
  const yU = lerp(seamY, CY - up1, open);
  const yL = lerp(seamY, CY + down1, open);
  const gap = Math.max(0, yL - yU);

  const W = 46 * (1 + 0.62 * wid - 0.42 * p.round - 0.14 * pr - 0.04 * p.press) - p.jaw * 6 + smile * 4;
  const lens = W * 0.9;
  const ring = Math.max(5.5, gap * 0.55 + 3.5);
  const iw = lerp(lens, Math.min(lens, ring), r);
  const cornerY = lerp(seamY, yU + gap * 0.4, open) - wid * 3 - smile * 7 + p.round;

  // red of the lips: fuller when pushed forward and rounded, thinner when spread or pressed (pressing rolls them in)
  const tU = Math.max(3.5, 10 + pr * 6 + p.round * 3 - wid * 9 - p.press * 6 - p.philtrum * 2.5);
  const tL = Math.max(4.5, 12.5 + pr * 7 + p.round * 3 - wid * 9 - p.press * 7 - c * p.jaw * 10);
  const top = yU - tU;
  const bottom = yL + tL;

  // outer contour: cupid's bow on top (flatter when rounded or the philtrum stretches), full curve below
  const bowX = 9.5 - r * 3.5;
  const dip = Math.max(0.6, 3.4 - r * 1.6 - p.philtrum * 1.4);
  const shU = (cornerY - top) * (0.55 + 0.2 * r);
  const shL = (bottom - cornerY) * (0.62 + 0.12 * r);
  const upperOuter =
    `M${f(CX - W)} ${f(cornerY)}` +
    `C${f(CX - W + 7 * (1 - r))} ${f(cornerY - shU)} ${f(CX - bowX - 10 + r * 3)} ${f(top)} ${f(CX - bowX)} ${f(top)}` +
    `Q${f(CX - 3)} ${f(top + 0.4)} ${f(CX)} ${f(top + dip)}` +
    `Q${f(CX + 3)} ${f(top + 0.4)} ${f(CX + bowX)} ${f(top)}` +
    `C${f(CX + bowX + 10 - r * 3)} ${f(top)} ${f(CX + W - 7 * (1 - r))} ${f(cornerY - shU)} ${f(CX + W)} ${f(cornerY)}`;
  const lowerOuter =
    `C${f(CX + W - 3 * (1 - r))} ${f(cornerY + shL)} ${f(CX + W * (0.56 - 0.02 * r))} ${f(bottom)} ${f(CX)} ${f(bottom)}` +
    `C${f(CX - W * (0.56 - 0.02 * r))} ${f(bottom)} ${f(CX - W + 3 * (1 - r))} ${f(cornerY + shL)} ${f(CX - W)} ${f(cornerY)}Z`;
  const lips = upperOuter + lowerOuter;

  // the opening: a lens with pointed corners when spread, a ring when rounded
  const my = Math.min(yL - 0.3, Math.max(yU + 0.3, cornerY + gap * 0.06));
  const hvU = (my - yU) * (0.08 + 0.5 * r);
  const hvL = (yL - my) * (0.08 + 0.5 * r);
  const hh = iw * (0.62 - 0.07 * r);
  const cavity =
    `M${f(CX - iw)} ${f(my)}` +
    `C${f(CX - iw)} ${f(my - hvU)} ${f(CX - hh)} ${f(yU)} ${f(CX)} ${f(yU)}` +
    `C${f(CX + hh)} ${f(yU)} ${f(CX + iw)} ${f(my - hvU)} ${f(CX + iw)} ${f(my)}` +
    `C${f(CX + iw)} ${f(my + hvL)} ${f(CX + hh)} ${f(yL)} ${f(CX)} ${f(yL)}` +
    `C${f(CX - hh)} ${f(yL)} ${f(CX - iw)} ${f(my + hvL)} ${f(CX - iw)} ${f(my)}Z`;

  // the upper lip on its own (a shade darker than the lower: it faces down, away from the light)
  const upperLip =
    upperOuter +
    `L${f(CX + iw)} ${f(my)}C${f(CX + iw)} ${f(my - hvU)} ${f(CX + hh)} ${f(yU)} ${f(CX)} ${f(yU)}` +
    `C${f(CX - hh)} ${f(yU)} ${f(CX - iw)} ${f(my - hvU)} ${f(CX - iw)} ${f(my)}Z`;

  // sealed: one seam from corner to corner, dipping a touch at the centre
  const seam =
    `M${f(CX - W * 0.94)} ${f(cornerY + 0.3)}` +
    `C${f(CX - W * 0.5)} ${f(seamY - 1.2)} ${f(CX - 7)} ${f(seamY + 0.7)} ${f(CX)} ${f(seamY + 0.5)}` +
    `C${f(CX + 7)} ${f(seamY + 0.7)} ${f(CX + W * 0.5)} ${f(seamY - 1.2)} ${f(CX + W * 0.94)} ${f(cornerY + 0.3)}`;
  const seal = smooth(0.55, 0.97, c);

  // teeth: upper fixed to the skull, lower on the jaw
  const upperTeeth = CY + 1.2;
  const lowerTeeth = CY + 2.4 + jawDrop * 0.86;

  // tongue: rests behind the lower teeth, body rises for ㄱ/high vowels, tip goes up to the ridge for ㄷ ㄴ ㅌ ㄹ
  // the tip reaches the ridge well before the channel peaks (contact is all-or-nothing to the eye)
  const tip = smooth(0.05, 0.8, p.tongueTip);
  const body = lowerTeeth - 0.5 - clamp01(p.tongueBody) * 8;
  const tipY = lerp(body - 3, upperTeeth + 1.2, tip);
  const tw = 15 - tip * 5;
  const rise = body - tipY;
  const tongue =
    `M${f(CX - 46)} ${f(lowerTeeth + 40)}L${f(CX - 46)} ${f(body + 4)}` +
    `C${f(CX - 34)} ${f(body)} ${f(CX - tw - 8)} ${f(body - rise * 0.2)} ${f(CX - tw)} ${f(tipY + rise * 0.35)}` +
    `C${f(CX - tw + 3)} ${f(tipY)} ${f(CX + tw - 3)} ${f(tipY)} ${f(CX + tw)} ${f(tipY + rise * 0.35)}` +
    `C${f(CX + tw + 8)} ${f(body - rise * 0.2)} ${f(CX + 34)} ${f(body)} ${f(CX + 46)} ${f(body + 4)}` +
    `L${f(CX + 46)} ${f(lowerTeeth + 40)}Z`;
  const tipShows = open > 0.6 && gap > 4 && p.tongueTip > 0.7 && tipY < yL - 2;

  // skin lines: philtrum ridges to the cupid's bow peaks, nasolabial folds around the corners, chin crease, chin
  const philtrum =
    `M${f(CX - 4.5)} ${f(NOSE + 7)}Q${f(CX - 6.5)} ${f((NOSE + top) / 2 + 3)} ${f(CX - bowX + 0.8)} ${f(top - 2)}` +
    `M${f(CX + 4.5)} ${f(NOSE + 7)}Q${f(CX + 6.5)} ${f((NOSE + top) / 2 + 3)} ${f(CX + bowX - 0.8)} ${f(top - 2)}`;
  // short folds from the nose wings toward (not around) the corners; they deepen with a spread or a smile
  const fy = cornerY - 4 + jawDrop * 0.2;
  const fx = Math.max(W + 6, 40) + smile * 3;
  const folds =
    `M${f(CX - 26)} ${f(NOSE + 1)}C${f(CX - 34)} ${f(NOSE + 12)} ${f(CX - fx - 2)} ${f(fy - 14)} ${f(CX - fx)} ${f(fy)}` +
    `M${f(CX + 26)} ${f(NOSE + 1)}C${f(CX + 34)} ${f(NOSE + 12)} ${f(CX + fx + 2)} ${f(fy - 14)} ${f(CX + fx)} ${f(fy)}`;
  const sy = bottom + 9 + jawDrop * 0.12;
  const sulcus = `M${f(CX - 14)} ${f(sy + 2.5)}Q${f(CX)} ${f(sy - 1.5)} ${f(CX + 14)} ${f(sy + 2.5)}`;
  const chinY = CY + 56 + jawDrop;
  const chin = `M${f(CX - 15)} ${f(chinY - 9)}Q${f(CX)} ${f(chinY - 4)} ${f(CX + 15)} ${f(chinY - 9)}`;
  // the face plane fills the frame like a close crop: the cheeks leave the frame, the jaw sweeps in to the chin
  const jy = CY + 18 + jawDrop * 0.45;
  const face =
    `M-20 20L-20 ${f(jy)}` +
    `C${f(14)} ${f(jy + 26)} ${f(CX - 64)} ${f(chinY - 4)} ${f(CX - 30)} ${f(chinY + 3)}` +
    `Q${f(CX)} ${f(chinY + 9)} ${f(CX + 30)} ${f(chinY + 3)}` +
    `C${f(CX + 64)} ${f(chinY - 4)} ${f(226)} ${f(jy + 26)} 260 ${f(jy)}L260 20Z`;

  const head = `translate(${f(p.headYaw * 0.8)} ${f(p.headPitch * 0.9)}) rotate(${f(-p.headRoll)} ${CX} ${NOSE})`;
  return {
    W, yU, yL, gap, iw, top, bottom, cornerY, seal, upperTeeth, lowerTeeth, tipY, tipShows, chinY, jawDrop,
    paths: { face, lips, upperLip, cavity, seam, tongue, philtrum, folds, sulcus, chin },
    head,
    lowerTeethShift: `translate(0 ${f(jawDrop * 0.86)})`,
  };
}

/** Static parts of the front view (they never move relative to the head group). */
export const FRONT_STATIC = (() => {
  const n = NOSE;
  const nose =
    `M${CX - 23} ${n - 5}C${CX - 31} ${n - 9} ${CX - 29} ${n - 22} ${CX - 17} ${n - 21}` +
    `M${CX + 23} ${n - 5}C${CX + 31} ${n - 9} ${CX + 29} ${n - 22} ${CX + 17} ${n - 21}` +
    `M${CX - 18} ${n - 2}Q${CX - 11} ${n - 6.5} ${CX - 5} ${n - 1.5}` +
    `M${CX + 18} ${n - 2}Q${CX + 11} ${n - 6.5} ${CX + 5} ${n - 1.5}` +
    `M${CX - 5} ${n - 1.5}Q${CX} ${n + 1.2} ${CX + 5} ${n - 1.5}`;
  const u = CY + 1.2;
  const upperTeeth = `M${CX - 44} ${u - 30}L${CX + 44} ${u - 30}L${CX + 44} ${u - 5}C${CX + 30} ${u - 2.2} ${CX + 14} ${u} ${CX} ${u}C${CX - 14} ${u} ${CX - 30} ${u - 2.2} ${CX - 44} ${u - 5}Z`;
  const upperGaps = [0, -8.8, 8.8, -17, 17, -24.5, 24.5].map((dx) => `M${CX + dx} ${u - 10}L${CX + dx} ${u - (Math.abs(dx) > 20 ? 3 : Math.abs(dx) > 10 ? 1.4 : 0.4)}`).join('');
  const l = CY + 2.4;
  const lowerTeeth = `M${CX - 34} ${l + 30}L${CX - 34} ${l + 3.5}C${CX - 22} ${l + 1.6} ${CX - 10} ${l} ${CX} ${l}C${CX + 10} ${l} ${CX + 22} ${l + 1.6} ${CX + 34} ${l + 3.5}L${CX + 34} ${l + 30}Z`;
  const lowerGaps = [-6.5, 6.5, -13, 13, -19.5, 19.5].map((dx) => `M${CX + dx} ${l + 9}L${CX + dx} ${l + (Math.abs(dx) > 15 ? 2.4 : Math.abs(dx) > 10 ? 1.2 : 0.4)}`).join('');
  return { nose, upperTeeth, upperGaps, lowerTeeth, lowerGaps };
})();

// ── Side view ────────────────────────────────────────────────────────────────────────────────

export type Side = {
  /** x of the most forward point of the lips (protrusion reads off this) */
  lipFront: number;
  /** stomion: where the lips meet (upper and lower inner points) */
  stomU: [number, number];
  stomL: [number, number];
  gap: number;
  paths: { face: string; profile: string; lipU: string; lipL: string; cavity: string };
  head: string;
};

/** x of the upper lip's front at rest: the dashed reference line in the side view */
export const SIDE_REST_X = 97;
/** temporomandibular joint (jaw pivot), off to the left of the frame */
const TMJ: [number, number] = [14, 92];

type P = [number, number];
const rot = ([x, y]: P, a: number): P => {
  const dx = x - TMJ[0];
  const dy = y - TMJ[1];
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  return [TMJ[0] + dx * cs - dy * sn, TMJ[1] + dx * sn + dy * cs];
};

/** Catmull-Rom through the points → cubic Bézier segments (no leading M). */
function spline(pts: P[]): string {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

/** Side view (the face looks to the viewer's right). Units: SIDE_VIEW space, same lip line as the front. */
export function side(p: MouthParams): Side {
  const c = clamp01(p.closure);
  const open = 1 - c;
  const r = clamp01(p.round / 0.72);
  const pr = clamp01(p.protrude);
  // jaw 1.0 ≈ 22° on the dev rig (engine table.ts); the drawing uses a little less so ㅏ stays inside the frame
  const a = (Math.max(0, p.jaw) * 19 * Math.PI) / 180;
  // protrusion carries the lips forward; rounding alone only a little (ㅗ ahead of ㅜ, 07-ml-avatar 4.2)
  const fwdU = pr * 15 + r;
  const fwdL = pr * 13 + r;
  const ph = p.philtrum * 3;

  const up1 = (0.3 * p.upperLip + 0.5 * p.lipPart) * 60 + p.round * 2;
  const seamY = CY + Math.max(0, p.jaw) * 64 * 0.3 + 0.5;

  // upper lip: skin from the nose, vermilion border, the lip's front, then the inner point
  const stomUy = lerp(seamY, CY - up1, open);
  const stomU: P = [91 + fwdU * 0.75, stomUy];
  const upper: P[] = [
    [62, 40], [70, 46], [86, 58], [101, 66], [103.5, 70], [98, 74.5], [87, 77],
    [88 + fwdU * 0.35, 92 + ph * 0.5], [93 + fwdU * 0.8, 104 + ph], [SIDE_REST_X + fwdU, Math.min(110 + ph * 0.6, stomUy - 5)], stomU,
  ];

  // lower lip and chin ride the jaw; when the lips seal, the lower lip is pulled up to meet the upper one
  const lowerRest: P[] = [[91 + fwdL * 0.75, CY + 1], [95 + fwdL, 128], [91 + fwdL * 0.7, 137], [84 + pr * 3, 146], [90, 158], [93, 168], [86, 180], [70, 186], [56, 190], [46, 208]];
  const lower = lowerRest.map((q) => rot(q, a));
  const down = (0.5 * p.lipPart * 72 + p.round * 3) * open;
  const stomLy = lerp(seamY, lower[0]![1] + down, open);
  const pull = stomLy - lower[0]![1];
  // the lip itself follows the seam (full pull on the stomion, fading through the lip to the chin crease)
  const w = [1, 0.75, 0.45, 0.12];
  for (let i = 0; i < w.length; i++) lower[i] = [lower[i]![0], lower[i]![1] + pull * w[i]!];
  const stomL: P = lower[0]!;

  const inU: P = [stomU[0] - 5 - r, stomU[1] + 0.2];
  const inL: P = [stomL[0] - 5 - r, stomL[1] - 0.2];
  const profile = `M${f(upper[0]![0])} ${f(upper[0]![1])}${spline(upper)}L${f(inU[0])} ${f(inU[1])}M${f(inL[0])} ${f(inL[1])}L${f(stomL[0])} ${f(stomL[1])}${spline(lower)}`;
  const face = `M-40 0L${f(upper[0]![0] - 8)} 0L${f(upper[0]![0])} ${f(upper[0]![1])}${spline(upper)}L${f(inU[0])} ${f(inU[1])}L${f(inL[0])} ${f(inL[1])}L${f(stomL[0])} ${f(stomL[1])}${spline(lower)}L${f(lower[lower.length - 1]![0] - 6)} 260L-40 260Z`;
  // lip shapes: vermilion border → front → stomion → inner
  const vU = upper[8]!;
  const lipU = `M${f(vU[0] - 2.5)} ${f(vU[1] + 1.5)}L${f(vU[0])} ${f(vU[1])}${spline([vU, upper[9]!, stomU])}L${f(stomU[0] - 3.5)} ${f(stomU[1])}Z`;
  const vL = lower[2]!;
  const lipL = `M${f(stomL[0] - 3.5)} ${f(stomL[1])}L${f(stomL[0])} ${f(stomL[1])}${spline([stomL, lower[1]!, vL])}L${f(vL[0] - 2.5)} ${f(vL[1] - 1.5)}Z`;
  const gap = Math.max(0, stomL[1] - stomU[1]);
  const cavity = gap > 0.3 ? `M${f(stomU[0] - 1)} ${f(stomU[1])}L${f(inU[0])} ${f(inU[1])}L${f(inL[0])} ${f(inL[1])}L${f(stomL[0] - 1)} ${f(stomL[1])}Z` : '';
  const lipFront = Math.max(upper[9]![0], lower[1]![0]);
  return {
    lipFront, stomU, stomL, gap,
    paths: { face, profile, lipU, lipL, cavity },
    head: `translate(${f(-p.headYaw * 0.3)} ${f(p.headPitch * 0.9)}) rotate(${f(p.headPitch * 0.6)} 40 70)`,
  };
}

/** 0..1 posture readings for the 5-step meters (벌림 · 둥글기 · 내밀기 · 옆으로). */
export function posture(p: MouthParams) {
  const gap = Math.max(0, (0.8 * p.jaw + p.lipPart + 0.3 * p.upperLip) * (1 - p.closure));
  return {
    open: clamp01(gap / 0.42),
    round: clamp01(p.round / 0.72),
    protrude: clamp01(p.protrude / 0.62),
    spread: clamp01(p.width / 0.3),
  };
}
