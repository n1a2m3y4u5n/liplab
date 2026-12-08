import { describe, expect, it } from 'vitest';
import { buildDeck } from './useSession';

describe('prototype deck', () => {
  const deck = buildDeck(24);
  it('never repeats the same answer twice in a row', () => {
    for (let i = 1; i < deck.length; i++) expect(deck[i].answer).not.toBe(deck[i - 1].answer);
  });
  it('always offers the answer among the options', () => {
    for (const it of deck) expect(it.options).toContain(it.answer);
  });
  it('rotates talkers so mastery can count 2+ voices', () => {
    expect(new Set(deck.map((d) => d.voice)).size).toBeGreaterThanOrEqual(2);
  });
});
