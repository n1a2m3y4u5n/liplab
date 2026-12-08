/**
 * Hangul → pronounced jamo (a small rule-based G2P for lip motion).
 *
 * APPLIED (within a word; a space, comma or sentence mark is a boundary):
 *  1. ㅎ codas (ㅎ ㄶ ㅀ): + ㄱㄷㅈ → ㅋㅌㅊ (놓고→노코); + vowel → ㅎ deleted (좋아→조아, 많이→마니);
 *     + ㅅ → ㅆ (좋소→조쏘); + ㄴ → ㄴ (놓는→논는).
 *  2. Aspiration: coda ㄱㄷㅂㅈ (incl. ㄺ ㄼ ㄵ) + ㅎ → ㅋㅌㅍㅊ (축하→추카, 입학→이팍, 앉히다→안치다).
 *  3. Liaison 연음: a coda moves to a following vowel-initial syllable (음악→으막); for double codas only the second
 *     consonant moves (읽어→일거, 값이→갑씨); ㅇ never moves. Palatalisation: ㄷ/ㅌ + 이 → 지/치 (굳이→구지, 같이→가치),
 *     ㄷ + 히 → 치 (닫히다→다치다).
 *  4. Coda neutralisation to the seven representatives ㄱㄴㄷㄹㅁㅂㅇ (부엌→부억, 옷→옫, 앞→압; ㄳ→ㄱ ㄵ→ㄴ ㄺ→ㄱ ㄻ→ㅁ
 *     ㄼ ㄽ ㄾ ㅀ→ㄹ ㄿ ㅄ→ㅂ).
 *  5. Tensification after an obstruent coda: ㄱㄷㅂ + ㄱㄷㅂㅅㅈ → ㄲㄸㅃㅆㅉ (학교→학꾜, 입버릇→입뻐릇).
 *  6. Nasalisation: ㄱㄷㅂ + ㄴㅁ → ㅇㄴㅁ (합니다→함니다, 국물→궁물); ㄹ after ㅁㅇ → ㄴ (종로→종노); ㄱㅂ + ㄹ → ㅇㅁ + ㄴ
 *     (국립→궁닙).
 *  7. Lateralisation: ㄴ+ㄹ, ㄹ+ㄴ → ㄹ+ㄹ (신라→실라, 설날→설랄).
 *  8. Vowels: ㅢ after a consonant → ㅣ (희망→히망); ㅈㅉㅊ + j-diphthong → plain vowel (져→저); ㅖ after a consonant
 *     other than ㄹ → ㅔ (계→게); ㅐ and ㅔ share one viseme.
 *
 * NOT APPLIED (yet): ㄴ-insertion (솜이불→솜니불), 사이시옷 and other lexical tensification (할 것을, 문법), ㅎ weakening
 * between sonorants in casual speech (전화→저놔, kept because 또박또박 is the default style), particle 의→에, word-specific
 * exceptions (밟다, 넓죽하다, ㄺ before ㄱ → ㄹ, 의견란→의견난), liaison across a space, vowel length, prosodic phrasing
 * beyond spaces and punctuation, numbers and Latin letters (ignored). A lone consonant jamo is read as consonant + ㅡ (ㅍ → 프)
 * and a lone vowel jamo as that vowel, so jamo can be typed directly.
 */
import type { PhoneClass, Role } from './types.ts';

export const ONSETS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'] as const;
export const VOWELS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'] as const;
export const CODAS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'] as const;

const SBASE = 0xac00;
const SLAST = 0xd7a3;

