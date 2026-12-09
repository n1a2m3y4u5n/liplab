/**
 * Compare what the camera saw with the engine's target, per syllable, and pick one concrete thing to try next.
 *
 * This is practice feedback (참고), not a judgement: there is no score, and the words 정확도/점수/합격/정상 never appear.
 * Three steps:
 * 1. `AttemptDetector` cuts the live stream into attempts: the mouth leaves its rest shape, then comes back (or 4 s).
 * 2. `analyseAttempt` aligns the attempt to the engine's expected shape curve (dynamic time warping, so speaking
 *    slower or faster does not matter) and reads, per syllable, the shape around the vowel moment and whether the lips
 *    met where ㅁ ㅂ ㅍ need them to.
 * 3. `cueFor` turns the biggest difference into one sentence.
 */
import { SHAPE_KEYS, type Shape } from './features';
import { CLASSES, prototypes, type Plan, type SyllableTarget, type VisemeClass } from './targets';

/** Distance scale per feature: about one visible step (open ≈ 3 mm, width ≈ 6 %, rounding ≈ a third of a pucker). */
export const SCALE: Shape = { open: 0.05, spread: 0.06, round: 0.35 };
/** Lips count as together when the aperture is within this of the resting one (IOD units, ≈ 1.3 mm). */
export const CLOSED_OPEN = 0.02;

export function distance(a: Shape, b: Shape): number {
  let s = 0;
  for (const k of SHAPE_KEYS) s += ((a[k] - b[k]) / SCALE[k]) ** 2;
  return Math.sqrt(s);
}

/** Nearest class by scaled distance to the engine prototypes; `ranked` lists all classes, nearest first. */
export function classify(s: Shape): { cls: VisemeClass; ranked: { cls: VisemeClass; d: number }[] } {
  const P = prototypes();
  const ranked = CLASSES.map((cls) => ({ cls, d: distance(s, P[cls]) })).sort((a, b) => a.d - b.d);
  return { cls: ranked[0]!.cls, ranked };
}

// ── cues ───────────────────────────────────────────────────────────────────────────────────────────────────────

export type CueKey = 'close-lips' | 'open-more' | 'open-less' | 'round-more' | 'round-less' | 'spread-more' | 'spread-less' | 'similar';
export type Cue = { key: CueKey; text: string };

/** How far from the target a feature may be before it is worth a cue (in feature units). ㅣ and ㅡ differ mostly in
 *  corner spread, so their spread tolerance is tighter. */
export const TOL: Shape = { open: 0.045, spread: 0.05, round: 0.3 };
const SPREAD_TOL_SPREAD_VOWEL = 0.03;

/** corner spread (fraction of resting width) beyond which the corners are being pulled sideways */
const SPREAD_PULL = 0.07;

const ROUNDED: readonly VisemeClass[] = ['ㅗ', 'ㅜ'];
const SPREAD: readonly VisemeClass[] = ['ㅣ', 'ㅡ'];

export function cueText(key: CueKey, cls: VisemeClass): string {
  switch (key) {
    case 'close-lips':
      return '입술을 꼭 붙였다 떼요';
    case 'open-more':
      return '입을 조금 더 크게 벌려요';
    case 'open-less':
      return cls === 'ㅓ' ? 'ㅏ보다 조금 덜 벌려요' : '입을 조금 덜 벌려요';
    case 'round-more':
      return cls === 'ㅗ' ? '입술을 둥글게 모아 앞으로 내밀어요' : '입술을 더 둥글게 모아요';
    case 'round-less':
      return cls === 'ㅓ' ? '입술을 앞으로 내밀지 말고 편하게 두어요' : '입술을 모으지 말고 편하게 두어요';
    case 'spread-more':
      return '입꼬리를 옆으로 조금 더 당겨요';
    case 'spread-less':
      return '입꼬리를 옆으로 덜 당겨요';
    case 'similar':
      return '본보기와 비슷해요';
  }
}

/**
 * One cue for one syllable. A missing bilabial closure comes first (it is the one categorical thing the eye relies
 * on); otherwise the feature furthest outside its tolerance, in tolerance units, with direction rules per class:
 * opening wider than ㅏ, rounding more than ㅜ ㅗ, or spreading more than ㅣ is never corrected.
 */
type CueTarget = Pick<SyllableTarget, 'cls' | 'shape' | 'closeBefore' | 'closeAfter'> & { soft?: Shape };

/** Acceptance band of one feature: from the 보통 (soft) to the 또박또박 (shape) target, widened by the tolerance. */
export function bandOf(t: CueTarget, k: keyof Shape): [number, number] {
  const tol = k === 'spread' && SPREAD.includes(t.cls) ? SPREAD_TOL_SPREAD_VOWEL : TOL[k];
  const a = t.shape[k];
  const b = t.soft?.[k] ?? a;
  return [Math.min(a, b) - tol, Math.max(a, b) + tol];
}

