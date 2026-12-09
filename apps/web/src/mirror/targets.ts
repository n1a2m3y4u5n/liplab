/**
 * What the mirror compares against: the app's own mouth-motion engine (@liplab/avatar-motion), the same tracks the 2D
 * lip lessons and the 3D head play. Text → track → per syllable: the vowel moment (the still the lessons draw), its
 * viseme class, whether the lips must close around it, and the shape a camera should see there.
 *
 * Engine parameters are articulatory (jaw, lip parting, corner width, rounding …); the camera sees aperture, width and
 * pucker. `expectShape` is the bridge, with constants set a priori (docs/03-ml/mouth-mirror-model-card.md §4):
 * - open   = 0.58 IOD per unit of the engine's lip gap: engine jaw 1.0 ≈ 22°, ≈ 36 mm at the incisors, the lips follow
 *            ~60 %, an adult IOD ≈ 63 mm. (A least-squares fit on avatar renders gives 0.56.)
 * - spread = 0.40·width − 0.40·round − 0.10·protrude − 0.08·jaw  (fraction of resting width)
 * - round  = mouthPucker + mouthFunnel from the engine's own ARKit mapping (rig.ts ARKIT_GENERIC), capped at 1.2.
 */
import { ARKIT_GENERIC, buildTrack, emptyPose, evaluate, lipGap, toArkit, type Params, type Segment, type Track } from '@liplab/avatar-motion';
import type { Shape } from './features';

export const MAP = {
  openPerGap: 0.58,
  spread: { width: 0.4, round: -0.4, protrude: -0.1, jaw: -0.08 },
  roundMax: 1.2,
} as const;

const arkit = emptyPose();
export function expectShape(p: Params): Shape {
  const ar = toArkit(p, ARKIT_GENERIC, arkit).morphs;
  return {
    open: MAP.openPerGap * lipGap(p),
    spread: MAP.spread.width * p.width + MAP.spread.round * p.round + MAP.spread.protrude * p.protrude + MAP.spread.jaw * p.jaw,
    round: Math.min(MAP.roundMax, (ar.mouthPucker ?? 0) + (ar.mouthFunnel ?? 0)),
  };
}

/** The visual classes the mirror tells apart: six vowels and the bilabial closure (ㅁ ㅂ ㅍ look the same). */
export const CLASSES = ['ㅏ', 'ㅓ', 'ㅗ', 'ㅜ', 'ㅡ', 'ㅣ', 'ㅁ'] as const;
export type VisemeClass = (typeof CLASSES)[number];
export const CLASS_NOTE: Record<VisemeClass, string> = {
  ㅏ: '턱을 크게 내려요',
  ㅓ: 'ㅏ보다 덜 벌리고, 입술은 모으지 않아요',
  ㅗ: '둥글게 모아 앞으로 내밀어요',
  ㅜ: '작고 둥글게 모아요',
  ㅡ: '조금만 벌리고 옆으로 평평하게',
  ㅣ: '입꼬리를 옆으로 당겨요',
  ㅁ: '입술을 붙였다 떼요',
};

/** Engine options shared with the lessons (components/lips/tracks.ts): 또박또박, lipreading mode, upper face still. */
const TRACK_OPTS = {
  preset: 'clear',
  seed: 7,
  mode: 'lipreading',
  layers: { blink: { on: false }, gaze: { on: false }, head: { on: false }, brow: { on: false }, breath: { on: false }, expression: { on: false } },
} as const;

const cache = new Map<string, Track>();
export function trackOf(text: string, preset: 'clear' | 'normal' = 'clear'): Track {
  const key = `${preset}|${text}`;
  let t = cache.get(key);
  if (!t) {
    t = buildTrack(text, { ...TRACK_OPTS, preset });
    cache.set(key, t);
  }
  return t;
}

/** The frame that shows a segment best (same rule as the lessons' stills): 55 % into a vowel, the middle otherwise. */
export const momentOf = (s: Segment) => (s.role === 'nucleus' ? s.start + 0.55 * (s.end - s.start) : (s.start + s.end) / 2);

const PROTO_TEXT: Record<VisemeClass, [string, string]> = { ㅏ: ['아', 'ㅏ'], ㅓ: ['어', 'ㅓ'], ㅗ: ['오', 'ㅗ'], ㅜ: ['우', 'ㅜ'], ㅡ: ['으', 'ㅡ'], ㅣ: ['이', 'ㅣ'], ㅁ: ['마', 'ㅁ'] };

/** Params at the moment that defines `jamo` in `word` (the still the lessons show). */
export function stillOf(word: string, jamo: string): Params {
  const tr = trackOf(word);
  const s = tr.segments.find((x) => x.sym === jamo && x.syl >= 0) ?? tr.segments.find((x) => x.role === 'nucleus');
  return evaluate(tr, s ? momentOf(s) : tr.duration / 2);
}

let protos: Record<VisemeClass, Shape> | null = null;
/** One reference shape per class: the engine's still for the single-syllable item, seen through `expectShape`. */
export function prototypes(): Record<VisemeClass, Shape> {
  return (protos ??= Object.fromEntries(CLASSES.map((c) => [c, expectShape(stillOf(...PROTO_TEXT[c]))])) as Record<VisemeClass, Shape>);
}