/** Glide + nucleus of each vowel letter. ㅚ is [we], ㅟ [wi], ㅢ [ɰi]. */
export const VOWEL_PARTS: Record<string, [glide: 'j' | 'w' | 'ɰ' | null, nucleus: string]> = {
  'ㅏ': [null, 'ㅏ'], 'ㅐ': [null, 'ㅐ'], 'ㅑ': ['j', 'ㅏ'], 'ㅒ': ['j', 'ㅐ'], 'ㅓ': [null, 'ㅓ'], 'ㅔ': [null, 'ㅔ'],
  'ㅕ': ['j', 'ㅓ'], 'ㅖ': ['j', 'ㅔ'], 'ㅗ': [null, 'ㅗ'], 'ㅘ': ['w', 'ㅏ'], 'ㅙ': ['w', 'ㅐ'], 'ㅚ': ['w', 'ㅔ'],
  'ㅛ': ['j', 'ㅗ'], 'ㅜ': [null, 'ㅜ'], 'ㅝ': ['w', 'ㅓ'], 'ㅞ': ['w', 'ㅔ'], 'ㅟ': ['w', 'ㅣ'], 'ㅠ': ['j', 'ㅜ'],
  'ㅡ': [null, 'ㅡ'], 'ㅢ': ['ɰ', 'ㅣ'], 'ㅣ': [null, 'ㅣ'],
};

export const CONSONANT_CLASS: Record<string, PhoneClass> = {
  'ㅁ': 'bilabial', 'ㅂ': 'bilabial', 'ㅃ': 'bilabial', 'ㅍ': 'bilabial',
  'ㄴ': 'alveolar', 'ㄷ': 'alveolar', 'ㄸ': 'alveolar', 'ㅌ': 'alveolar',
  'ㅅ': 'sibilant', 'ㅆ': 'sibilant',
  'ㅈ': 'affricate', 'ㅉ': 'affricate', 'ㅊ': 'affricate',
  'ㄹ': 'liquid',
  'ㄱ': 'velar', 'ㄲ': 'velar', 'ㅋ': 'velar', 'ㅇ': 'velar',
  'ㅎ': 'glottal',
};
/** Aspirated onsets get a separate release segment (ㅍ: lips part, breath, vowel arrives late). */
export const ASPIRATED = new Set(['ㅍ', 'ㅌ', 'ㅋ', 'ㅊ']);

export interface Syllable {
  /** written syllable */
  text: string;
  onset: string | null;
  vowel: string;
  coda: string | null;
  word: number;
}

export type Boundary = 'space' | 'comma' | 'stop' | 'question';
export type Token = { kind: 'syl'; syl: Syllable } | { kind: 'boundary'; boundary: Boundary };

export function isHangulSyllable(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0;
  return c >= SBASE && c <= SLAST;
}

export function decompose(ch: string): { onset: string | null; vowel: string; coda: string | null } | null {
  const c = (ch.codePointAt(0) ?? 0) - SBASE;
  if (c < 0 || c > SLAST - SBASE) return null;
  const l = Math.floor(c / 588);
  const v = Math.floor((c % 588) / 28);
  const t = c % 28;
  const onset = ONSETS[l] as string;
  return { onset: onset === 'ㅇ' ? null : onset, vowel: VOWELS[v] as string, coda: t ? (CODAS[t] as string) : null };
}

/** Compose a syllable from jamo (null onset = ㅇ). Returns '' when the pieces cannot form a syllable. */
export function compose(onset: string | null, vowel: string, coda: string | null): string {
  const l = ONSETS.indexOf((onset ?? 'ㅇ') as (typeof ONSETS)[number]);
  const v = VOWELS.indexOf(vowel as (typeof VOWELS)[number]);
  const t = coda ? CODAS.indexOf(coda as (typeof CODAS)[number]) : 0;
  if (l < 0 || v < 0 || t < 0) return '';
  return String.fromCodePoint(SBASE + (l * 21 + v) * 28 + t);
}