export function cueFor(seen: Shape, t: CueTarget, closed: boolean | null = null): Cue {
  const cls = t.cls;
  if ((t.closeBefore || t.closeAfter) && closed === false) return { key: 'close-lips', text: cueText('close-lips', cls) };
  // 1. outside the band (보통 … 또박또박, widened by the tolerance)?
  const band = (k: keyof Shape) => {
    const [lo, hi] = bandOf(t, k);
    const tol = (hi - lo - Math.abs(t.shape[k] - (t.soft?.[k] ?? t.shape[k]))) / 2;
    return seen[k] < lo ? -1 - (lo - seen[k]) / tol : seen[k] > hi ? 1 + (seen[k] - hi) / tol : 0;
  };
  const first = pickCue(cls, seen, band, 1);
  if (first !== 'similar') return { key: first, text: cueText(first, cls) };
  // 2. inside the band but plainly nearer another vowel (an ㅓ for ㅏ sits at the bottom of ㅏ's band): say how to
  //    move toward the 또박또박 target, from half a tolerance on
  if (cls !== 'ㅁ') {
    // distance to this syllable's own 또박또박 target (a word's vowel can sit lower than the single-vowel prototype).
    // Not to the 보통 end: an everyday ㅏ is as open as a clear ㅓ, and an ㅓ said for ㅏ must still be told apart
    const own = distance(seen, t.shape);
    const near = classify(seen).ranked.find((r) => r.cls !== cls && r.cls !== 'ㅁ');
    if (near && near.d < CONTRAST * own) {
      const strict = (k: keyof Shape) => (seen[k] - t.shape[k]) / (k === 'spread' && SPREAD.includes(cls) ? SPREAD_TOL_SPREAD_VOWEL : TOL[k]);
      const second = pickCue(cls, seen, strict, 0.5);
      if (second !== 'similar') return { key: second, text: cueText(second, cls) };
    }
  }
  return { key: 'similar', text: cueText('similar', cls) };
}

/** another class counts as plainly nearer when its distance is below this share of the target's */
const CONTRAST = 0.7;

/** The biggest signed deviation (tolerance units, from `dev`) above `min`, with the per-class direction rules. */
function pickCue(cls: VisemeClass, seen: Shape, dev: (k: keyof Shape) => number, min: number): CueKey {
  let best: { key: CueKey; over: number } = { key: 'similar', over: min };
  const consider = (key: CueKey, over: number) => {
    if (over > best.over) best = { key, over };
  };
  const open = dev('open');
  const spread = dev('spread');
  const round = dev('round');
  if (open < 0) consider('open-more', -open);
  if (open > 0 && cls !== 'ㅏ') consider('open-less', open);
  if (ROUNDED.includes(cls)) {
    if (round < 0) consider('round-more', -round);
    // corners too wide on a rounded vowel: the same fix, said the same way
    if (spread > 0) consider('round-more', spread);
  } else {
    if (round > 0) consider('round-less', round);
    // narrow corners on a rounded mouth: un-rounding is what widens them, so that is the cue
    if (SPREAD.includes(cls) && spread < 0) consider(round > 1 ? 'round-less' : 'spread-more', -spread);
    // only a real sideways pull (past ㅡ's flat corners, toward ㅣ) is worth 'less'
    if (spread > 0 && cls !== 'ㅣ' && seen.spread > SPREAD_PULL) consider('spread-less', spread);
  }
  return best.key;
}

// ── attempts ───────────────────────────────────────────────────────────────────────────────────────────────────

export type Sample = {
  t: number;
  /** smoothed shape (attempt detection, display) */
  shape: Shape;
  /** unsmoothed aperture over rest (closures are short) */
  openRaw: number;
  /** unsmoothed shape; the analysis reads a 3-frame median of it, which keeps a short ㅗ in 오이 that the 60 ms
   *  smoothing would flatten (falls back to `shape`) */
  inst?: Shape;
};

export const ATTEMPT = {
  /** activity (scaled distance from rest) that starts an attempt, held this many frames. An everyday (보통) ㅡ, the
   *  smallest gesture, reaches 1.1 on the engine; resting jitter stays near 0.5 */
  start: 0.9,
  startFrames: 2,
  /** below this for `restMs` ends it */
  end: 0.6,
  restMs: 450,
  maxMs: 4000,
  minMs: 160,
  /** frames kept from before the start (the closed lips before 마) */
  preMs: 300,
} as const;

const REST: Shape = { open: 0, spread: 0, round: 0 };
export const activity = (s: Shape) => distance(s, REST);

