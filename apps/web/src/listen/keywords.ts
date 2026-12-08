import type { SentenceItem } from './bank';
import { syllables } from './hangul';
import { shuffle } from './rand';

/**
 * L5 phrases, sentences and questions, scored by keywords (핵심어): what the learner needs to catch to act on what was
 * said. Each option says which word it has in each keyword slot, so a pick that got one of two keywords right shows
 * as "핵심어 2개 중 1개" instead of a flat miss.
 */
const PUNCT = /[?.!,]/g;
export const tokens = (text: string) => text.split(/\s+/).filter(Boolean);

/** Where a keyword sits: whole tokens [from, to) and Hangul syllables [from, to) (the clip's `syl` timing index). */
export type Span = { tok: [number, number]; syl: [number, number] };

export function findKey(text: string, word: string): Span | null {
  const toks = tokens(text).map((t) => t.replace(PUNCT, ''));
  const parts = word.split(/\s+/);
  for (let i = 0; i + parts.length <= toks.length; i++) {
    const hit = parts.every((p, k) => (k < parts.length - 1 ? toks[i + k] === p : toks[i + k].startsWith(p)));
    if (!hit) continue;
    const count = (xs: string[]) => xs.reduce((n, t) => n + syllables(t).length, 0);
    const from = count(toks.slice(0, i));
    return { tok: [i, i + parts.length], syl: [from, from + count(toks.slice(i, i + parts.length))] };
  }
  return null;
}

/** The text with one keyword swapped: '따뜻한 물 한 잔 주세요' → '차가운 물 한 잔 주세요'. */
export function swapKey(text: string, word: string, alt: string): string {
  const span = findKey(text, word);
  if (!span) return text;
  const toks = tokens(text);
  const [i, j] = span.tok;
  const last = toks[j - 1];
  const parts = word.split(/\s+/);
  const tail = last.slice(parts[parts.length - 1].length); // particle or ending after the key ('에', '?')
  return [...toks.slice(0, i), `${alt}${tail}`, ...toks.slice(j)].join(' ');
}

export type SentenceOption = { text: string; heard: string[] };
export type SentenceChoice = { options: SentenceOption[]; answer: number };

/**
 * Options for one item. Phrases and sentences: the said text plus versions with one keyword swapped, every keyword
 * swapped at least once when there's room, then a version with two swapped. Questions: the replies, one of which fits.
 */
export function sentenceOptions(item: SentenceItem, r: () => number, n = 4): SentenceChoice {
  const said = item.keys.map((k) => k.word);
  if (item.step === 'question' && item.replies?.length) {
    const opts = shuffle(item.replies.map((x) => ({ text: x.text, heard: x.says })), r).slice(0, n);
    return { options: opts, answer: opts.findIndex((o) => same(o.heard, said)) };
  }
  const singles: SentenceOption[][] = item.keys.map((k, slot) =>
    k.alt.map((a) => ({ text: swapKey(item.text, k.word, a), heard: said.map((w, s) => (s === slot ? a : w)) })),
  );
  const picked: SentenceOption[] = [];
  // round-robin over slots so each keyword is tested
  for (let round = 0; picked.length < n - 1 && singles.some((xs) => xs.length > round); round++) {
    for (const xs of singles) if (xs[round] && picked.length < n - 1) picked.push(xs[round]);
  }
  if (picked.length < n - 1 && item.keys.length >= 2) {
    const both = { text: swapKey(swapKey(item.text, item.keys[0].word, item.keys[0].alt[0]), item.keys[1].word, item.keys[1].alt[0]), heard: said.map((w, s) => (s === 0 ? item.keys[0].alt[0] : s === 1 ? item.keys[1].alt[0] : w)) };
    picked.push(both);
  }
  const opts = shuffle([{ text: item.text, heard: said }, ...picked], r);
  return { options: opts, answer: opts.findIndex((o) => same(o.heard, said)) };
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export type SlotScore = { word: string; heard: string; ok: boolean };
export type KeyScore = { slots: SlotScore[]; hit: number; total: number; all: boolean };

/** Keyword by keyword: which ones the learner caught. */
export function keyScore(said: string[], heard: string[]): KeyScore {
  const slots = said.map((word, i) => ({ word, heard: heard[i] ?? '', ok: heard[i] === word }));
  const hit = slots.filter((s) => s.ok).length;
  return { slots, hit, total: slots.length, all: hit === slots.length };
}

/** The keyword as it goes into the practice log (spaces dropped: '몇 시' → '몇시'); null if it doesn't fit the log. */
export function logWord(w: string): string | null {
  const x = w.replace(/\s+/g, '');
  return /^[가-힣]{1,4}$/.test(x) ? x : null;
}

/** A text cut into plain runs and keyword runs, for showing the said sentence with its keywords marked. */
export function segments(text: string, words: string[]): { text: string; key: number | null }[] {
  const toks = tokens(text);
  const owner = new Array<number | null>(toks.length).fill(null);
  words.forEach((w, k) => {
    const s = findKey(text, w);
    if (s) for (let i = s.tok[0]; i < s.tok[1]; i++) owner[i] = k;
  });
  const runs: { text: string; key: number | null }[] = [];
  toks.forEach((t, i) => {
    const prev = runs[runs.length - 1];
    if (prev && prev.key === owner[i]) prev.text += ` ${t}`;
    else runs.push({ text: t, key: owner[i] });
  });
  // the space between two runs goes to the plain one, so a marked keyword never underlines a space
  const out: { text: string; key: number | null }[] = [];
  runs.forEach((run, i) => {
    if (i === 0) return out.push({ ...run });
    const prev = out[out.length - 1];
    if (prev.key === null) prev.text += ' ';
    else if (run.key === null) return out.push({ text: ` ${run.text}`, key: null });
    else out.push({ text: ' ', key: null });
    out.push({ ...run });
  });
  return out;
}
