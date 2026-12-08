import coef from '../data/audibility.json';
import type { Profile } from '../state/profile';

/**
 * Audiogram → which Korean sounds are likely hard to hear (예상, never a hearing test). docs/03-ml/audibility-model-card.md
 *
 * Psychoacoustic baseline, public numbers only: ANSI S3.5-1997 SII one-third-octave band audibility × per-phoneme
 * cue regions (data/audibility.json, written by ml/audibility/export_web.py; this file is its TypeScript twin and
 * hearing/audibility.test.ts checks the two agree). Difficulty 0 = the sound's cues are audible, 1 = not audible,
 * averaged over four speech levels (SII normal → shout), so turning the volume up is part of the picture.
 *
 * Keys follow the recogniser's vocabulary: 'o:ㅅ' initial, 'n:ㅏ' vowel, 'c:ㄴ' final.
 * Every score is non-decreasing in every threshold (worse hearing never makes a sound easier).
 */
type Comp = [fc: number, sd: number, w: number, level: number];
type Effort = keyof typeof coef.speech;

const F = coef.freqs;
const I = coef.importance;
const X = coef.internalNoise;
const E = coef.speech;
const EFFORTS = Object.keys(coef.effortWeights) as Effort[];
const HEAD = F.map((_, i) => E.normal[i]! - X[i]!); // speech above the reference internal noise, normal effort
export const POLICY = coef.policy;

/** cue weight per band (Σ = 1) and level per band (dB re the long-term speech spectrum) */
type Profile1 = { c: number[]; lev: number[] };
const PROFILES: Record<string, Profile1> = {};
for (const [key, comps] of Object.entries(coef.cues as unknown as Record<string, Comp[]>)) {
  const c = F.map(() => 0);
  const lw = F.map(() => 0);
  for (const [fc, sd, w, lev] of comps) {
    const g = F.map((f, i) => Math.exp(-0.5 * (Math.log2(f / fc) / sd) ** 2) * I[i]!);
    const sum = g.reduce((a, b) => a + b, 0);
    g.forEach((v, i) => {
      c[i]! += (w * v) / sum;
      lw[i]! += ((w * v) / sum) * lev;
    });
  }
  const total = c.reduce((a, b) => a + b, 0);
  PROFILES[key] = { c: c.map((v) => v / total), lev: c.map((v, i) => (v > 0 ? lw[i]! / v : 0)) };
}
export const PHONEME_KEYS = Object.keys(PROFILES);

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** better ear per frequency, clamped −10…120 dB HL (same rule as state/profile hearingLine, without its 80 dB cap) */
function betterEar(points: NonNullable<Profile['audiogram']>): [number, number][] {
  const m = new Map<number, number>();
  for (const p of points) {
    const vals = [p.left, p.right].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (!vals.length || !(p.hz > 0 && Number.isFinite(p.hz))) continue;
    const db = Math.min(120, Math.max(-10, Math.min(...vals)));
    m.set(p.hz, Math.min(db, m.get(p.hz) ?? Infinity));
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]);
}

/** linear in log-frequency, flat beyond the measured range */
function bandThresholds(pts: [number, number][]): number[] {
  const xs = pts.map(([hz]) => Math.log2(hz));
  return F.map((f) => {
    const x = Math.log2(f);
    if (x <= xs[0]!) return pts[0]![1];
    if (x >= xs.at(-1)!) return pts.at(-1)![1];
    let j = 1;
    while (xs[j]! < x) j++;
    const t = (x - xs[j - 1]!) / (xs[j]! - xs[j - 1]!);
    return pts[j - 1]![1] + t * (pts[j]![1] - pts[j - 1]![1]);
  });
}

/** effort-averaged audibility per band of a component at `lev` dB (re the long-term spectrum) */
function audibility(T: number[], lev: number[]): number[] {
  return F.map((_, i) => {
    let a = 0;
    for (const e of EFFORTS) {
      const shift = E[e][i]! - E.normal[i]!;
      const dist = clamp01(1 - (shift - 10) / 160); // SII level distortion
      a += coef.effortWeights[e] * clamp01((HEAD[i]! + lev[i]! + shift - T[i]! + 15) / 30) * dist;
    }
    return a;
  });
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);