/** Split text into syllables and boundaries. */
export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let word = 0;
  let inWord = false;
  const boundary = (b: Boundary) => {
    const last = out[out.length - 1];
    if (!last) return; // leading boundaries mean nothing
    if (last.kind === 'boundary') {
      const rank = (x: Boundary) => (x === 'space' ? 0 : x === 'comma' ? 1 : 2);
      if (rank(b) > rank(last.boundary) || b === 'question') last.boundary = b;
    } else out.push({ kind: 'boundary', boundary: b });
    if (inWord) word++;
    inWord = false;
  };
  for (const ch of text.normalize('NFC')) {
    const d = decompose(ch);
    if (d) {
      out.push({ kind: 'syl', syl: { text: ch, ...d, word } });
      inWord = true;
      continue;
    }
    if (VOWELS.includes(ch as (typeof VOWELS)[number])) {
      out.push({ kind: 'syl', syl: { text: ch, onset: null, vowel: ch, coda: null, word } });
      inWord = true;
    } else if (ONSETS.includes(ch as (typeof ONSETS)[number])) {
      out.push({ kind: 'syl', syl: { text: ch, onset: ch === 'ㅇ' ? null : ch, vowel: 'ㅡ', coda: null, word } });
      inWord = true;
    } else if (/\s/.test(ch)) boundary('space');
    else if (/[,·、;:]/.test(ch)) boundary('comma');
    else if (ch === '?') boundary('question');
    else if (/[.!。…]/.test(ch)) boundary('stop');
  }
  // trailing boundaries carry no pause; a final '?' is kept so the brow layer can raise the brows at the end
  while (out.length) {
    const last = out[out.length - 1]!;
    if (last.kind !== 'boundary' || last.boundary === 'question') break;
    out.pop();
  }
  return out;
}

const DOUBLE_CODA: Record<string, [string, string]> = {
  'ㄳ': ['ㄱ', 'ㅅ'], 'ㄵ': ['ㄴ', 'ㅈ'], 'ㄶ': ['ㄴ', 'ㅎ'], 'ㄺ': ['ㄹ', 'ㄱ'], 'ㄻ': ['ㄹ', 'ㅁ'], 'ㄼ': ['ㄹ', 'ㅂ'],
  'ㄽ': ['ㄹ', 'ㅅ'], 'ㄾ': ['ㄹ', 'ㅌ'], 'ㄿ': ['ㄹ', 'ㅍ'], 'ㅀ': ['ㄹ', 'ㅎ'], 'ㅄ': ['ㅂ', 'ㅅ'],
};
const NEUTRAL: Record<string, string> = {
  'ㄱ': 'ㄱ', 'ㄲ': 'ㄱ', 'ㅋ': 'ㄱ', 'ㄳ': 'ㄱ', 'ㄺ': 'ㄱ',
  'ㄴ': 'ㄴ', 'ㄵ': 'ㄴ', 'ㄶ': 'ㄴ',
  'ㄷ': 'ㄷ', 'ㅅ': 'ㄷ', 'ㅆ': 'ㄷ', 'ㅈ': 'ㄷ', 'ㅊ': 'ㄷ', 'ㅌ': 'ㄷ', 'ㅎ': 'ㄷ',
  'ㄹ': 'ㄹ', 'ㄼ': 'ㄹ', 'ㄽ': 'ㄹ', 'ㄾ': 'ㄹ', 'ㅀ': 'ㄹ',
  'ㅁ': 'ㅁ', 'ㄻ': 'ㅁ',
  'ㅂ': 'ㅂ', 'ㅍ': 'ㅂ', 'ㄿ': 'ㅂ', 'ㅄ': 'ㅂ',
  'ㅇ': 'ㅇ',
};
const ASPIRATE: Record<string, string> = { 'ㄱ': 'ㅋ', 'ㄷ': 'ㅌ', 'ㅂ': 'ㅍ', 'ㅈ': 'ㅊ' };
const TENSE: Record<string, string> = { 'ㄱ': 'ㄲ', 'ㄷ': 'ㄸ', 'ㅂ': 'ㅃ', 'ㅅ': 'ㅆ', 'ㅈ': 'ㅉ' };
const NASAL: Record<string, string> = { 'ㄱ': 'ㅇ', 'ㄷ': 'ㄴ', 'ㅂ': 'ㅁ' };
const OBSTRUENT_CODA = new Set(['ㄱ', 'ㄷ', 'ㅂ']);
const J_DIPH: Record<string, string> = { 'ㅑ': 'ㅏ', 'ㅕ': 'ㅓ', 'ㅛ': 'ㅗ', 'ㅠ': 'ㅜ', 'ㅒ': 'ㅐ', 'ㅖ': 'ㅔ' };

