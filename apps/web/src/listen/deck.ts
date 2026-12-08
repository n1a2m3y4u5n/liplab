import type { Voice } from '../state/practice';
import { itemsFor, spoken, type Item, type StepId, type UnitId } from './bank';
import { sentenceOptions, type SentenceChoice } from './keywords';
import { numberOptions, type NumberChoice } from './numbers';
import { hash, rng, shuffle } from './rand';
import { wordOptions, type WordOptions } from './words';

/**
 * One practice deck for a unit step: recent misses first in line, then items not heard yet, then the rest, cut to the
 * deck size and shuffled (seeded, so a reload rebuilds the same deck). Voices rotate so the same word comes from
 * different speakers across the deck. A missed item comes back three cards later in another voice, with the same
 * options, so the second try is about hearing, not about a new set of choices.
 */
export const PRACTICE_VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2'];
export const DECK_SIZE: Record<UnitId, number> = { L4: 12, L5: 10, L7: 10 };

export type Choice = ({ kind: 'word' } & WordOptions) | ({ kind: 'sentence' } & SentenceChoice) | ({ kind: 'number' } & NumberChoice);
export type Card = { key: string; item: Item; voice: Voice; choice: Choice; retest?: boolean };

/** What the log says about each item, for ordering (state/units `itemHistory`). */
export type Seen = { n: number; lastAt: number; lastOk: boolean };

export type DeckOpts = {
  unit: UnitId;
  step: StepId;
  topic?: string | null;
  seed: number;
  /** recorded voices for a text (practice voices only) */
  voicesOf: (text: string) => Voice[];
  history?: Map<string, Seen>;
  size?: number;
};

/** Items in this step (and topic) that have at least one recording. */
export function playable(unit: UnitId, step: StepId, voicesOf: (t: string) => Voice[], topic?: string | null): Item[] {
  return itemsFor(unit, step).filter((it) => (!topic || it.topic === topic) && voicesOf(spoken(it)).length > 0);
}

export function choiceFor(item: Item, r: () => number, canHear?: (w: string) => boolean): Choice {
  if (item.kind === 'word') return { kind: 'word', ...wordOptions(item, r, canHear) };
  if (item.kind === 'sentence') return { kind: 'sentence', ...sentenceOptions(item, r) };
  return { kind: 'number', ...numberOptions(item, r) };
}

export function buildDeck(o: DeckOpts): Card[] {
  const r = rng(o.seed);
  const pool = playable(o.unit, o.step, o.voicesOf, o.topic);
  const h = o.history ?? new Map<string, Seen>();
  const size = Math.min(o.size ?? DECK_SIZE[o.unit], pool.length);
  const missed = shuffle(pool.filter((it) => h.get(it.id) && !h.get(it.id)!.lastOk), r);
  const fresh = shuffle(pool.filter((it) => !h.get(it.id)), r);
  const rest = pool.filter((it) => h.get(it.id)?.lastOk).sort((a, b) => h.get(a.id)!.lastAt - h.get(b.id)!.lastAt);
  // at most a third of the deck is yesterday's misses; the rest is new or longest unheard
  const first = missed.slice(0, Math.ceil(size / 3));
  const chosen = [...first, ...fresh, ...missed.slice(first.length), ...rest].slice(0, size);
  const canHear = (w: string) => o.voicesOf(w).length > 0;
  return shuffle(chosen, r).map((item, i) => {
    const vs = o.voicesOf(spoken(item));
    const voice = pickVoice(vs, i + (o.seed % 4));
    return { key: item.id, item, voice, choice: choiceFor(item, rng(o.seed ^ hash(item.id)), canHear) };
  });
}

/** The i-th voice of the rotation f1 → m1 → f2 → m2 that this text has (any recorded one otherwise). */
export function pickVoice(have: Voice[], i: number): Voice {
  for (let k = 0; k < PRACTICE_VOICES.length; k++) {
    const v = PRACTICE_VOICES[(i + k) % PRACTICE_VOICES.length];
    if (have.includes(v)) return v;
  }
  return have[0] ?? 'f1';
}

/** A missed card comes back three cards later (or last), in another voice when there is one. Once only. */
export function requeue(deck: Card[], index: number, voicesOf: (t: string) => Voice[]): Card[] {
  const card = deck[index];
  if (!card || card.retest || deck.some((c) => c.key === `${card.key}:again`)) return deck;
  const others = voicesOf(spoken(card.item)).filter((v) => v !== card.voice);
  const again: Card = { ...card, key: `${card.key}:again`, retest: true, voice: others.length ? pickVoice(others, index) : card.voice };
  const at = Math.min(deck.length, index + 3);
  return [...deck.slice(0, at), again, ...deck.slice(at)];
}

export const deckSeed = (unit: UnitId, step: StepId, startedAt: number) => hash(`${unit}:${step}:${startedAt}`);