export type HearingModel = {
  /** per phoneme key: 0 = audible … 1 = not audible (예상) */
  phonemes: Record<string, number>;
  /** ANSI S3.5 Speech Intelligibility Index at normal vocal effort, 0–1 (참고) */
  sii: number;
  /** wears hearing aids: the audiogram is probably unaided, so real listening may be easier than predicted */
  aided: boolean;
  /** band thresholds (dB HL, 18 one-third-octave bands) — needed for contrasts */
  T: number[];
};

const CI: ReadonlySet<Profile['device']> = new Set(['ci-one', 'ci-both', 'bimodal']);

/**
 * The model for a profile, or null when it has nothing honest to say: no audiogram, too few points (needs ≥ 3,
 * one ≤ 1 kHz and one ≥ 2 kHz), or a cochlear implant (an acoustic audiogram does not describe hearing through a CI).
 * `sets` (e.g. the ladder's) adds a score per contrast set, keyed 'a/b/c'.
 */
export function soundDifficulty(
  p: Partial<Pick<Profile, 'audiogram' | 'device'>>,
  sets: string[][] = [],
): (HearingModel & { contrasts: Record<string, number> }) | null {
  if (!p.audiogram || CI.has(p.device ?? null)) return null;
  const pts = betterEar(p.audiogram);
  if (pts.length < 3 || pts[0]![0] > 1000 || pts.at(-1)![0] < 2000) return null;
  const T = bandThresholds(pts);
  const phonemes: Record<string, number> = {};
  for (const [k, pr] of Object.entries(PROFILES)) phonemes[k] = 1 - dot(pr.c, audibility(T, pr.lev));
  const sii = F.reduce((s, _, i) => s + I[i]! * clamp01((HEAD[i]! - T[i]! + 15) / 30), 0);
  const m: HearingModel = { phonemes, sii, aided: p.device === 'ha-one' || p.device === 'ha-both', T };
  const contrasts: Record<string, number> = {};
  for (const s of sets) {
    const d = contrastDifficulty(m, s);
    if (d !== null) contrasts[s.join('/')] = d;
  }
  return { ...m, contrasts };
}

// ── contrast sets ────────────────────────────────────────────────────────────────────────
const INI = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const MED = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const FIN = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/** a final is heard as one of seven (표준발음법 8–11항) */
const FIN_REP: Record<string, string> = { ㄲ: 'ㄱ', ㅋ: 'ㄱ', ㄳ: 'ㄱ', ㄺ: 'ㄱ', ㅅ: 'ㄷ', ㅆ: 'ㄷ', ㅈ: 'ㄷ', ㅊ: 'ㄷ', ㅌ: 'ㄷ', ㅎ: 'ㄷ', ㄵ: 'ㄴ', ㄶ: 'ㄴ', ㄼ: 'ㄹ', ㄽ: 'ㄹ', ㄾ: 'ㄹ', ㅀ: 'ㄹ', ㄻ: 'ㅁ', ㅍ: 'ㅂ', ㅄ: 'ㅂ', ㄿ: 'ㅂ' };

function split(s: string | undefined): [string, string, string] | null {
  const c = (s ?? '').charCodeAt(0) - 0xac00;
  if (!(c >= 0 && c <= 11171)) return null;
  return [INI[Math.floor(c / 588)]!, MED[Math.floor((c % 588) / 28)]!, FIN[c % 28]!];
}

export function keyOf(pos: 'o' | 'n' | 'c', jamo: string): string | null {
  const j = pos === 'n' ? ((coef.vowelAlias as Record<string, string>)[jamo] ?? jamo) : pos === 'c' ? (FIN_REP[jamo] ?? jamo) : jamo;
  if (!j || (pos === 'o' && j === 'ㅇ')) return null; // no final, or the silent initial ㅇ
  const k = `${pos}:${j}`;
  return k in PROFILES ? k : null;
}

/**
 * Which cue tells the options apart: the first jamo position (first differing syllable) where they differ, like
 * state/practice targetPhoneme; or, for a syllable-count set (배/배추), the vowel of the extra syllable.
 */
