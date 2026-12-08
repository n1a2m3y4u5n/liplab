import { describe, expect, it } from 'vitest';
import { WORDS } from './bank';
import { distance, soundsSame } from './hangul';
import { rng } from './rand';
import { pickDistractors, wordContrast, wordOptions } from './words';

const item = (word: string, alts: string[]) => ({ word, alts });

describe('L4 distractors', () => {
  it('puts minimal pairs first, then the author order', () => {
    expect(pickDistractors(item('아빠', ['아기', '오빠']))).toEqual(['오빠', '아기']);
    expect(pickDistractors(item('밥', ['방', '반', '밤', '발']))).toEqual(['방', '반', '밤']);
  });

  it('never offers a word that sounds the same as the answer or another option', () => {
    expect(pickDistractors(item('입', ['잎', '임', '집']))).toEqual(['임', '집']);
    expect(pickDistractors(item('배', ['베', '패', '매', '해']))).toEqual(['패', '매', '해']);
    expect(pickDistractors(item('밥', ['박', '밖', '방']))).toEqual(['박', '방']);
  });

  it('prefers an option the learner can also hear, among equally close ones', () => {
    const can = (w: string) => w !== '방';
    expect(pickDistractors(item('밥', ['방', '반', '밤', '발']), 3, can)).toEqual(['반', '밤', '발']);
  });

  it('builds 2–4 distinct options for every bank item, answer included, no homophones', () => {
    for (const w of WORDS) {
      const { options, answer } = wordOptions(w, rng(7));
      expect(options, w.id).toContain(answer);
      expect(new Set(options).size, w.id).toBe(options.length);
      expect(options.length, w.id).toBeGreaterThanOrEqual(2);
      expect(options.length, w.id).toBeLessThanOrEqual(4);
      for (const a of options) for (const b of options) expect(soundsSame(a, b), `${w.id} ${a}/${b}`).toBe(false);
      // every distractor is the same length as the answer: the learner hears a difference, not a syllable count
      for (const o of options) expect(distance(w.word, o), `${w.id} ${o}`).toBeLessThan(Infinity);
    }
  });

  it('keeps 1-syllable items to minimal pairs only', () => {
    for (const w of WORDS.filter((x) => x.step === 'w1')) {
      for (const o of pickDistractors(w)) expect(distance(w.word, o), `${w.id} ${o}`).toBe(1);
    }
  });

  it('says what differed', () => {
    expect(wordContrast('딸', '달')).toMatchObject({ name: '첫소리' });
    expect(wordContrast('딸', '딸')).toBeNull();
  });
});
