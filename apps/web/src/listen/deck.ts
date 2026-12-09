import { hearingPrior, type HearingModel } from '../hearing/audibility';
import type { SessionLog, Voice } from '../state/practice';
import { isSynth, itemsFor, textOf, UNIT_TAG, type Item, type StepId, type UnitId, type WordItem } from './bank';
import { sentenceOptions, type SentenceChoice } from './keywords';
import { BAND, bandFit, draw, easeAfterMiss, easeRuns, fitUnits, LEARNER_DEFAULT, predict, unitKeys, type UnitPrior } from './learner';
import { numberOptions, type NumberChoice } from './numbers';
import { pickOptions, type PickChoice } from './pick';
import { hash, rng, shuffle } from './rand';
import { pickDistractors, wordOptions, type WordOptions } from './words';

/**
 * One practice deck for a unit step: recent misses first in line, then items not heard yet, then the rest, cut to the
 * deck size and shuffled (seeded, so a reload rebuilds the same deck). Voices rotate so the same word comes from
 * different speakers across the deck. A missed item comes back three cards later in another voice, with the same
 * options, so the second try is about hearing, not about a new set of choices.
 *
 * Pick decks (L0, L1) are also balanced over their answers, so 1·2·3 음절 or 질문·대답 come up about equally often.
 */
export const PRACTICE_VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2'];
/**
 * A card made on the device has no talker. The card carries this clip voice only as a placeholder (nothing is loaded
 * for it); the log writes 'synth' for such trials (listen/log.ts), which the API takes too.
 */
export const SYNTH_VOICE: Voice = 'm3';
export const DECK_SIZE: Record<UnitId, number> = { L0: 10, L1: 10, L4: 12, L5: 10, L6: 10, L7: 10 };

export type Choice =
  | ({ kind: 'word' } & WordOptions)
  | ({ kind: 'sentence' } & SentenceChoice)
  | ({ kind: 'number' } & NumberChoice)
  | ({ kind: 'pick' } & PickChoice);
/** `p`: the learner model's chance of a right first try, when the model chose the deck (listen/learner). */
export type Card = { key: string; item: Item; voice: Voice; choice: Choice; retest?: boolean; p?: number };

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
  /**
   * The practice log (unit sessions are read from it). With it, and the learner model on (`model`, default
   * `LEARNER_DEFAULT.units`), the deck is chosen by predicted chance of a right first try instead of by misses-first.
   */
  log?: SessionLog[];
  model?: boolean;
  /** per-item prior for the model: a logit offset, negative = harder for this learner (listen/learner `UnitPrior`) */
  prior?: UnitPrior;
  /**
   * The audiogram's sound-audibility model (hearing/audibility `soundDifficulty`), when the profile has a usable one:
   * the default `prior` for word steps (`wordHearingPrior`). Nothing changes without it.
   */
  hearing?: HearingModel | null;
  /** the model's choosing settings: the simulator's exploration only (docs/03-ml/learner-model.md) */
  tune?: Partial<UnitTune>;
};

/**
 * How the model chooses a unit deck: `target` P, lifts for items not heard yet (`fresh`) and last missed (`missed`),
 * a drop for items heard in the last session (`recent`).
 */
export type UnitTune = { target: number; fresh: number; missed: number; recent: number };
export const UNIT_TUNE: UnitTune = { target: BAND.target, fresh: 0.08, missed: 0.12, recent: 0.08 };

/** The voices an item can be played in: its recordings (minus any the item rules out), or the synth marker. */
export function itemVoices(it: Item, voicesOf: (t: string) => Voice[]): Voice[] {
  if (isSynth(it)) return [SYNTH_VOICE];
  const have = voicesOf(textOf(it) ?? '');
  const skip = it.kind === 'pick' && it.src.kind === 'clip' ? it.src.skip ?? [] : [];
  return have.filter((v) => !skip.includes(v));
}