export function contrastKeys(options: string[]): { kind: 'pos' | 'count'; keys: (string | null)[] } | null {
  if (new Set(options.map((o) => o.length)).size > 1) {
    const n = Math.min(...options.map((o) => o.length));
    return { kind: 'count', keys: options.map((o) => (o.length === n ? null : keyOf('n', split(o[n])?.[1] ?? ''))) };
  }
  for (let i = 0; i < (options[0]?.length ?? 0); i++) {
    const parts = options.map((o) => split(o[i]));
    if (parts.some((x) => !x)) return null;
    for (const [k, pos] of [[0, 'o'], [1, 'n'], [2, 'c']] as const) {
      const vals = parts.map((x) => x![k]);
      if (new Set(vals).size > 1) return { kind: 'pos', keys: vals.map((v) => keyOf(pos, v)) };
    }
  }
  return null;
}

/** two phonemes: the bands where their cue profiles differ must be audible (at the louder of the two levels) */
function pairDifficulty(m: HearingModel, p: string, q: string): number {
  const a = PROFILES[p]!;
  const b = PROFILES[q]!;
  const d = a.c.map((v, i) => Math.abs(v - b.c[i]!));
  const sum = d.reduce((s, v) => s + v, 0);
  if (sum < 1e-9) return Math.max(m.phonemes[p]!, m.phonemes[q]!);
  const aud = audibility(m.T, a.lev.map((v, i) => Math.max(v, b.lev[i]!)));
  return 1 - dot(d.map((v) => v / sum), aud);
}

/**
 * How hard the options are to tell apart by ear for this listener (0–1), or null when the set tests no single
 * cue. With `answer`, only the pairs that include the answer count (one item's difficulty).
 */
export function contrastDifficulty(m: HearingModel, options: string[], answer?: string): number | null {
  const ck = contrastKeys(options);
  if (!ck) return null;
  if (ck.kind === 'count') {
    const v = ck.keys.filter((k): k is string => !!k).map((k) => m.phonemes[k]!);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  }
  let pairs: [number, number][] = [];
  for (let i = 0; i < options.length; i++)
    for (let j = i + 1; j < options.length; j++) if (ck.keys[i] && ck.keys[j] && ck.keys[i] !== ck.keys[j]) pairs.push([i, j]);
  const ai = answer === undefined ? -1 : options.indexOf(answer);
  if (ai >= 0) pairs = pairs.filter(([i, j]) => i === ai || j === ai).length ? pairs.filter(([i, j]) => i === ai || j === ai) : pairs;
  if (!pairs.length) return null;
  return pairs.reduce((s, [i, j]) => s + pairDifficulty(m, ck.keys[i]!, ck.keys[j]!), 0) / pairs.length;
}

/**
 * Prior for a learner model (listen/learner.ts may use it; this file never imports it): the chance of a correct
 * first try on one k-option item, chance + (1 − chance − lapse)·(1 − difficulty). Uncalibrated against learners —
 * treat it as a weak prior (few pseudo-trials), not a prediction. Null without a model or a single cue.
 */
export function itemPrior(m: HearingModel | null, answer: string, options: string[], lapse = 0.05): number | null {
  if (!m || options.length < 2) return null;
  const d = contrastDifficulty(m, options, answer);
  if (d === null) return null;
  const chance = 1 / options.length;
  return chance + (1 - chance - lapse) * (1 - d);
}

/**
 * The same, shaped for the learner model's `ItemPrior` slot (listen/learner.ts: a logit offset, negative = harder for
 * this learner, 0 = no information). Centred on the mean difficulty of `sets` (today's step), so it only says which
 * items are harder or easier than the rest — the learner's overall level comes from their own history, not from the
 * audiogram (no double counting of severity). `scale` logits per unit of difficulty, capped at ±`cap`. Uncalibrated
 * against learners; not wired anywhere yet (docs/03-ml/audibility-model-card.md §3). Without a model: always 0.
 */
