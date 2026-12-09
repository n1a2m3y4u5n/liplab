import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog, Voice } from '../state/practice';
import { itemsFor } from './bank';
import { soundDifficulty } from '../hearing/audibility';
import { buildDeck, pickVoice, playable, requeue, wordHearingPrior, type Seen } from './deck';
import { HARD_P } from './learner';

const ALL: Voice[] = ['f1', 'm1', 'f2', 'm2'];
const everyone = () => ALL;

describe('unit decks', () => {
  it('uses only items with a recording, at the unit size', () => {
    const only = new Set(['밥', '국', '떡']);
    expect(playable('L4', 'w1', (t) => (only.has(t) ? ['f1'] : []))).toHaveLength(3);
    expect(buildDeck({ unit: 'L4', step: 'w1', seed: 1, voicesOf: everyone })).toHaveLength(12);
    expect(buildDeck({ unit: 'L5', step: 'sentence', seed: 1, voicesOf: everyone })).toHaveLength(10);
    expect(buildDeck({ unit: 'L4', step: 'w1', seed: 1, voicesOf: (t) => (only.has(t) ? ['f1'] : []) })).toHaveLength(3);
  });

  it('filters by topic', () => {
    const deck = buildDeck({ unit: 'L4', step: 'w1', topic: '음식', seed: 2, voicesOf: everyone });
    expect(deck.length).toBeGreaterThan(0);
    for (const c of deck) expect(c.item.topic).toBe('음식');
  });

  it('is the same deck for the same seed', () => {
    const a = buildDeck({ unit: 'L7', step: 'time', seed: 42, voicesOf: everyone });
    const b = buildDeck({ unit: 'L7', step: 'time', seed: 42, voicesOf: everyone });
    expect(a.map((c) => [c.key, c.voice, JSON.stringify(c.choice)])).toEqual(b.map((c) => [c.key, c.voice, JSON.stringify(c.choice)]));
  });

  it('brings back recent misses and items not heard yet before ones already right', () => {
    const items = itemsFor('L4', 'w1');
    const h = new Map<string, Seen>();
    // everything heard and right, except two misses and one never heard
    items.forEach((it, i) => h.set(it.id, { n: 1, lastAt: 1000 + i, lastOk: true }));
    h.set('w1-05', { n: 2, lastAt: 5000, lastOk: false });
    h.set('w1-09', { n: 1, lastAt: 5000, lastOk: false });
    h.delete('w1-20');
    const deck = buildDeck({ unit: 'L4', step: 'w1', seed: 9, voicesOf: everyone, history: h });
    const keys = deck.map((c) => c.key);
    expect(keys).toEqual(expect.arrayContaining(['w1-05', 'w1-09', 'w1-20']));
    // the rest are the longest-unheard right answers (lowest lastAt)
    const right = keys.filter((k) => !['w1-05', 'w1-09', 'w1-20'].includes(k)).map((k) => h.get(k)!.lastAt);
    expect(Math.max(...right)).toBeLessThan(1000 + 12);
  });

  it('rotates voices across the deck', () => {
    const deck = buildDeck({ unit: 'L4', step: 'w2', seed: 4, voicesOf: everyone });
    expect(new Set(deck.map((c) => c.voice)).size).toBe(4);
    expect(pickVoice(['m1', 'f1'], 2)).toBe('f1'); // f2 and m2 missing → the next in the rotation that exists
    expect(pickVoice([], 0)).toBe('f1');
  });

  it('a miss comes back three cards later in another voice, once, with the same options', () => {
    const deck = buildDeck({ unit: 'L4', step: 'w1', seed: 3, voicesOf: everyone });
    const again = requeue(deck, 2, everyone);
    expect(again).toHaveLength(deck.length + 1);
    expect(again[5]!.key).toBe(`${deck[2]!.key}:again`);
    expect(again[5]!.retest).toBe(true);
    expect(again[5]!.voice).not.toBe(deck[2]!.voice);
    expect(again[5]!.choice).toEqual(deck[2]!.choice);
    expect(requeue(again, 2, everyone)).toBe(again); // already queued
    expect(requeue(again, 5, everyone)).toBe(again); // a retest is not queued again
    const tail = requeue(deck, deck.length - 1, everyone);
    expect(tail[tail.length - 1]!.retest).toBe(true);
  });

  it('keeps the voice when there is only one', () => {
    const one = (): Voice[] => ['m1'];
    const deck = buildDeck({ unit: 'L4', step: 'w1', seed: 3, voicesOf: one });
    expect(requeue(deck, 0, one)[3]!.voice).toBe('m1');
  });
});

