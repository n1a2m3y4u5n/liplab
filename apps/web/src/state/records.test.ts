import { describe, expect, it } from 'vitest';
import { LADDER } from '../session/plan';
import { thisWeek, type SessionLog, type TrialLog, type Voice } from './practice';
import type { CheckIn } from './reallife';
import {
  calendar, confusions, confusionsWith, contrastRecord, coveringSteps, dayIndex, effortMean, jamoId, ladderStats,
  phonemeStats, phonemeWeekly, practiceAndLife, sessionRows, snrHistory, stepOf, stepPhonemes, totals, voiceStats,
} from './records';

// Wednesday 2026-12-09 15:00 local
const NOW = new Date(2026, 11, 9, 15, 0).getTime();
const at = (y: number, m: number, d: number, h = 10, min = 0) => new Date(y, m - 1, d, h, min).getTime();

const T = (o: Partial<TrialLog>): TrialLog => ({
  at: 0, contrast: 'ㅅ·ㅈ·ㅊ', options: ['사', '자', '차'], answer: '사', picked: '사', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
let seq = 0;
/** a session starting at `start` lasting `min` minutes */
const S = (start: number, min: number, trials: Partial<TrialLog>[] = [], o: Partial<SessionLog> = {}): SessionLog => ({
  id: `s${seq++}`, unit: 's-j-ch', title: '첫소리 ㅅ · ㅈ · ㅊ 구별', focus: 'ㅅ·ㅈ·ㅊ', startedAt: start, endedAt: start + min * 60_000,
  trials: trials.map((t, i) => T({ at: start + i * 1000, ...t })), effort: null, ...o,
});
/** n first-try 사-items alternating two voices, `miss` of them heard as 자 */
const sa = (n: number, miss = 0, voices: Voice[] = ['f1', 'm1']): Partial<TrialLog>[] =>
  Array.from({ length: n }, (_, i) => (i < miss ? { picked: '자', correct: false, voice: voices[i % voices.length]! } : { voice: voices[i % voices.length]! }));

describe('calendar', () => {
  it('is just this week, Monday first, before any practice', () => {
    const c = calendar([], NOW);
    expect(c.weeks).toHaveLength(1);
    expect(c.start.getDay()).toBe(1);
    expect(c.start.getDate()).toBe(7);
    expect(c.todayIdx).toBe(2);
    expect(c.first).toBeNull();
    expect(c.days.map((d) => d.state)).toEqual(['before', 'before', 'before', 'future', 'future', 'future', 'future']);
    expect(c.days.every((d) => d.min === null)).toBe(true);
  });

  it('runs from the first session week to this week; days off are rest, future days null', () => {
    const ss = [S(at(2026, 11, 25), 9), S(at(2026, 12, 1), 12), S(at(2026, 12, 9, 9), 7)];
    const c = calendar(ss, NOW);
    expect(c.weeks).toHaveLength(3); // 11/23, 11/30, 12/7
    expect(c.start.getMonth()).toBe(10);
    expect(c.start.getDate()).toBe(23);
    const byDate = (m: number, d: number) => c.days.find((x) => x.date.getMonth() === m - 1 && x.date.getDate() === d)!;
    expect(byDate(11, 24).state).toBe('before');
    expect(byDate(11, 25)).toMatchObject({ state: 'done', min: 9 });
    expect(byDate(11, 26)).toMatchObject({ state: 'rest', min: 0 });
    expect(byDate(12, 9)).toMatchObject({ state: 'done', min: 7 });
    expect(byDate(12, 10)).toMatchObject({ state: 'future', min: null });
    expect(c.weeks.map((w) => w.minutes)).toEqual([9, 12, 7]);
    expect(c.weeks.map((w) => w.practiced)).toEqual([1, 1, 1]);
  });

  it('keeps only the latest weeks when the history is longer', () => {
    const c = calendar([S(at(2026, 6, 1), 5), S(at(2026, 12, 8), 5)], NOW, 8);
    expect(c.weeks).toHaveLength(8);
    expect(c.days[0]!.state).toBe('rest'); // after the first session: a day off, not 'before'
    expect(dayIndex(c, at(2026, 6, 1))).toBeNull();
  });

  it("gives this week exactly Home's minutes (two short sessions on one day add up)", () => {
    const ss = [S(at(2026, 12, 7, 9), 4.4), S(at(2026, 12, 7, 20), 4.4), S(at(2026, 12, 9, 8), 0.2)];
    const c = calendar(ss, NOW);
    const week = c.weeks[c.weeks.length - 1]!;
    expect(week.days.map((d) => d.min)).toEqual(thisWeek(ss, NOW).map((d) => d.minutes));
    expect(week.minutes).toBe(10);
  });
});

describe('sessionRows and totals', () => {
  const ss = [
    S(at(2026, 12, 1), 9, [...sa(8, 2), { retest: true, picked: '사' }], { effort: 3 }),
    S(at(2026, 12, 8), 11, [{ snr: 15 }, { snr: 14, correct: false, picked: '자' }, { snr: 18 }, {}], { effort: 4 }),
    S(at(2026, 12, 8, 20), 3, [{ answer: '오', options: ['오', '우'], picked: '오' }], { unit: 'lips:round', title: '둥근 입술', focus: 'ㅗ·ㅜ' }),
  ];
  it('summarises each session, oldest first, labelled by track', () => {
    const rows = sessionRows(ss, calendar(ss, NOW));
    expect(rows.map((r) => r.track)).toEqual(['listen', 'listen', 'lips']);
    expect(rows[0]).toMatchObject({ minutes: 9, items: 8, firstCorrect: 6, retests: 1, retestOk: 1, effort: 3, noisy: 0, snr: null, phonemes: ['s'] });
    expect(rows[0]!.confusion).toEqual({ answer: '사', picked: '자', n: 2 });
    expect(rows[1]).toMatchObject({ noisy: 3, snr: { from: 15, to: 18, low: 14 } });
    expect(rows[0]!.idx).toBe(1); // Tue of the first week (week of 11/30)
  });
  it('totals count both tracks; sounds only from listening', () => {
    const t = totals(ss);
    expect(t).toMatchObject({ sessions: 3, listenSessions: 2, days: 2, minutes: 9 + 14, items: 13, firstCorrect: 10, retests: 1, retestOk: 1, heard: 1 });
    expect(t.firstAt).toBe(ss[0]!.startedAt);
  });
  it('averages the last ratings and says null when none were given', () => {
    expect(effortMean(sessionRows(ss))).toEqual({ mean: 3.5, n: 2 });
    expect(effortMean(sessionRows([S(0, 5)]))).toBeNull();
  });
});

describe('phonemeStats', () => {
  it('is empty before any practice', () => {
    expect(phonemeStats([])).toEqual({});
  });
  it('breaks a sound down by talker and finds the session it became familiar in', () => {
    const one = S(at(2026, 12, 1), 9, sa(6, 0, ['f1']));
    const two = S(at(2026, 12, 2), 9, sa(6, 0, ['m1']));
    const st = phonemeStats([two, one]);
    expect(st.s).toMatchObject({ n: 12, k: 12, state: 'familiar' });
    expect(st.s!.talkers).toEqual([{ voice: 'f1', n: 6, k: 6 }, { voice: 'm1', n: 6, k: 6 }]);
    expect(st.s!.familiarAt).toBe(two.endedAt); // one voice alone was never enough
  });
  it('keeps retests apart and ignores lipreading', () => {
    const st = phonemeStats([
      S(at(2026, 12, 1), 5, [{ correct: false, picked: '자' }, { retest: true }]),
      S(at(2026, 12, 2), 5, sa(10), { unit: 'lips:teeth' }),
    ]);
    expect(st.s).toMatchObject({ n: 1, k: 0, retests: { n: 1, k: 1 }, state: 'practicing', familiarAt: null });
  });
});

describe('voiceStats', () => {
  it('adds up first tries per voice over listening sessions only', () => {
    const ss = [
      S(at(2026, 12, 1), 9, [...sa(4, 1, ['f1', 'm3']), { retest: true, voice: 'f2' }]),
      S(at(2026, 12, 2), 9, sa(4, 0, ['f2']), { unit: 'lips:closed' }),
    ];
    expect(voiceStats(ss)).toEqual([{ voice: 'f1', n: 2, k: 1 }, { voice: 'm3', n: 2, k: 2 }]);
  });
});

describe('phonemeWeekly', () => {
  it('gives first-try accuracy per calendar week', () => {
    const ss = [S(at(2026, 11, 25), 9, sa(4, 1)), S(at(2026, 12, 8), 9, sa(5, 0)), S(at(2026, 12, 9), 9, [...sa(5, 5), { retest: true }])];
    const wk = phonemeWeekly(ss, calendar(ss, NOW));
    expect(wk.s).toEqual([{ w: 0, n: 4, k: 3, acc: 0.75 }, { w: 2, n: 10, k: 5, acc: 0.5 }]);
  });
});

describe('confusions', () => {
  it('pairs the jamo at the contrast point, both directions, most frequent first', () => {
    const ss = [S(at(2026, 12, 1), 9, [
      { answer: '사', picked: '자', correct: false },
      { answer: '사', picked: '자', correct: false },
      { answer: '자', picked: '사', correct: false },
      { answer: '삼', options: ['산', '살', '삼', '상'], picked: '상', correct: false },
      { answer: '배', options: ['배', '배추'], picked: '배추', correct: false }, // syllable count: skipped
      { answer: '사', picked: '차', correct: false, retest: true }, // retests are not first tries
    ])];
    const cs = confusions(ss);
    expect(cs).toHaveLength(2);
    expect(cs[0]).toMatchObject({ pos: '첫소리', a: 'ㅅ', b: 'ㅈ', ab: 2, ba: 1, n: 3, ids: ['s', 'j'] });
    expect(cs[1]).toMatchObject({ pos: '받침', a: 'ㅁ', b: 'ㅇ', n: 1, ids: ['m', 'ng'] });
    expect(confusionsWith(cs, 'j')).toEqual([{ jamo: 'ㅅ', id: 's', n: 3, pos: '첫소리' }]);
  });
  it('maps tense consonants to their plain partner on the map', () => {
    expect(jamoId('ㅆ')).toBe('s');
    expect(jamoId('ㅣ')).toBe('i');
    expect(jamoId('ㅐ')).toBeNull();
    const cs = confusions([S(0, 5, [{ answer: '사', options: ['사', '싸'], picked: '싸', correct: false }])]);
    expect(confusionsWith(cs, 's')).toEqual([{ jamo: 'ㅆ', id: 's', n: 1, pos: '첫소리' }]);
  });
});

describe('snrHistory', () => {
  it('lists noisy sessions with their start, end and hardest level', () => {
    const ss = [S(at(2026, 12, 1), 9, [{}, { snr: 15 }, { snr: 14, correct: false, picked: '자' }, { snr: 18 }, { snr: 3, retest: true }])];
    const h = snrHistory(ss, calendar(ss, NOW));
    expect(h.points).toEqual([expect.objectContaining({ from: 15, to: 18, low: 14, n: 3, k: 2 })]);
    expect(h.threshold).toBeNull(); // too few items for an estimate
    expect(snrHistory([]).points).toEqual([]);
  });
});

describe('practiceAndLife', () => {
  it('puts check-ins beside the same week of practice and counts the ones outside', () => {
    const ss = [S(at(2026, 11, 25), 9, sa(4, 1)), S(at(2026, 12, 8), 9, sa(4, 0))];
    const cal = calendar(ss, NOW);
    const e = (iso: string, rating: CheckIn['rating']): CheckIn => ({ at: iso, situation: 'family', rating });
    const r = practiceAndLife(ss, [e(new Date(2026, 10, 26).toISOString(), 2), e(new Date(2026, 9, 1).toISOString(), 3)], cal);
    expect(r.weeks.map((w) => [w.n, w.k, w.checkins.length])).toEqual([[4, 3, 1], [0, 0, 0], [4, 4, 0]]);
    expect(r.outside).toBe(1);
  });
});

describe('practice path', () => {
  it('knows which sounds each ladder step plays', () => {
    expect(stepPhonemes(LADDER.find((s) => s.id === 's-j-ch')!)).toEqual(['s', 'j', 'ch']);
    expect(stepPhonemes(LADDER.find((s) => s.id === 'finals')!).sort()).toEqual(['m', 'n', 'ng', 'r']);
    const idx = (id: string) => LADDER.findIndex((s) => s.id === id); // 사다리 위치는 id로(단계가 늘어도 시험이 버틴다)
    expect(stepOf('s')).toBe(idx('manner'));
    expect(stepOf('h')).toBe(-1);
  });
  it('marks current, familiar, skipped and ahead steps from the log', () => {
    const ss = [S(at(2026, 12, 1), 9, sa(10))];
    const idx = (id: string) => LADDER.findIndex((s) => s.id === id);
    const st = ladderStats(ss, { stepIndex: idx('s-j-ch') }, 1);
    expect(st[0]!.state).toBe('skipped');
    expect(st[idx('s-j-ch')]).toMatchObject({ state: 'current', sessions: 1, items: 10, firstCorrect: 10, familiar: 1 });
    expect(st[idx('finals')]!.state).toBe('ahead');
  });
  it('maps curriculum contrasts onto the steps that play them', () => {
    const idx = (id: string) => LADDER.findIndex((s) => s.id === id);
    expect(coveringSteps(['사', '자'])).toEqual([idx('s-j-ch')]);
    expect(coveringSteps(['자', '차'])).toEqual([idx('s-j-ch'), idx('aspirated')]);
    expect(coveringSteps(['어', '오'])).toEqual([]);
    const r = contrastRecord([S(at(2026, 12, 1), 9, [...sa(3, 1), { answer: '차', picked: '차' }])], ['사', '자']);
    expect(r).toMatchObject({ n: 3, k: 2, voices: ['f1', 'm1'], days: 1 });
  });
});
