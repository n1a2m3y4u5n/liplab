import { describe, expect, it } from 'vitest';
import { dayLabel, focusIds, phonemeMastery, summarize, summarizeFor, targetPhoneme, thisWeek, trackOf, type SessionLog, type TrialLog } from './practice';

const T = (o: Partial<TrialLog>): TrialLog => ({
  at: 0, contrast: 'ㅅ·ㅈ·ㅊ', options: ['사', '자', '차'], answer: '사', picked: '사', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const S = (o: Partial<SessionLog>): SessionLog => ({ id: 's', unit: 'demo', title: 't', focus: 'ㅅ·ㅈ·ㅊ', startedAt: 0, endedAt: 0, trials: [], effort: null, ...o });

describe('targetPhoneme', () => {
  it('uses the initial consonant when the options differ there', () => {
    expect(targetPhoneme('사', ['사', '자', '차'])).toBe('s');
    expect(targetPhoneme('차', ['사', '자', '차'])).toBe('ch');
  });
  it('uses the vowel when only the vowel differs', () => {
    expect(targetPhoneme('어', ['아', '어'])).toBe('eo');
  });
  it('uses the final consonant when only the final differs', () => {
    expect(targetPhoneme('삼', ['산', '살', '삼', '상'])).toBe('m');
    expect(targetPhoneme('상', ['산', '살', '삼', '상'])).toBe('ng');
  });
  it('draws tense consonants at their plain partner and skips syllable-count sets', () => {
    expect(targetPhoneme('싸', ['사', '싸'])).toBe('s');
    expect(targetPhoneme('배추', ['배', '배추'])).toBeNull();
  });
  it('returns null for non-Hangul', () => {
    expect(targetPhoneme('a', ['a', 'b'])).toBeNull();
  });
});

describe('phonemeMastery', () => {
  it('is empty for a learner who has not practised', () => {
    expect(phonemeMastery([])).toEqual({});
  });
  it('needs 8+ items and 2 talkers before familiar', () => {
    const one = Array.from({ length: 10 }, (_, i) => T({ at: i, voice: 'f1' }));
    expect(phonemeMastery([S({ trials: one })]).s?.state).toBe('practicing');
    const two = one.map((t, i) => ({ ...t, voice: (i % 2 ? 'm1' : 'f1') as TrialLog['voice'] }));
    const m = phonemeMastery([S({ trials: two })]).s!;
    expect(m.state).toBe('familiar');
    expect(m.trials).toBe(10);
    expect(m.acc).toBeCloseTo(1, 5);
  });
  it('ignores lipreading sessions: seeing a sound is not hearing it', () => {
    const seen = Array.from({ length: 10 }, (_, i) => T({ at: i, voice: (i % 2 ? 'm1' : 'f1') as TrialLog['voice'] }));
    expect(phonemeMastery([S({ unit: 'lips:closed', trials: seen })])).toEqual({});
    expect(trackOf({ unit: 'lips:round' })).toBe('lips');
    expect(trackOf({ unit: 's-j-ch' })).toBe('listen');
  });
  it('does not count retests as new items', () => {
    const m = phonemeMastery([S({ trials: [T({ at: 1, correct: false, picked: '자' }), T({ at: 2, retest: true })] })]).s!;
    expect(m.trials).toBe(1);
    expect(m.acc).toBe(0);
  });
});

describe('summarize', () => {
  it('finds the most frequent confusion and counts retests separately', () => {
    const s = summarize({
      trials: [
        T({ answer: '조', options: ['소', '조', '초'], picked: '소', correct: false }),
        T({ answer: '조', options: ['소', '조', '초'], picked: '소', correct: false }),
        T({ answer: '사', picked: '차', correct: false }),
        T({ answer: '사' }),
        T({ answer: '조', options: ['소', '조', '초'], retest: true, picked: '조', correct: true }),
      ],
    });
    expect(s).toMatchObject({ items: 4, correctFirst: 1, retests: 1, retestOk: 1, confusion: { answer: '조', picked: '소', n: 2 } });
    expect(s.phonemes.sort()).toEqual(['j', 's']);
  });
  it('has no confusion when everything was right', () => {
    expect(summarize({ trials: [T({})] }).confusion).toBeNull();
  });
  it("with a focus, counts only the day's contrast and looks for the confusion there first (critique r2 P1-3)", () => {
    const warm = (o: Partial<TrialLog>) => T({ options: ['오', '우'], answer: '오', picked: '오', ...o });
    const log = {
      trials: [
        warm({ picked: '우', correct: false }),
        warm({ picked: '우', correct: false }),
        warm({}),
        T({ answer: '사', picked: '차', correct: false }),
        T({ answer: '자' , options: ['사', '자', '차'], picked: '자' }),
        T({ answer: '차', options: ['사', '자', '차'], picked: '차' }),
      ],
    };
    const s = summarizeFor(log, 'ㅅ·ㅈ·ㅊ');
    expect(s).toMatchObject({ items: 6, correctFirst: 3, focusItems: 3, focusCorrect: 2 });
    expect(s.confusion).toEqual({ answer: '사', picked: '차', n: 1 }); // not the warm-up's 오→우 (n 2)
    expect(summarize(log).confusion).toEqual({ answer: '오', picked: '우', n: 2 });
    expect(summarize(log)).toMatchObject({ focusItems: 6, focusCorrect: 3 });
  });
  it('focusIds reads step labels, tense consonants with their plain pair', () => {
    expect([...focusIds('ㅅ·ㅈ·ㅊ')].sort()).toEqual([...focusIds('ㅅ · ㅈ · ㅊ')].sort());
    expect(focusIds('ㅅ·ㅈ·ㅊ').size).toBe(3);
  });
});

describe('calendar', () => {
  const wed = new Date(2026, 11, 9, 15).getTime(); // Wednesday
  it('marks future days null and sums minutes per day', () => {
    const tue = new Date(2026, 11, 8, 20).getTime();
    const w = thisWeek([S({ startedAt: tue, endedAt: tue + 11 * 60_000 }), S({ id: 'b', startedAt: wed - 3_600_000, endedAt: wed - 3_000_000 })], wed);
    expect(w.map((d) => d.minutes)).toEqual([0, 11, 10, null, null, null, null]);
    expect(w.findIndex((d) => d.today)).toBe(2);
  });
  it('counts a short session as a practice day', () => {
    expect(thisWeek([S({ startedAt: wed - 60_000, endedAt: wed - 40_000 })], wed)[2]!.minutes).toBe(1);
  });
  it('leaves the days before the learner started blank, not as rest days', () => {
    const w = thisWeek([], wed, wed);
    expect(w.slice(0, 2).map((d) => [d.minutes, d.before])).toEqual([[null, true], [null, true]]);
    expect(w[2]!.minutes).toBe(0); // today counts from the first day on
    expect(thisWeek([], wed)[0]!.minutes).toBe(0); // without a start, past days are rest days as before
  });
  it('labels relative days', () => {
    expect(dayLabel(wed, wed)).toBe('오늘');
    expect(dayLabel(wed - 86_400_000, wed)).toBe('어제');
    expect(dayLabel(new Date(2026, 11, 1).getTime(), wed)).toBe('12월 1일');
  });
});
