import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from '../state/practice';
import { LADDER, todayPlan } from './plan';
import { buildDeck, deckSeed, voicesFor } from './deck';

const NOW = new Date(2026, 11, 9, 10).getTime();
const trial = (o: Partial<TrialLog>): TrialLog => ({
  at: 1, contrast: 'ㅅ·ㅈ·ㅊ', options: ['소', '조', '초'], answer: '조', picked: '조', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const log = (trials: TrialLog[], i = 0): SessionLog => ({ id: `s${i}`, unit: 's-j-ch', title: 't', focus: 'ㅅ·ㅈ·ㅊ', startedAt: i, endedAt: i + 1, trials, effort: null });

describe('ladder content', () => {
  it('only uses syllables that have a recorded clip', () => {
    for (const step of LADDER) for (const set of step.sets) for (const syl of set) expect(voicesFor(syl), `${step.id}: ${syl}`).not.toHaveLength(0);
  });
});

describe('todayPlan', () => {
  it('starts each band at its entry step with a 5-minute first session', () => {
    expect(todayPlan({ band: 1, minutes: 10 }, []).step.id).toBe('detect');
    expect(todayPlan({ band: 2, minutes: 10 }, []).step.id).toBe('vowels');
    const p3 = todayPlan({ band: 3, minutes: 10 }, []);
    expect(p3.step.id).toBe('s-j-ch');
    expect(p3.first).toBe(true);
    expect(p3.minutes).toBe(5);
    expect(p3.items).toBe(12);
    expect(p3.counts).toEqual({ warm: 2, core: 9, review: 0, close: 1 });
  });
  it('turns listening off for eyes-first users but keeps a plan for the opt-in link', () => {
    const p = todayPlan({ band: 0, minutes: 5 }, []);
    expect(p.listening).toBe(false);
    expect(p.step.id).toBe('detect');
  });
  it('adds a review segment from recent confusions and uses the profile minutes after the first session', () => {
    const p = todayPlan({ band: 3, minutes: 10 }, [log([trial({ answer: '조', picked: '소', correct: false }), trial({ answer: '조', picked: '소', correct: false })])]);
    expect(p.first).toBe(false);
    expect(p.items).toBe(24);
    expect(p.counts.review).toBeGreaterThan(0);
    expect(p.counts.warm + p.counts.core + p.counts.review + p.counts.close).toBe(24);
    expect(p.confusion).toEqual({ answer: '조', picked: '소', n: 2 });
    expect(p.why).toContain('‘조’를 ‘소’로');
  });
  it('moves on once every sound of the step is familiar', () => {
    const voices = ['f1', 'm1'] as const;
    const trials = LADDER[1]!.sets.flatMap((set) => set.flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: set, answer, picked: answer, voice: voices[k % 2]! }))));
    expect(todayPlan({ band: 2, minutes: 5 }, [log(trials)]).step.id).toBe('o-u');
  });
});

describe('buildDeck', () => {
  const sessions = [log([trial({ answer: '조', picked: '소', correct: false })])];
  const plan = todayPlan({ band: 3, minutes: 10 }, sessions);
  const deck = buildDeck(plan, sessions, deckSeed(NOW, sessions));
  it('matches the plan counts and segment order', () => {
    expect(deck).toHaveLength(plan.items);
    expect(deck.slice(0, 2).every((d) => d.seg === 'warm')).toBe(true);
    expect(deck.at(-1)!.seg).toBe('close');
    expect(deck.filter((d) => d.seg === 'review')).toHaveLength(plan.counts.review);
  });
  it('always offers the answer, never repeats an answer back to back, and rotates recorded voices', () => {
    for (let i = 0; i < deck.length; i++) {
      expect(deck[i]!.options).toContain(deck[i]!.answer);
      expect(voicesFor(deck[i]!.answer)).toContain(deck[i]!.voice);
      if (i > 0 && deck[i]!.options.length > 1 && deck[i - 1]!.options.join() === deck[i]!.options.join()) expect(deck[i]!.answer).not.toBe(deck[i - 1]!.answer);
    }
    expect(new Set(deck.map((d) => d.voice)).size).toBeGreaterThanOrEqual(2);
  });
  it('is stable for the same day and history', () => {
    expect(buildDeck(plan, sessions, deckSeed(NOW, sessions))).toEqual(deck);
  });
});