describe('unit decks with the learner model (listen/learner)', () => {
  const items = itemsFor('L4', 'w1');
  // one earlier session: most right, the first four missed
  const trials: TrialLog[] = items.slice(0, 16).map((it, i) => ({
    at: 1000 + i * 30_000, contrast: it.id, options: ['a', 'b', 'c', 'd'], answer: 'a', picked: i < 4 ? 'b' : 'a', correct: i >= 4, retest: false, hinted: false, ms: 900, voice: 'f1',
  }));
  const log: SessionLog[] = [{ id: 'u1', unit: 'l4:w1', title: 't', focus: 'w1', startedAt: 1000, endedAt: 600_000, trials, effort: null }];
  const h = new Map<string, Seen>(trials.map((t) => [t.contrast, { n: 1, lastAt: t.at, lastOk: t.correct }]));
  const opts = { unit: 'L4' as const, step: 'w1' as const, seed: 21, voicesOf: everyone, history: h, log };
  it('a full deck, every card with its P, the same for the same seed', () => {
    const deck = buildDeck({ ...opts, model: true });
    expect(deck).toHaveLength(12);
    expect(new Set(deck.map((c) => c.key)).size).toBe(12);
    for (const c of deck) expect(c.p).toBeGreaterThan(0);
    expect(buildDeck({ ...opts, model: true })).toEqual(deck);
  });
  it('opens with a card that is not hard and never deals three hard ones in a row (when it can avoid it)', () => {
    for (let seed = 0; seed < 20; seed++) {
      const deck = buildDeck({ ...opts, seed, model: true });
      const ps = deck.map((c) => c.p!);
      if (ps.some((p) => p >= HARD_P)) expect(ps[0]).toBeGreaterThanOrEqual(HARD_P);
      const easy = ps.filter((p) => p >= HARD_P).length;
      let run = 0;
      ps.forEach((p, i) => {
        run = p < HARD_P ? run + 1 : 0;
        if (i < easy * 3) expect(run).toBeLessThanOrEqual(2);
      });
    }
  });
  it('without a log, or with the model off, the deck is the old one', () => {
    expect(buildDeck({ ...opts, log: undefined, model: true })).toEqual(buildDeck({ ...opts, log: undefined }));
    expect(buildDeck({ ...opts, model: false })).toEqual(buildDeck({ ...opts, log: undefined }));
  });
  it('keeps pick decks as balanced over their answers as before (L0 has 8 있음 and 4 없음)', () => {
    const counts = (model: boolean) => {
      const n: Record<string, number> = {};
      for (const c of buildDeck({ unit: 'L0', step: 'detect', seed: 4, voicesOf: everyone, log: [], model })) if (c.item.kind === 'pick') n[c.item.answer] = (n[c.item.answer] ?? 0) + 1;
      return n;
    };
    expect(counts(true)).toEqual(counts(false));
  });
  it('after a miss on a model deck, the next card is the easiest close by (the retest still comes three later)', () => {
    const deck = buildDeck({ ...opts, model: true }).map((c, i) => ({ ...c, p: [0.8, 0.6, 0.65, 0.9, 0.7, 0.75, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8][i]! }));
    const again = requeue(deck, 0, everyone);
    expect(again[1]!.key).toBe(deck[3]!.key);
    expect(again[3]!.key).toBe(`${deck[0]!.key}:again`);
    expect(again).toHaveLength(deck.length + 1);
  });
});

describe('the audiogram as the unit model’s prior (listen/deck wordHearingPrior)', () => {
  const GRID = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
  const steep = soundDifficulty({ audiogram: GRID.map((hz, i) => ({ hz, left: [20, 20, 30, 55, 70, 80, 85, 90][i], right: [20, 20, 30, 55, 70, 80, 85, 90][i] })) });
  const items = itemsFor('L4', 'w1');
  const trials: TrialLog[] = items.slice(0, 12).map((it, i) => ({
    at: 1000 + i * 30_000, contrast: it.id, options: ['a', 'b', 'c', 'd'], answer: 'a', picked: i % 4 ? 'a' : 'b', correct: i % 4 !== 0, retest: false, hinted: false, ms: 900, voice: 'f1',
  }));
  const log: SessionLog[] = [{ id: 'u1', unit: 'l4:w1', title: 't', focus: 'w1', startedAt: 1000, endedAt: 600_000, trials, effort: null }];
  const h = new Map<string, Seen>(trials.map((t) => [t.contrast, { n: 1, lastAt: t.at, lastOk: t.correct }]));
  const opts = { unit: 'L4' as const, step: 'w1' as const, seed: 5, voicesOf: everyone, history: h, log };
  it('says nothing without an audiogram model, or for steps that are not words', () => {
    expect(wordHearingPrior(null, 'L4', 'w1', () => true)).toBeUndefined();
    expect(wordHearingPrior(steep, 'L5', 'phrase', () => true)).toBeUndefined();
    expect(buildDeck({ ...opts, model: true, hearing: null })).toEqual(buildDeck({ ...opts, model: true }));
  });
  it('gives each word of the step a bounded offset that differs between words, and 0 to other items', () => {
    const prior = wordHearingPrior(steep, 'L4', 'w1', () => true)!;
    const vs = items.map((it) => prior(it.id));
    for (const v of vs) expect(Math.abs(v)).toBeLessThanOrEqual(1);
    expect(Math.max(...vs) - Math.min(...vs)).toBeGreaterThan(0.1);
    expect(prior('w2-01')).toBe(0);
  });
  it('moves the model’s P with the audiogram when the model is on, and changes nothing when it is off', () => {
    const p = (hearing: typeof steep) => new Map(buildDeck({ ...opts, model: true, hearing, size: 30 }).map((c) => [c.key, c.p!]));
    const plain = p(null);
    const withEar = p(steep);
    const prior = wordHearingPrior(steep, 'L4', 'w1', () => true)!;
    for (const [id, q] of withEar) if (plain.has(id) && Math.abs(prior(id)) > 0.2) expect(Math.sign(q - plain.get(id)!)).toBe(Math.sign(prior(id)));
    expect(buildDeck({ ...opts, model: false, hearing: steep })).toEqual(buildDeck({ ...opts, model: false }));
  });
});
