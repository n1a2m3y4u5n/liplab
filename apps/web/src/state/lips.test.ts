import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from './practice';
import { FAMILIAR, classTally, lessonProgress, lipReport, lipsProgress, nextLipStep, readTrial } from './lips';

const T0 = Date.UTC(2026, 11, 1, 9);
let seq = 0;
function trial(answer: string, options: string[], picked = answer, extra: Partial<TrialLog> = {}): TrialLog {
  return { at: T0 + seq++ * 1000, contrast: 'x', options, answer, picked, correct: picked === answer, retest: false, hinted: false, ms: 900, voice: 'f1', ...extra };
}
function session(unit: string, trials: TrialLog[], day = 0, id = `s${seq++}`): SessionLog {
  const start = T0 + day * 86_400_000;
  return { id, unit, title: 't', focus: 'f', startedAt: start, endedAt: start + 120_000, trials: trials.map((t, i) => ({ ...t, at: start + i * 1000 })), effort: null };
}
/** n visibly-different trials in the round lesson, the first `miss` of them missed */
const roundTrials = (n: number, miss = 0, extra: Partial<TrialLog> = {}) =>
  Array.from({ length: n }, (_, i) => trial('오', ['오', '우'], i < miss ? '우' : '오', extra));

describe('reading a lips trial', () => {
  it('look-alike options make a teaching moment (never scored), sound makes it audio-visual', () => {
    expect(readTrial(trial('바', ['마', '바', '파'], '마'))).toMatchObject({ scored: false, correct: false });
    expect(readTrial(trial('바', ['바', '사'], '사'))).toMatchObject({ scored: true, correct: false, cls: 'lips', visual: true });
    expect(readTrial(trial('오', ['오', '우'], '오', { hinted: true }))).toMatchObject({ scored: true, visual: false, cls: 'round' });
  });
});

describe('lesson progress', () => {
  it('new → seen (played in the viewer) → practising → familiar', () => {
    expect(lessonProgress([], 'round').state).toBe('new');
    expect(lessonProgress([], 'round', T0).state).toBe('seen');
    const one = [session('lips:round', roundTrials(8))];
    expect(lessonProgress(one, 'round').state).toBe('practising'); // enough trials, but one sitting
    const two = [...one, session('lips:round', roundTrials(4), 1)];
    const p = lessonProgress(two, 'round');
    expect(p).toMatchObject({ state: 'familiar', sessions: 2, n: 12, k: 12 });
    expect(p.visual.n).toBeGreaterThanOrEqual(FAMILIAR.minTrials);
  });

  it('a weak recent run keeps it at practising', () => {
    const s = [session('lips:round', roundTrials(8)), session('lips:round', roundTrials(8, 3), 1)];
    expect(lessonProgress(s, 'round').state).toBe('practising');
  });

  it('sound + mouth practice never makes a lesson familiar on its own', () => {
    const s = [session('lips:round', roundTrials(8, 0, { hinted: true })), session('lips:round', roundTrials(8, 0, { hinted: true }), 1)];
    const p = lessonProgress(s, 'round');
    expect(p.state).toBe('practising');
    expect(p.n).toBe(16);
    expect(p.visual.n).toBe(0);
  });

  it('look-alikes and retests do not count; listening sessions and other lessons are ignored', () => {
    const s = [
      session('lips:closed', [trial('바', ['마', '바', '파'], '파'), trial('바', ['바', '사'], '바'), trial('바', ['바', '사'], '사', { retest: true })]),
      session('s-j-ch', [trial('사', ['사', '자'], '자')]),
      session('lips:round', roundTrials(2)),
    ];
    expect(lessonProgress(s, 'closed')).toMatchObject({ state: 'practising', n: 1, k: 1, sessions: 1 });
    const all = lipsProgress(s, { open: T0 });
    expect(all.open.state).toBe('seen');
    expect(all.spread.state).toBe('new');
    expect(all.round.n).toBe(2);
  });

  it('tallies accuracy per look class across lessons', () => {
    const s = [session('lips:closed', [trial('바', ['바', '사']), trial('사', ['바', '사'], '바'), trial('아', ['바', '아'])]), session('lips:round', roundTrials(3, 1))];
    const c = classTally(s);
    expect(c.lips).toEqual({ n: 1, k: 1, acc: 1 });
    expect(c.teeth).toEqual({ n: 1, k: 0, acc: 0 });
    expect(c.hidden.n).toBe(1);
    expect(c.round).toMatchObject({ n: 3, k: 2 });
    expect(c.spread.acc).toBeNull();
  });
});

describe('session report and next step', () => {
  it('lists look-alike sets once, scored confusions, and per-class counts', () => {
    const log = session('lips:closed', [
      trial('바', ['바', '사']),
      trial('마', ['마', '나'], '나'),
      trial('마', ['마', '나'], '나'),
      trial('마', ['마', '바', '파'], '바'),
      trial('파', ['바', '마', '파'], '파'),
      trial('마', ['마', '나'], '마', { retest: true }),
    ]);
    const r = lipReport(log);
    expect(r).toMatchObject({ scored: 3, correct: 1, retests: 1, retestOk: 1 });
    expect(r.alike).toHaveLength(1);
    expect(r.confused).toEqual([{ answer: '마', picked: '나', n: 2 }]);
    expect(r.byClass).toEqual([{ cls: 'lips', n: 3, k: 1 }]);
  });

  it('picks one next step', () => {
    const empty = lipsProgress([], {});
    const weak = lipReport(session('lips:round', roundTrials(5, 3)));
    expect(nextLipStep('round', weak, empty)).toEqual({ kind: 'slower' });
    const ok = lipReport(session('lips:round', roundTrials(5)));
    expect(nextLipStep('round', ok, empty)).toEqual({ kind: 'again' });
    const fam = lipsProgress([session('lips:round', roundTrials(8)), session('lips:round', roundTrials(8), 1)], {});
    expect(nextLipStep('round', ok, fam)).toEqual({ kind: 'lesson', lesson: 'spread' });
    const alike = lipReport(session('lips:hidden', [trial('가', ['가', '카', '하', '아'], '하'), trial('고', ['고', '코', '호', '오'], '고'), trial('가', ['가', '바'])]));
    expect(nextLipStep('hidden', alike, empty)).toEqual({ kind: 'listen' });
  });
});
