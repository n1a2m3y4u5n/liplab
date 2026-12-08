/**
 * What a lipreader can see of a Hangul syllable: learner-facing look classes (02-learning-design §6.2) and a
 * "look key" that says when two syllables are visually the same on the lips (ㅁ/ㅂ/ㅍ, ㄱ/ㅋ/ㅎ/ㅇ, ㅅ/ㅈ/ㅊ, ㅐ/ㅔ).
 *
 * Pure and tiny on purpose: the practice log, the progress view and the deck builder all agree on one rule, and none
 * of them needs the motion engine for it. Pending speech-language pathologist review like the engine's targets.
 */

/** The seven look classes: four for the consonant you see (or don't), three for the vowel shape. */
export type LipClass = 'lips' | 'teeth' | 'tongue' | 'hidden' | 'round' | 'spread' | 'open';

export const CLASS_LABEL: Record<LipClass, string> = {
  lips: '입술이 닫히는 소리',
  teeth: '이가 보이는 소리',
  tongue: '혀끝이 보이는 소리',
  hidden: '안 보이는 소리',
  round: '둥근 입술',
  spread: '펴진 입술',
  open: '크게 벌림',
};

export const CLASS_JAMO: Record<LipClass, string> = {
  lips: 'ㅁ·ㅂ·ㅍ',
  teeth: 'ㅅ·ㅈ·ㅊ',
  tongue: 'ㄴ·ㄷ·ㅌ·ㄹ',
  hidden: 'ㄱ·ㅋ·ㅎ·ㅇ',
  round: 'ㅗ·ㅜ·ㅠ',
  spread: 'ㅣ·ㅡ·ㅔ·ㅐ',
  open: 'ㅏ·ㅓ',
};

const INITIALS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const MEDIALS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

export type Jamo = { ini: string; med: string; fin: string };

/** 가 → { ini: 'ㄱ', med: 'ㅏ', fin: '' }; null for anything that is not a precomposed syllable. */
export function jamoOf(syllable: string): Jamo | null {
  const c = syllable.charCodeAt(0) - 0xac00;
  if (!(c >= 0 && c <= 11171)) return null;
  return { ini: INITIALS[Math.floor(c / 588)]!, med: MEDIALS[Math.floor((c % 588) / 28)]!, fin: FINALS[c % 28]! };
}

const ONSET: Record<string, LipClass> = {
  ㅁ: 'lips', ㅂ: 'lips', ㅃ: 'lips', ㅍ: 'lips',
  ㅅ: 'teeth', ㅆ: 'teeth', ㅈ: 'teeth', ㅉ: 'teeth', ㅊ: 'teeth',
  ㄴ: 'tongue', ㄷ: 'tongue', ㄸ: 'tongue', ㅌ: 'tongue', ㄹ: 'tongue',
  ㄱ: 'hidden', ㄲ: 'hidden', ㅋ: 'hidden', ㅎ: 'hidden', ㅇ: 'hidden',
};
const VOWEL: Record<string, LipClass> = {
  ㅗ: 'round', ㅜ: 'round', ㅠ: 'round', ㅛ: 'round', ㅘ: 'round', ㅝ: 'round', ㅚ: 'round', ㅙ: 'round', ㅞ: 'round', ㅟ: 'round',
  ㅣ: 'spread', ㅡ: 'spread', ㅔ: 'spread', ㅐ: 'spread', ㅢ: 'spread', ㅖ: 'spread', ㅒ: 'spread',
  ㅏ: 'open', ㅓ: 'open', ㅑ: 'open', ㅕ: 'open',
};
/** Vowels that make the same mouth (Seoul speech merges ㅐ/ㅔ; ㅚ is [we]). Everything else is its own shape. */
const VOWEL_LOOK: Record<string, string> = { ㅐ: 'ㅔ', ㅒ: 'ㅖ', ㅙ: 'ㅞ', ㅚ: 'ㅞ' };
/** A final consonant shows as one of three things: lips shut (ㅁ ㅂ ㅍ), tongue up (ㄴ ㄷ ㄹ …), nothing (ㄱ ㅇ …). */
const CODA: Record<string, LipClass | ''> = {
  '': '', ㅁ: 'lips', ㅂ: 'lips', ㅍ: 'lips', ㅄ: 'lips', ㄻ: 'lips', ㄿ: 'lips',
  ㄱ: 'hidden', ㄲ: 'hidden', ㅋ: 'hidden', ㅇ: 'hidden', ㄳ: 'hidden', ㄺ: 'hidden',
};

export const onsetClass = (ini: string): LipClass => ONSET[ini] ?? 'hidden';
export const vowelClass = (med: string): LipClass => VOWEL[med] ?? 'spread';
const codaLook = (fin: string): string => (fin in CODA ? CODA[fin]! : 'tongue');

/** Visual identity of a word: two words with the same key look the same on the lips. */
export function lookKey(word: string): string {
  return [...word]
    .map((s) => {
      const j = jamoOf(s);
      return j ? `${onsetClass(j.ini)}.${VOWEL_LOOK[j.med] ?? j.med}.${codaLook(j.fin)}` : s;
    })
    .join(' ');
}

export const looksSame = (a: string, b: string) => a !== b && lookKey(a) === lookKey(b);

export type ContrastPoint = { pos: '첫소리' | '모음' | '받침' | '음절'; syl: number; jamo: string[] };

/** Where the options first differ: syllable index, position, and each option's jamo there (option order). */
export function contrastPoint(options: string[]): ContrastPoint | null {
  if (options.length < 2) return null;
  if (new Set(options.map((o) => o.length)).size > 1) return { pos: '음절', syl: 0, jamo: options.map((o) => `${o.length}음절`) };
  const n = options[0]!.length;
  for (let i = 0; i < n; i++) {
    const parts = options.map((o) => jamoOf(o[i]!));
    if (parts.some((p) => !p)) return null;
    for (const k of ['ini', 'med', 'fin'] as const) {
      const vals = parts.map((p) => p![k]);
      if (new Set(vals).size > 1) return { pos: k === 'ini' ? '첫소리' : k === 'med' ? '모음' : '받침', syl: i, jamo: vals.map((v) => v || '없음') };
    }
  }
  return null;
}

/** The look class an answer tests among its options (where they differ), e.g. 바 among 바/아/사 → 'lips'. */
export function targetClass(answer: string, options: string[]): LipClass | null {
  const cp = contrastPoint(options);
  if (!cp || cp.pos === '음절') return null;
  const j = jamoOf(answer[cp.syl] ?? '');
  if (!j) return null;
  if (cp.pos === '첫소리') return onsetClass(j.ini);
  if (cp.pos === '모음') return vowelClass(j.med);
  const c = codaLook(j.fin);
  return c === '' ? null : (c as LipClass);
}

/** Short label of what a set contrasts, for the practice log: 'ㅂ·ㅇ·ㅅ' (≤ 40 chars, the API limit). */
export function contrastLabel(options: string[]): string {
  const cp = contrastPoint(options);
  const label = cp ? [...new Set(cp.jamo)].join('·') : options.join('·');
  return label.slice(0, 40);
}
