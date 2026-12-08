import { describe, expect, it } from 'vitest';
import type { Voice } from '../state/practice';
import { itemsFor } from './bank';
import { buildDeck, pickVoice, playable, requeue, type Seen } from './deck';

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
