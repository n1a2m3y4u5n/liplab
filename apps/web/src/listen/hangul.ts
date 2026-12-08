import type { Band } from '../components/Doka';
import { PHONEMES, bandOf } from '../data/phonemes';

/**
 * Hangul helpers for the listening units: split syllables into jamo, find where two words differ, and tell when two
 * spellings sound the same in isolation (so they never sit side by side as options).
 */
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

export type Part = 'cho' | 'jung' | 'jong';
export type Jamo = { cho: string; jung: string; jong: string };

export const isSyllable = (ch: string) => {
  const c = ch.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3;
};

export function jamo(syl: string): Jamo | null {
  if (!isSyllable(syl)) return null;
  const n = syl.charCodeAt(0) - 0xac00;
  return { cho: CHO[Math.floor(n / 588)], jung: JUNG[Math.floor((n % 588) / 28)], jong: JONG[n % 28] };
}

/** Hangul syllables only: spaces and punctuation dropped (the unit the clip timing `syl` counts). */
export const syllables = (text: string): string[] => [...text].filter(isSyllable);

/** Where two same-length words differ, jamo by jamo. */
export function diffs(a: string, b: string): { at: number; part: Part; a: string; b: string }[] | null {
  const sa = syllables(a);
  const sb = syllables(b);
  if (sa.length !== sb.length || !sa.length) return null;
  const out: { at: number; part: Part; a: string; b: string }[] = [];
  sa.forEach((s, i) => {
    const x = jamo(s)!;
    const y = jamo(sb[i])!;
    for (const part of ['cho', 'jung', 'jong'] as const) if (x[part] !== y[part]) out.push({ at: i, part, a: x[part], b: y[part] });
  });
  return out;
}

/** How many jamo apart two words are (Infinity when the lengths differ). 1 = a minimal pair. */
export const distance = (a: string, b: string) => diffs(a, b)?.length ?? Infinity;

// A final consonant said alone is one of seven sounds (ㄱ ㄴ ㄷ ㄹ ㅁ ㅂ ㅇ): 입·잎, 박·밖, 낫·낮·낯 sound the same.
const CODA: Record<string, string> = {
  ㄲ: 'ㄱ', ㅋ: 'ㄱ', ㄳ: 'ㄱ', ㄺ: 'ㄱ',
  ㅅ: 'ㄷ', ㅆ: 'ㄷ', ㅈ: 'ㄷ', ㅊ: 'ㄷ', ㅌ: 'ㄷ', ㅎ: 'ㄷ',
  ㅍ: 'ㅂ', ㅄ: 'ㅂ', ㄿ: 'ㅂ',
  ㄵ: 'ㄴ', ㄶ: 'ㄴ',
  ㄼ: 'ㄹ', ㄽ: 'ㄹ', ㄾ: 'ㄹ', ㅀ: 'ㄹ',
  ㄻ: 'ㅁ',
};
// ㅐ and ㅔ (and ㅒ·ㅖ) have merged for most speakers (07 §3.1): never offer 배 against 베.
const VOWEL: Record<string, string> = { ㅔ: 'ㅐ', ㅖ: 'ㅒ', ㅙ: 'ㅞ', ㅚ: 'ㅞ' };

/** A spelling-independent key: two words with the same key sound alike in isolation (word-final codas neutralise). */
export function soundKey(word: string): string {
  const s = syllables(word);
  return s
    .map((ch, i) => {
      const j = jamo(ch)!;
      const last = i === s.length - 1;
      const next = s[i + 1] ? jamo(s[i + 1]) : null;
      // a coda before a vowel-initial syllable carries over (liaison), so only neutralise when it stays a coda
      const stays = last || !next || next.cho !== 'ㅇ';
      const jong = stays ? (CODA[j.jong] ?? j.jong) : j.jong;
      return `${j.cho}${VOWEL[j.jung] ?? j.jung}${jong}`;
    })
    .join('|');
}

export const soundsSame = (a: string, b: string) => a !== b && soundKey(a) === soundKey(b);

const PART_NAME: Record<Part, string> = { cho: '첫소리', jung: '모음', jong: '받침' };
/** 'ㄷ' for '달' vs '딸' at the first sound: the label the feedback shows ('첫소리 ㄸ · ㄷ'). */
export function contrastOf(answer: string, other: string): { at: number; part: Part; name: string; answer: string; other: string } | null {
  const d = diffs(answer, other);
  if (!d || d.length !== 1) return null;
  const [x] = d;
  return { at: x.at, part: x.part, name: PART_NAME[x.part], answer: x.a || '받침 없음', other: x.b || '받침 없음' };
}

const BASE: Record<string, string> = {
  ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ',
  ㅑ: 'ㅏ', ㅘ: 'ㅏ', ㅕ: 'ㅓ', ㅝ: 'ㅓ', ㅛ: 'ㅗ', ㅠ: 'ㅜ',
  ㅐ: 'ㅣ', ㅔ: 'ㅣ', ㅒ: 'ㅣ', ㅖ: 'ㅣ', ㅙ: 'ㅣ', ㅚ: 'ㅣ', ㅞ: 'ㅣ', ㅟ: 'ㅣ', ㅢ: 'ㅣ',
};
/** The speech-banana band a sound sits in, for colouring the sound that differed (coral/saffron/iris). */
export function bandOfJamo(j: string): Band | null {
  const p = PHONEMES.find((x) => x.label === (BASE[j] ?? j));
  return p ? bandOf(p.hz) : null;
}
