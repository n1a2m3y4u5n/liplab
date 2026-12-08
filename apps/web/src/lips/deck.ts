import type { Voice } from '../state/practice';
import { LIP_CONTENT, type LessonId } from './content';
import { contrastLabel, looksSame } from './visemes';

/**
 * One lipreading practice deck: visibly different look classes first, then the lesson's own contrasts, then a
 * context item. Seeded, so a reload mid-practice rebuilds the same deck.
 */
export type LipItem = {
  key: string;
  answer: string;
  /** display order */
  options: string[];
  stage: 'between' | 'within' | 'context';
  /** another option looks exactly like the answer on the lips: a teaching moment, never scored */
  lookAlike: boolean;
  /** a short meaning cue that settles what the lips cannot */
  cue?: string;
  /** what the options contrast, for the log ('ㅂ·ㅇ·ㅅ') */
  contrast: string;
  /** the paired recorded voice (used when sound is on and that clip exists) */
  voice: Voice;
  /** a missed item shown again later, with the same options */
  retest?: boolean;
};

export const VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2', 'm3'];

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: readonly T[], r: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export const DECK_SIZE = 8;

export function buildLipDeck(lesson: LessonId, seed: number, size = DECK_SIZE): LipItem[] {
  const content = LIP_CONTENT[lesson];
  const r = mulberry32(seed);
  const ctx = content.practice.context ?? [];
  const within = shuffle(content.practice.within, r);
  const between = shuffle(content.practice.between, r).slice(0, Math.max(0, size - within.length - ctx.length));
  const items: LipItem[] = [];
  const make = (stage: LipItem['stage'], set: string[], answer: string, cue?: string) => {
    const options = shuffle(set, r);
    items.push({
      key: `${lesson}-${items.length}`,
      answer,
      options,
      stage,
      lookAlike: options.some((o) => looksSame(o, answer)),
      cue,
      contrast: contrastLabel(options),
      voice: VOICES[Math.floor(r() * VOICES.length)]!,
    });
  };
  for (const set of between) make('between', set, set[Math.floor(r() * set.length)]!);
  for (const set of within) make('within', set, set[Math.floor(r() * set.length)]!);
  for (const c of ctx) make('context', c.options, c.answer, c.cue);
  return items.slice(0, Math.max(size, 2));
}

/** A scored miss comes back once, two items later (or last), with the options reshuffled. */
export function requeue(deck: LipItem[], index: number, seed: number): LipItem[] {
  const item = deck[index]!;
  if (item.retest || item.lookAlike) return deck;
  const r = mulberry32(seed ^ (index * 2654435761));
  const again: LipItem = { ...item, key: `${item.key}r`, retest: true, options: shuffle(item.options, r) };
  const at = Math.min(deck.length, index + 3);
  return [...deck.slice(0, at), again, ...deck.slice(at)];
}

export const deckSeed = (lesson: string, now: number) => {
  let h = Math.floor(now / 60_000) >>> 0;
  for (const ch of lesson) h = Math.imul(h ^ ch.charCodeAt(0), 2654435761) >>> 0;
  return h;
};