/** Cuts the stream into attempts. `push` returns a finished attempt (its samples) once, or null. */
export class AttemptDetector {
  private pre: Sample[] = [];
  private cur: Sample[] | null = null;
  private above = 0;
  private quietSince: number | null = null;
  get active() {
    return this.cur !== null;
  }
  reset() {
    this.pre = [];
    this.cur = null;
    this.above = 0;
    this.quietSince = null;
  }
  push(s: Sample): Sample[] | null {
    const a = activity(s.shape);
    if (!this.cur) {
      this.pre.push(s);
      while (this.pre.length && s.t - this.pre[0]!.t > ATTEMPT.preMs) this.pre.shift();
      this.above = a > ATTEMPT.start ? this.above + 1 : 0;
      if (this.above >= ATTEMPT.startFrames) {
        this.cur = [...this.pre];
        this.pre = [];
        this.quietSince = null;
      }
      return null;
    }
    this.cur.push(s);
    const t0 = this.cur[0]!.t;
    if (a < ATTEMPT.end) this.quietSince ??= s.t;
    else this.quietSince = null;
    const ended = (this.quietSince !== null && s.t - this.quietSince >= ATTEMPT.restMs) || s.t - t0 >= ATTEMPT.maxMs;
    if (!ended) return null;
    const done = this.cur;
    this.cur = null;
    this.above = 0;
    this.quietSince = null;
    return done[done.length - 1]!.t - t0 >= ATTEMPT.minMs ? done : null;
  }
}

/** Dynamic time warping path between two sequences (indices into each), cost = scaled shape distance. */
/**
 * Dynamic time warping path between two shape sequences (index pairs, start to end). `band` (0–1) keeps the path
 * within that share of the sequence length from the straight time mapping (Sakoe–Chiba), so a wrong vowel cannot be
 * skipped by warping it onto a similar-looking neighbour.
 */
export function dtwPath(a: Shape[], b: Shape[], band = 1): [number, number][] {
  const n = a.length;
  const m = b.length;
  if (!n || !m) return [];
  const D = new Float64Array((n + 1) * (m + 1)).fill(Infinity);
  const at = (i: number, j: number) => i * (m + 1) + j;
  const w = Math.max(band, 1.5 / Math.min(n, m));
  D[at(0, 0)] = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (Math.abs((i - 1) / Math.max(1, n - 1) - (j - 1) / Math.max(1, m - 1)) > w) continue;
      const c = distance(a[i - 1]!, b[j - 1]!);
      D[at(i, j)] = c + Math.min(D[at(i - 1, j)]!, D[at(i, j - 1)]!, D[at(i - 1, j - 1)]!);
    }
  }
  const path: [number, number][] = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    path.push([i - 1, j - 1]);
    const diag = D[at(i - 1, j - 1)]!;
    const up = D[at(i - 1, j)]!;
    const left = D[at(i, j - 1)]!;
    if (diag <= up && diag <= left) {
      i--;
      j--;
    } else if (up <= left) i--;
    else j--;
  }
  return path.reverse();
}

export type SyllableResult = {
  target: SyllableTarget;
  /** median shape the camera saw around the vowel moment */
  seen: Shape;
  /** nearest class to what was seen */
  looks: VisemeClass;
  /** lips met where the target needs a closure (null: it has none inside the word, see analyseAttempt) */
  closed: boolean | null;
  cue: Cue;
};

/** rest kept at each end of an attempt for the alignment (the reference curve has 100 ms) */
const EDGE_MS = 150;

const medianShape = (xs: Shape[]): Shape => {
  const med = (v: number[]) => {
    const s = [...v].sort((p, q) => p - q);
    return s.length ? s[Math.floor((s.length - 1) / 2)]! : 0;
  };
  return { open: med(xs.map((x) => x.open)), spread: med(xs.map((x) => x.spread)), round: med(xs.map((x) => x.round)) };
};

/** share of the attempt the alignment may stray from a straight time mapping */
const DTW_BAND = 0.25;
/** the mouth counts as having opened (around a closure) past this aperture over rest */
const OPENED = 0.04;
/** a vowel's steady part: frames at least this share of the syllable's largest movement from rest */
const VOWEL_CORE = 0.6;
/**
 * Lips count as met between two vowels when the aperture falls to `CLOSED_OPEN` or to this share of the smaller
 * vowel opening. A ~100 ms closure seen at 30 fps through the landmarker's own temporal smoothing (VIDEO mode) does
 * not reach zero: on avatar renders closures bottom out at 0.004–0.037 (≤ 0.25 of the vowel opening) and 아다 아아
 * 아하 어아 do not dip at all (≥ 0.94).
 */
const CLOSURE_SHARE = 0.3;