/** Items in this step (and topic) that can play: a recording, or a sound made on the device. */
export function playable(unit: UnitId, step: StepId, voicesOf: (t: string) => Voice[], topic?: string | null): Item[] {
  // 높낮이 문항은 짝 문장(같은 말의 질문·대답)도 들려야 견주기 판이 열린다. 짝 음원이 검수에서 빠졌으면 이 문항도 뺀다.
  return itemsFor(unit, step).filter(
    (it) => (!topic || it.topic === topic) && itemVoices(it, voicesOf).length > 0 && (it.kind !== 'pick' || !it.pair || voicesOf(it.pair).length > 0),
  );
}

export function choiceFor(item: Item, r: () => number, canHear?: (w: string) => boolean): Choice {
  if (item.kind === 'word') return { kind: 'word', ...wordOptions(item, r, canHear) };
  if (item.kind === 'sentence') return { kind: 'sentence', ...sentenceOptions(item, r) };
  if (item.kind === 'pick') return { kind: 'pick', ...pickOptions(item, r) };
  return { kind: 'number', ...numberOptions(item, r) };
}

/** Take `size` from an ordered list, round-robin over `key` groups, so no answer dominates the deck. */
export function balanced<T>(ordered: T[], key: (x: T) => string, size: number): T[] {
  const groups = new Map<string, T[]>();
  for (const x of ordered) groups.set(key(x), [...(groups.get(key(x)) ?? []), x]);
  const out: T[] = [];
  const lists = [...groups.values()];
  for (let k = 0; out.length < size && lists.some((l) => l.length > k); k++) {
    for (const l of lists) if (l[k] !== undefined && out.length < size) out.push(l[k]!);
  }
  return out;
}

export function buildDeck(o: DeckOpts): Card[] {
  const pool = playable(o.unit, o.step, o.voicesOf, o.topic);
  return dealDeck(o, pool, o.log && (o.model ?? LEARNER_DEFAULT.units) ? unitChances(o, pool) : null);
}

/**
 * The deck from the step's playable `pool`: by the rule when `p` is null, else by these chances of a right first try
 * (the learner model's; the simulator also passes the simulated learner's true ones, as an upper bound).
 */
export function dealDeck(o: DeckOpts, pool: Item[], p: Map<string, number> | null): Card[] {
  const r = rng(o.seed);
  const h = o.history ?? new Map<string, Seen>();
  const size = Math.min(o.size ?? DECK_SIZE[o.unit], pool.length);
  const picks = pool.every((it) => it.kind === 'pick');
  const answerOf = (it: Item) => (it.kind === 'pick' ? it.answer : '');
  let order: Item[];
  if (p) {
    // the learner model: near the target band, misses and new items a little ahead, the last session's a little back
    const t = { ...UNIT_TUNE, ...o.tune };
    const newest = Math.max(0, ...[...h.values()].map((s) => s.lastAt));
    const score = (it: Item) => {
      const s = h.get(it.id);
      return bandFit(p.get(it.id)!, t.target) + (!s ? t.fresh : !s.lastOk ? t.missed : 0) - (s && newest - s.lastAt < RECENT_MS ? t.recent : 0);
    };
    order = draw(pool, score, picks ? pool.length : size, r);
  } else {
    const missed = shuffle(pool.filter((it) => h.get(it.id) && !h.get(it.id)!.lastOk), r);
    const fresh = shuffle(pool.filter((it) => !h.get(it.id)), r);
    const rest = pool.filter((it) => h.get(it.id)?.lastOk).sort((a, b) => h.get(a.id)!.lastAt - h.get(b.id)!.lastAt);
    // at most a third of the deck is yesterday's misses; the rest is new or longest unheard
    const first = missed.slice(0, Math.ceil(size / 3));
    order = [...first, ...fresh, ...missed.slice(first.length), ...rest];
  }
  const chosen = picks ? balanced(order, answerOf, size) : order.slice(0, size);
  const canHear = (w: string) => o.voicesOf(w).length > 0;
  const dealt = p ? easeRuns(shuffle(chosen, r), (it) => p.get(it.id)!) : shuffle(chosen, r);
  return dealt.map((item, i) => {
    const vs = itemVoices(item, o.voicesOf);
    const voice = pickVoice(vs, i + (o.seed % 4));
    return { key: item.id, item, voice, choice: choiceFor(item, rng(o.seed ^ hash(item.id)), canHear), ...(p ? { p: p.get(item.id)! } : {}) };
  });
}