export type SyllableTarget = {
  /** written syllable */
  text: string;
  /** the nucleus vowel as pronounced (ㅠ → ㅜ after its j-glide) */
  vowel: string;
  cls: VisemeClass;
  /** engine params at the vowel moment (draw these) */
  params: Params;
  shape: Shape;
  /** the same vowel at the engine's 'normal' (보통) preset: the acceptance band spans soft … shape, so everyday
   *  articulation is not nagged and only less than that asks for more */
  soft: Shape;
  /** track time of the vowel moment, the vowel (nucleus segment) and the syllable span (s) */
  at: number;
  nucleus: [number, number];
  span: [number, number];
  /** lips must close before the vowel (bilabial onset) / after it (bilabial coda) */
  closeBefore: boolean;
  closeAfter: boolean;
  /** a glide start (ㅠ ㅛ ㅑ ㅕ ㅘ …): the lips move during the vowel, so the cue reads the end of it */
  glide: boolean;
};

export type Plan = {
  text: string;
  track: Track;
  syllables: SyllableTarget[];
  /** expected shape over the speech span at 50 Hz (for aligning an attempt), track seconds */
  curve: { t: number; shape: Shape }[];
};

function nearestClass(s: Shape): VisemeClass {
  const P = prototypes();
  let best: VisemeClass = 'ㅏ';
  let bd = Infinity;
  for (const c of CLASSES) {
    if (c === 'ㅁ') continue;
    const d = ((s.open - P[c].open) / 0.05) ** 2 + ((s.spread - P[c].spread) / 0.06) ** 2 + ((s.round - P[c].round) / 0.35) ** 2;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

const VOWEL_CLASS: Record<string, VisemeClass> = { ㅏ: 'ㅏ', ㅓ: 'ㅓ', ㅗ: 'ㅗ', ㅜ: 'ㅜ', ㅡ: 'ㅡ', ㅣ: 'ㅣ' };

const planCache = new Map<string, Plan>();
export function planFor(text: string): Plan {
  const hit = planCache.get(text);
  if (hit) return hit;
  const track = trackOf(text);
  const normal = trackOf(text, 'normal');
  const syllables: SyllableTarget[] = track.syllables.map((y, k) => {
    const nucN = normal.segments.find((s) => s.syl === k && s.role === 'nucleus');
    const segs = track.segments.filter((s) => s.syl === k);
    const nuc = segs.find((s) => s.role === 'nucleus');
    const at = nuc ? momentOf(nuc) : (y.start + y.end) / 2;
    const params = evaluate(track, at);
    const shape = expectShape(params);
    const vowel = nuc?.sym ?? '';
    return {
      text: y.text,
      vowel,
      cls: VOWEL_CLASS[vowel] ?? nearestClass(shape),
      params,
      shape,
      soft: nucN ? expectShape(evaluate(normal, momentOf(nucN))) : shape,
      at,
      nucleus: nuc ? [nuc.start, nuc.end] : [y.start, y.end],
      span: [y.start, y.end],
      closeBefore: segs.some((s) => s.role === 'onset' && s.cls === 'bilabial'),
      closeAfter: segs.some((s) => s.role === 'coda' && s.cls === 'bilabial'),
      glide: segs.some((s) => s.role === 'glide'),
    };
  });
  const [a, b] = track.speech;
  const curve: Plan['curve'] = [];
  const out = evaluate(track, a);
  for (let t = Math.max(0, a - 0.1); t <= Math.min(track.duration, b + 0.1); t += 0.02) curve.push({ t, shape: expectShape(evaluate(track, t, out)) });
  const plan = { text, track, syllables, curve };
  planCache.set(text, plan);
  return plan;
}

export type ItemKind = 'vowel' | 'lips' | 'word';
export type Item = { text: string; kind: ItemKind };
/**
 * The practice set: the six single vowels, the three bilabials between vowels (아마 아바 아파: a closure from silence
 * looks the same as the resting mouth, so ㅁ ㅂ ㅍ are practised, and checked, where the lips must meet between two
 * open vowels, the usual VCV form of lipreading drills), and four short words from the lip lessons (lips/content.ts:
 * 엄마 바다 in 'closed', 오이 우유 in 'round'), each exercising a contrast (closure inside a word, round → spread, a
 * glide into ㅜ).
 */
export const ITEMS: Item[] = [
  { text: '아', kind: 'vowel' },
  { text: '어', kind: 'vowel' },
  { text: '오', kind: 'vowel' },
  { text: '우', kind: 'vowel' },
  { text: '으', kind: 'vowel' },
  { text: '이', kind: 'vowel' },
  { text: '아마', kind: 'lips' },
  { text: '아바', kind: 'lips' },
  { text: '아파', kind: 'lips' },
  { text: '엄마', kind: 'word' },
  { text: '바다', kind: 'word' },
  { text: '오이', kind: 'word' },
  { text: '우유', kind: 'word' },
];
export const KIND_LABEL: Record<ItemKind, string> = { vowel: '모음', lips: '입술 소리', word: '낱말' };