/** Apply the pronunciation rules (header) to the syllables of one word, in place. */
function pronounceWord(w: Syllable[]): void {
  for (let i = 0; i < w.length; i++) {
    const s = w[i]!;
    const nx = w[i + 1];
    if (s.coda && nx) {
      // 1. ㅎ codas
      if (s.coda === 'ㅎ' || s.coda === 'ㄶ' || s.coda === 'ㅀ') {
        const base = s.coda === 'ㄶ' ? 'ㄴ' : s.coda === 'ㅀ' ? 'ㄹ' : null;
        const o = nx.onset;
        if (o === 'ㄱ' || o === 'ㄷ' || o === 'ㅈ') nx.onset = ASPIRATE[o]!;
        else if (o === 'ㅅ') nx.onset = 'ㅆ';
        else if (o === 'ㄴ' && !base) s.coda = 'ㄴ';
        if (!(o === 'ㄴ' && !base)) s.coda = base;
      }
      // 2. obstruent coda + ㅎ → aspirated onset
      if (s.coda && nx.onset === 'ㅎ') {
        const parts = DOUBLE_CODA[s.coda];
        const last = parts ? parts[1] : s.coda;
        const keep = parts ? parts[0] : null;
        const rep = last === 'ㅈ' || last === 'ㅊ' ? 'ㅈ' : NEUTRAL[last];
        if (rep && ASPIRATE[rep]) {
          let asp = ASPIRATE[rep]!;
          if (asp === 'ㅌ' && nx.vowel === 'ㅣ') asp = 'ㅊ'; // 닫히다 → 다치다
          nx.onset = asp;
          s.coda = keep;
        }
      }
      // 3. liaison
      if (s.coda && nx.onset === null && s.coda !== 'ㅇ') {
        const parts = DOUBLE_CODA[s.coda];
        let moved = parts ? parts[1] : s.coda;
        s.coda = parts ? parts[0] : null;
        if (nx.vowel === 'ㅣ' && (moved === 'ㄷ' || moved === 'ㅌ')) moved = moved === 'ㄷ' ? 'ㅈ' : 'ㅊ';
        if (moved === 'ㅅ' && s.coda && OBSTRUENT_CODA.has(NEUTRAL[s.coda] ?? '')) moved = 'ㅆ'; // 값이 → 갑씨
        nx.onset = moved;
      }
    }
    // 4. neutralisation (all remaining codas, also word-final)
    if (s.coda) s.coda = NEUTRAL[s.coda] ?? s.coda;
    // 5–7. assimilation across the boundary
    if (s.coda && nx && nx.onset) {
      const c = s.coda;
      if (OBSTRUENT_CODA.has(c) && TENSE[nx.onset]) nx.onset = TENSE[nx.onset]!;
      if (nx.onset === 'ㄹ' && (c === 'ㅁ' || c === 'ㅇ' || c === 'ㄱ' || c === 'ㅂ')) nx.onset = 'ㄴ';
      if (OBSTRUENT_CODA.has(c) && (nx.onset === 'ㄴ' || nx.onset === 'ㅁ')) s.coda = NASAL[c]!;
      if (c === 'ㄴ' && nx.onset === 'ㄹ') s.coda = 'ㄹ';
      else if (c === 'ㄹ' && nx.onset === 'ㄴ') nx.onset = 'ㄹ';
    }
  }
  // 8. vowels (after consonant changes, so 같이 → 가치 keeps ㅣ)
  for (const s of w) {
    if (s.vowel === 'ㅢ' && s.onset) s.vowel = 'ㅣ';
    if ((s.onset === 'ㅈ' || s.onset === 'ㅉ' || s.onset === 'ㅊ') && J_DIPH[s.vowel]) s.vowel = J_DIPH[s.vowel]!;
    if (s.vowel === 'ㅖ' && s.onset && s.onset !== 'ㄹ') s.vowel = 'ㅔ';
  }
}