/** Heard within this long of the newest answer in the step: the last session, kept a little back. */
const RECENT_MS = 12 * 3_600_000;

/**
 * P(right first try) per item from the learner model: each decision (a word, each keyword of a sentence, each number
 * group) is one answer among about four options (a pick shows `show`); the item is right when all of them are.
 */
function unitChances(o: DeckOpts, pool: Item[]): Map<string, number> {
  const prior = o.prior ?? wordHearingPrior(o.hearing, o.unit, o.step, (w) => o.voicesOf(w).length > 0);
  const l = fitUnits(o.log ?? [], prior);
  const family = `${UNIT_TAG[o.unit]}:${o.step}`;
  return new Map(
    pool.map((it) => {
      const parts = it.kind === 'sentence' ? Math.max(1, it.keys.length) : it.kind === 'number' ? Math.max(1, it.groups.length) : 1;
      const one = predict(l, unitKeys(family, it.id), it.kind === 'pick' ? 1 / Math.max(2, it.show) : 0.25, prior?.(it.id) ?? 0);
      return [it.id, one ** parts];
    }),
  );
}

/**
 * The audiogram as the unit model's starting prior for a word step: for each word, how hard its options (the same
 * closest-first distractors the deck shows) are to tell apart by ear for this listener, against the step's average
 * (hearing/audibility `hearingPrior`, ±1 logit at most). Items of other steps get 0. Undefined without a model or
 * for steps that are not words (sentences, numbers, picks): then nothing changes.
 */
export function wordHearingPrior(m: HearingModel | null | undefined, unit: UnitId, step: StepId, canHear: (w: string) => boolean): UnitPrior | undefined {
  if (!m) return undefined;
  const words = itemsFor(unit, step).filter((it): it is WordItem => it.kind === 'word');
  if (!words.length) return undefined;
  const sets = words.map((it) => [it.word, ...pickDistractors(it, 3, canHear)]);
  const hp = hearingPrior(m, sets);
  const by = new Map(words.map((it, i) => [it.id, hp(it.word, sets[i]!)]));
  return (id) => by.get(id) ?? 0;
}

/** The i-th voice of the rotation f1 → m1 → f2 → m2 that this text has (any recorded one otherwise). */
export function pickVoice(have: Voice[], i: number): Voice {
  for (let k = 0; k < PRACTICE_VOICES.length; k++) {
    const v = PRACTICE_VOICES[(i + k) % PRACTICE_VOICES.length];
    if (have.includes(v)) return v;
  }
  return have[0] ?? 'f1';
}

/**
 * A missed card comes back three cards later (or last), in another voice when there is one. Once only. On a deck the
 * learner model chose, the next card also becomes an easier one when there is one close by (listen/learner).
 */
export function requeue(deck: Card[], index: number, voicesOf: (t: string) => Voice[]): Card[] {
  const card = deck[index];
  if (!card || card.retest || deck.some((c) => c.key === `${card.key}:again`)) return deck;
  const others = itemVoices(card.item, voicesOf).filter((v) => v !== card.voice);
  const again: Card = { ...card, key: `${card.key}:again`, retest: true, voice: others.length ? pickVoice(others, index) : card.voice };
  const at = Math.min(deck.length, index + 3);
  return easeAfterMiss([...deck.slice(0, at), again, ...deck.slice(at)], index, (c) => c.item.id === card.item.id);
}

export const deckSeed = (unit: UnitId, step: StepId, startedAt: number) => hash(`${unit}:${step}:${startedAt}`);
