import { describe, expect, it } from 'vitest';
import { State } from '@liplab/engine';
import type { SessionLog, TrialLog } from '../state/practice';
import { dueReview, nextReviewAt, reviewCards } from './review';
import { todayPlan } from './plan';
import { buildDeck } from './deck';

const MIN = 60_000;
const DAY = 86_400_000;
const T0 = new Date(2026, 11, 1, 10).getTime();
const trial = (o: Partial<TrialLog>): TrialLog => ({
  at: T0, contrast: 'ㅅ·ㅈ·ㅊ', options: ['소', '조', '초'], answer: '조', picked: '조', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const log = (trials: TrialLog[], id = 's', unit = 's-j-ch'): SessionLog => ({
  id, unit, title: 't', focus: 'ㅅ·ㅈ·ㅊ', startedAt: trials[0]?.at ?? T0, endedAt: (trials.at(-1)?.at ?? T0) + MIN, trials, effort: null,
});
const miss = (at: number, answer = '조', picked = '소') => trial({ at, answer, picked, correct: false });
const hit = (at: number, answer = '조') => trial({ at, answer, picked: answer });

describe('reviewCards (FSRS over confused pairs)', () => {
  it('a first-try miss makes a learning card for the pair, due within minutes', () => {
    const [c] = reviewCards([log([miss(T0)])]);
    expect(c!.pair).toEqual(['소', '조']);
    expect(c!.card.state).toBe(State.Learning);
    expect(c!.card.due - T0).toBeLessThanOrEqual(10 * MIN);
    expect(c!.lapses).toBe(1);
    expect(c!.lastMiss).toEqual({ answer: '조', picked: '소', at: T0 });
  });

  it('getting the pair right again in the same session graduates it to days-later review', () => {
    const [c] = reviewCards([log([miss(T0), hit(T0 + 2 * MIN, '소'), hit(T0 + 13 * MIN)])]);
    expect(c!.card.state).toBe(State.Review);
    expect(c!.card.due - T0).toBeGreaterThan(DAY);
    expect(dueReview([log([miss(T0), hit(T0 + 2 * MIN, '소'), hit(T0 + 13 * MIN)])], T0 + 2 * 60 * MIN)).toHaveLength(0);
  });

  it('a scheduled card is not pushed back by practice before it is due, and grows after a due recall', () => {
    const base = [miss(T0), hit(T0 + 2 * MIN, '소'), hit(T0 + 13 * MIN)];
    const first = reviewCards([log(base)])[0]!.card;
    const early = reviewCards([log(base), log([hit(T0 + 60 * MIN)], 's2')])[0]!.card;
    expect(early).toEqual(first);
    const recall = reviewCards([log(base), log([hit(first.due + MIN)], 's2')])[0]!.card;
    expect(recall.due - (first.due + MIN)).toBeGreaterThan(first.due - T0);
  });

  it('a miss to a third option is Hard for the pair, not a lapse', () => {
    const base = [miss(T0)];
    const [c] = reviewCards([log([...base, trial({ at: T0 + 2 * MIN, answer: '조', picked: '초', correct: false })])]).filter((x) => x.key === '소|조');
    expect(c!.lapses).toBe(1);
  });

  it('ignores retests and lipreading sessions', () => {
    expect(reviewCards([log([trial({ at: T0, picked: '소', correct: false, retest: true })])])).toEqual([]);
    expect(reviewCards([log([miss(T0)], 'l', 'lips:closed')])).toEqual([]);
  });

  it('nextReviewAt is the earliest future due', () => {
    const sessions = [log([miss(T0), hit(T0 + 2 * MIN, '소'), hit(T0 + 13 * MIN)])];
    const due = reviewCards(sessions)[0]!.card.due;
    expect(nextReviewAt(sessions, T0 + 20 * MIN)).toBe(due);
    expect(nextReviewAt(sessions, due + 1)).toBeNull();
  });
});

describe('plan + deck use due pairs', () => {
  it('a fresh miss is reviewed next session; a graduated pair waits until due', () => {
    const fresh = [log([miss(T0), miss(T0 + MIN)])];
    const p = todayPlan({ band: 3, minutes: 10 }, fresh, T0 + DAY);
    expect(p.reviewPairs).toEqual([['소', '조']]);
    expect(p.counts.review).toBeGreaterThan(0);
    expect(p.why).toContain('‘조’를 ‘소’로');
    expect(buildDeck(p, fresh, 1).filter((x) => x.seg === 'review').every((x) => x.options.includes('소') && x.options.includes('조'))).toBe(true);

    const learned = [log([miss(T0), hit(T0 + 2 * MIN, '소'), hit(T0 + 13 * MIN)])];
    const due = reviewCards(learned)[0]!.card.due;
    expect(todayPlan({ band: 3, minutes: 10 }, learned, due - MIN).counts.review).toBe(0);
    const later = todayPlan({ band: 3, minutes: 10 }, learned, due + MIN);
    expect(later.counts.review).toBeGreaterThan(0);
    expect(later.why).toContain('잊을 때쯤');
  });
});
