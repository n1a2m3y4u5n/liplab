import { describe, expect, it } from 'vitest';
import { LESSON_IDS, LIP_CONTENT } from './content';
import { DECK_SIZE, buildLipDeck, requeue } from './deck';
import { contrastLabel, contrastPoint, lookKey, looksSame, targetClass } from './visemes';

describe('look classes', () => {
  it('groups what the lips cannot tell apart', () => {
    expect(looksSame('마', '바')).toBe(true);
    expect(looksSame('바', '파')).toBe(true);
    expect(looksSame('가', '아')).toBe(true);
    expect(looksSame('가', '하')).toBe(true);
    expect(looksSame('사', '차')).toBe(true);
    expect(looksSame('에', '애')).toBe(true);
    expect(looksSame('말', '팔')).toBe(true);
    expect(looksSame('공', '콩')).toBe(true);
  });
  it('keeps visibly different shapes apart', () => {
    expect(looksSame('오', '우')).toBe(false);
    expect(looksSame('우', '유')).toBe(false);
    expect(looksSame('아', '어')).toBe(false);
    expect(looksSame('바', '다')).toBe(false);
    expect(looksSame('바', '사')).toBe(false);
    expect(looksSame('이', '으')).toBe(false);
    expect(looksSame('밤', '방')).toBe(false); // coda: lips shut vs nothing
    expect(looksSame('바', '바')).toBe(false); // the same word is not a look-alike
    expect(lookKey('우유')).not.toBe(lookKey('오이'));
  });
  it('finds where options differ and which class the answer tests there', () => {
    expect(contrastPoint(['바', '아', '사'])).toEqual({ pos: '첫소리', syl: 0, jamo: ['ㅂ', 'ㅇ', 'ㅅ'] });
    expect(contrastPoint(['오', '우'])).toMatchObject({ pos: '모음', jamo: ['ㅗ', 'ㅜ'] });
    expect(contrastPoint(['아빠', '아까'])).toMatchObject({ pos: '첫소리', syl: 1 });
    expect(targetClass('바', ['바', '아', '사'])).toBe('lips');
    expect(targetClass('아', ['바', '아', '사'])).toBe('hidden');
    expect(targetClass('우', ['오', '우'])).toBe('round');
    expect(contrastLabel(['바', '아', '사'])).toBe('ㅂ·ㅇ·ㅅ');
  });
});

const HANGUL_1_4 = /^[가-힣]{1,4}$/;

describe('practice deck', () => {
  it.each(LESSON_IDS)('%s: 8 items, between-class first, valid for the practice-log API', (lesson) => {
    const deck = buildLipDeck(lesson, 42);
    expect(deck).toHaveLength(DECK_SIZE);
    const order = deck.map((d) => d.stage);
    const firstWithin = order.indexOf('within');
    expect(order.slice(0, firstWithin).every((s) => s === 'between')).toBe(true);
    expect(order.slice(firstWithin).includes('between')).toBe(false);
    if (order.includes('context')) expect(order[order.length - 1]).toBe('context');
    for (const it of deck) {
      expect(it.options).toContain(it.answer);
      expect(it.options.length).toBeGreaterThanOrEqual(2);
      expect(it.options.length).toBeLessThanOrEqual(4);
      for (const o of it.options) expect(o).toMatch(HANGUL_1_4);
      expect(new Set(it.options).size).toBe(it.options.length);
      expect(it.contrast.length).toBeLessThanOrEqual(40);
      // between-class items are visibly different by construction
      if (it.stage === 'between') expect(it.lookAlike, `${lesson} ${it.options}`).toBe(false);
      if (it.stage === 'context') expect(it.cue).toBeTruthy();
    }
    expect(new Set(deck.map((d) => d.key)).size).toBe(deck.length);
  });

  it('is deterministic per seed and varies across seeds', () => {
    expect(buildLipDeck('round', 7)).toEqual(buildLipDeck('round', 7));
    const answers = new Set(Array.from({ length: 12 }, (_, s) => buildLipDeck('round', s).map((d) => d.answer).join()));
    expect(answers.size).toBeGreaterThan(4);
  });

  it('marks the look-alike sets as teaching moments: all of ㅁ·ㅂ·ㅍ, none of ㅗ·ㅜ·ㅠ', () => {
    expect(buildLipDeck('closed', 3).filter((d) => d.stage === 'within').every((d) => d.lookAlike)).toBe(true);
    expect(buildLipDeck('round', 3).some((d) => d.lookAlike)).toBe(false);
    expect(buildLipDeck('spread', 3).filter((d) => d.lookAlike).map((d) => [...d.options].sort().join())).toEqual(['애,에']);
    // a context cue settles a look-alike set: it is still flagged (the lips alone cannot), the cue is the help
    expect(buildLipDeck('closed', 3).find((d) => d.stage === 'context')).toMatchObject({ answer: '말', lookAlike: true });
  });

  it('every lesson has content for the viewer, the still shapes and the comparisons', () => {
    for (const id of LESSON_IDS) {
      const c = LIP_CONTENT[id];
      expect(c.words.length).toBeGreaterThan(2);
      expect(c.pairs.length).toBeGreaterThan(1);
      expect(Object.keys(c.still).length).toBeGreaterThan(1);
    }
  });

  it('a scored miss comes back once, three items later; look-alikes and retests never do', () => {
    const deck = buildLipDeck('round', 9);
    const next = requeue(deck, 1, 9);
    expect(next).toHaveLength(deck.length + 1);
    expect(next[4]).toMatchObject({ answer: deck[1]!.answer, retest: true, key: `${deck[1]!.key}r` });
    expect(requeue(next, 4, 9)).toBe(next);
    const closed = buildLipDeck('closed', 9);
    const i = closed.findIndex((d) => d.lookAlike);
    expect(requeue(closed, i, 9)).toBe(closed);
    // near the end: appended last
    expect(requeue(deck, deck.length - 1, 9).at(-1)).toMatchObject({ retest: true });
  });
});