/**
 * Per-syllable reading of one attempt. Returns null when the mouth barely moved (nothing to compare).
 *
 * Vowels: among the frames aligned to the syllable's vowel (its nucleus segment; for ㅠ ㅛ … the engine times the
 * glide as its own segment, so this is already past it), the learner's own steady part: of the frames that moved at
 * least 60 % as far from rest as the syllable's largest, the one where the mouth moves least, ±40 ms around it.
 * Reading the learner's own target, not the frame the alignment pairs with the reference moment, matters: alignment
 * pairs the most similar frames, so an ㅏ said for ㅓ would otherwise be read on its way up, where it looks like ㅓ.
 *
 * Closures: only inside the word (엄마, 아바), where the lips must meet between two opened vowels (see
 * `CLOSURE_SHARE`). A closure at the
 * very start (마 from silence) looks exactly like the resting mouth before 아, and one at the very end like the mouth
 * closing after it, so those are not checked (`closed` = null).
 */
export function analyseAttempt(attempt: Sample[], plan: Plan): SyllableResult[] | null {
  if (attempt.length < 3 || Math.max(...attempt.map((s) => activity(s.shape))) < ATTEMPT.start) return null;
  // trim the rest frames at both ends down to a few: long flat tails would otherwise soak up the reference's first and
  // last syllables in the alignment
  const act = attempt.map((s) => activity(s.shape));
  const first = act.findIndex((a) => a > ATTEMPT.end);
  let last = act.length - 1;
  while (last > first && act[last]! <= ATTEMPT.end) last--;
  const t0 = attempt[first]!.t - EDGE_MS;
  const t1 = attempt[last]!.t + EDGE_MS;
  const kept = attempt.filter((s) => s.t >= t0 && s.t <= t1);
  // a 3-frame median of the unsmoothed shapes: no lag, single-frame glitches removed
  const samples: Sample[] = kept.map((s, j) => {
    const w = [kept[Math.max(0, j - 1)]!, s, kept[Math.min(kept.length - 1, j + 1)]!].map((x) => x.inst ?? x.shape);
    return { ...s, shape: medianShape(w) };
  });
  const ref = plan.curve;
  const path = dtwPath(
    ref.map((r) => r.shape),
    samples.map((s) => s.shape),
    DTW_BAND,
  );
  const userFor = (a: number, b: number) => {
    const idx = new Set<number>();
    for (const [i, j] of path) if (ref[i]!.t >= a && ref[i]!.t <= b) idx.add(j);
    return [...idx].sort((p, q) => p - q);
  };
  // the learner's steady vowel frame in each syllable
  const actS = samples.map((s) => activity(s.shape));
  const speed = samples.map((_, j) => distance(samples[Math.max(0, j - 1)]!.shape, samples[Math.min(samples.length - 1, j + 1)]!.shape));
  const peaks = plan.syllables.map((target) => {
    let frames = userFor(target.nucleus[0], target.nucleus[1]);
    if (!frames.length) frames = userFor(target.span[0], target.span[1]);
    if (!frames.length) frames = [0];
    const top = Math.max(...frames.map((j) => actS[j]!));
    const core = frames.filter((j) => actS[j]! >= VOWEL_CORE * top);
    return core.reduce((p, q) => (speed[q]! < speed[p]! ? q : p));
  });
  const openedBy: boolean[] = [];
  let o = false;
  for (const s of samples) openedBy.push((o ||= s.openRaw > OPENED));
  const opensAfter: boolean[] = new Array(samples.length).fill(false);
  for (let k = samples.length - 2, a = false; k >= 0; k--) opensAfter[k] = a ||= samples[k + 1]!.openRaw > OPENED;
  /** did the lips meet between the vowels of syllables k and k + 1? */
  const closedBetween = (k: number) => {
    const [a, b] = [peaks[k]!, peaks[k + 1]!].sort((p, q) => p - q);
    const shut = Math.max(CLOSED_OPEN, CLOSURE_SHARE * Math.min(samples[a]!.openRaw, samples[b]!.openRaw));
    for (let j = a; j <= b; j++) if (samples[j]!.openRaw <= shut && openedBy[j - 1] && opensAfter[j]) return true;
    return false;
  };
  const n = plan.syllables.length;
  return plan.syllables.map((target, k) => {
    const pt = samples[peaks[k]!]!.t;
    const seen = medianShape(samples.filter((s) => Math.abs(s.t - pt) <= 40).map((s) => s.shape));
    const checks: boolean[] = [];
    if (target.closeBefore && k > 0) checks.push(closedBetween(k - 1));
    if (target.closeAfter && k < n - 1) checks.push(closedBetween(k));
    const closed = checks.length ? checks.every(Boolean) : null;
    return { target, seen, looks: classify(seen).cls, closed, cue: cueFor(seen, target, closed) };
  });
}