export function hearingPrior(
  m: HearingModel | null,
  sets: readonly (readonly string[])[],
  { scale = 2, cap = 1 }: { scale?: number; cap?: number } = {},
): (answer: string, options: readonly string[]) => number {
  if (!m) return () => 0;
  const ds = sets.map((s) => contrastDifficulty(m, [...s])).filter((d): d is number => d !== null);
  if (!ds.length) return () => 0;
  const centre = ds.reduce((a, b) => a + b, 0) / ds.length;
  return (answer, options) => {
    const d = options.length < 2 ? null : contrastDifficulty(m, [...options], answer);
    return d === null ? 0 : Math.max(-cap, Math.min(cap, -scale * (d - centre)));
  };
}

/**
 * The set to emphasise within a step: the hardest one that is still partly audible, and only when the step's sets
 * really differ for this listener (spread ≥ POLICY.minSpread). Null otherwise — then nothing changes.
 */
export function emphasisFor(m: HearingModel, sets: string[][]): { set: string[]; scores: number[] } | null {
  const scores = sets.map((s) => contrastDifficulty(m, s) ?? 0);
  const lo = Math.min(...scores);
  let best = -1;
  scores.forEach((v, i) => {
    if (v - lo >= POLICY.minSpread && v <= POLICY.maxEmphasis && (best < 0 || v > scores[best]!)) best = i;
  });
  return best < 0 ? null : { set: sets[best]!, scores };
}

/** consonants and vowels (keys) that stand out as hard for this listener: ≥ POLICY.noteMargin above their own median */
export function standOut(m: HearingModel): string[] {
  const v = Object.values(m.phonemes).sort((a, b) => a - b);
  const median = v[Math.floor(v.length / 2)]!;
  return Object.entries(m.phonemes)
    .filter(([, d]) => d - median >= POLICY.noteMargin && d <= POLICY.maxEmphasis + 0.1)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
}

/**
 * Where this listener loses a phoneme's cues: the cue-weighted centre (log-frequency) of what is not audible, in the
 * sound map's bands — 'high' (≥ 3.5 kHz), 'mid', 'low' (< 900 Hz). ㅣ is 'low' by its F1 but lost at F2 with a
 * high-frequency loss, so this, not the cue's centre, picks the word for the note.
 */
export function lostBand(m: HearingModel, key: string): 'low' | 'mid' | 'high' {
  const pr = PROFILES[key]!;
  const aud = audibility(m.T, pr.lev);
  const w = pr.c.map((c, i) => c * (1 - aud[i]!));
  const sum = w.reduce((s, v) => s + v, 0) || 1;
  const hz = 2 ** (w.reduce((s, v, i) => s + v * Math.log2(F[i]!), 0) / sum);
  return hz >= 3500 ? 'high' : hz < 900 ? 'low' : 'mid';
}

const BAND_WORD = { high: '높은', mid: '중간', low: '낮은' } as const;

/**
 * One short line for the plan / sound map. Says it is the app's guess from the audiogram the learner entered.
 * `did` = what the plan changed ('emphasis' = these sounds come first and a little more often; 'none' = only
 * information, no promise). `keys` = the sounds to name (default: the ones that stand out). Null when none do.
 */
export function hearingNote(m: HearingModel, did: 'emphasis' | 'none', jamo?: string[]): string | null {
  const keys = jamo?.length ? jamo : standOut(m).slice(0, 3);
  if (!keys.length) return null;
  const labels = [...new Set(keys.map((k) => k.slice(2)))];
  const bands = new Set(keys.map((k) => lostBand(m, k)));
  // one word for the group: high (+ mid) → 높은, low (+ mid) → 낮은, only mid → 중간; high and low together → none
  const band = bands.has('high') ? (bands.has('low') ? null : 'high') : bands.has('low') ? 'low' : 'mid';
  const kind = band ? `${BAND_WORD[band]} ` : '';
  const head = `입력한 청력도로 보면 ${labels.join('·')}처럼 ${kind}소리가 잘 안 들릴 수 있어요.`;
  const tail = did === 'emphasis' ? ' 그래서 이 소리를 먼저, 조금 더 자주 넣었어요.' : '';
  const aid = m.aided ? ' 보청기를 끼면 다를 수 있어요.' : '';
  return `${head}${tail}${aid} 앱의 예상이고, 청력검사가 아니에요.`;
}