export interface PronSyllable extends Syllable {
  /** pronounced onset/vowel/coda after the rules */
  pOnset: string | null;
  pVowel: string;
  pCoda: string | null;
  pron: string;
}

export interface Phone {
  sym: string;
  cls: PhoneClass;
  role: Role;
  syl: number;
  /** for pauses: what kind of boundary */
  boundary?: Boundary;
  /** first onset of a word that follows a pause (gets a longer closure) */
  initial?: boolean;
  /** last syllable before a comma/stop/end */
  phraseFinal?: boolean;
}

export interface G2P {
  syllables: PronSyllable[];
  phones: Phone[];
  question: boolean;
}

/** Text → pronounced syllables and a phone list (onset, glide, nucleus, coda; pauses at boundaries). */
export function g2p(text: string): G2P {
  const tokens = tokenize(text);
  const syllables: PronSyllable[] = [];
  const boundaries = new Map<number, Boundary>(); // after syllable index
  let question = false;
  for (const tk of tokens) {
    if (tk.kind === 'syl') {
      const s = tk.syl;
      syllables.push({ ...s, pOnset: s.onset, pVowel: s.vowel, pCoda: s.coda, pron: s.text });
    } else if (syllables.length) {
      boundaries.set(syllables.length - 1, tk.boundary);
      if (tk.boundary === 'question') question = true;
    }
  }
  // pronounce word by word on working copies
  let i = 0;
  while (i < syllables.length) {
    let j = i;
    while (j + 1 < syllables.length && syllables[j + 1]!.word === syllables[i]!.word) j++;
    const work: Syllable[] = syllables.slice(i, j + 1).map((s) => ({ text: s.text, onset: s.onset, vowel: s.vowel, coda: s.coda, word: s.word }));
    pronounceWord(work);
    work.forEach((w, k) => {
      const s = syllables[i + k]!;
      s.pOnset = w.onset;
      s.pVowel = w.vowel;
      s.pCoda = w.coda;
      s.pron = compose(w.onset, w.vowel, w.coda) || s.text;
    });
    i = j + 1;
  }
  const phones: Phone[] = [];
  let afterPause = true;
  syllables.forEach((s, k) => {
    const b = boundaries.get(k);
    const phraseFinal = k === syllables.length - 1 || (b !== undefined && b !== 'space');
    if (s.pOnset) {
      phones.push({ sym: s.pOnset, cls: CONSONANT_CLASS[s.pOnset] ?? 'velar', role: 'onset', syl: k, initial: afterPause });
    }
    const [glide, nucleus] = VOWEL_PARTS[s.pVowel] ?? [null, s.pVowel];
    if (glide) phones.push({ sym: glide, cls: 'glide', role: 'glide', syl: k });
    phones.push({ sym: nucleus, cls: 'vowel', role: 'nucleus', syl: k, phraseFinal });
    if (s.pCoda) phones.push({ sym: s.pCoda, cls: CONSONANT_CLASS[s.pCoda] ?? 'velar', role: 'coda', syl: k, phraseFinal });
    afterPause = false;
    if (b !== undefined && k < syllables.length - 1) {
      phones.push({ sym: '_', cls: b === 'space' ? 'pause' : 'longpause', role: 'pause', syl: -1, boundary: b });
      afterPause = true;
    }
  });
  return { syllables, phones, question };
}

/** Display jamo for a syllable's pronounced form (glide + nucleus shown as the written diphthong). */
export function pronJamo(s: { pOnset: string | null; pVowel: string; pCoda: string | null }): string[] {
  const out: string[] = [];
  if (s.pOnset) out.push(s.pOnset);
  out.push(s.pVowel);
  if (s.pCoda) out.push(s.pCoda);
  return out;
}
