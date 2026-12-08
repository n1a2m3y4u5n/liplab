import { describe, expect, it } from 'vitest';
import { listeningOnly, phonemeMastery, trackOf, type SessionLog, type TrialLog } from './practice';
import { attempts, itemHistory, nextUnitStep, stepProgress, suggestedStep, unitProgress, unitReport, UNIT_FAMILIAR } from './units';

const DAY = 86_400_000;
let seq = 0;
const T = (contrast: string, correct: boolean, at: number, o: Partial<TrialLog> = {}): TrialLog => ({
  at, contrast, options: ['밥', '방'], answer: '밥', picked: correct ? '밥' : '방', correct, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const S = (unit: string, trials: TrialLog[], day = 0): SessionLog => ({
  id: `s${seq++}`, unit, title: '낱말 · 1음절', focus: '1음절', startedAt: day * DAY, endedAt: day * DAY + 60_000, trials, effort: null,
});
/** n first-try word items w1-01.., `ok` of them right */
const words = (n: number, ok: number, day = 0, from = 1) =>
  Array.from({ length: n }, (_, i) => T(`w1-${String(from + i).padStart(2, '0')}`, i < ok, day * DAY + 1000 + i));

describe('unit track', () => {
  it('is its own track, kept out of listening mastery like lipreading', () => {
    expect(trackOf({ unit: 'l4:w1' })).toBe('unit');
    expect(trackOf({ unit: 'l7:time' })).toBe('unit');
    expect(trackOf({ unit: 's-j-ch' })).toBe('listen');
    expect(trackOf({ unit: 'lips:round' })).toBe('lips');
    const unitLog = S('l4:w1', [T('w1-01', true, 1, { options: ['사', '자'], answer: '사', picked: '사', contrast: 'w1-21' })]);
    expect(listeningOnly([unitLog])).toEqual([]);
    expect(phonemeMastery([unitLog])).toEqual({});
  });
});

describe('unit progress', () => {
  it('regroups keyword and number trials into one attempt per showing', () => {
    const s = S('l5:sentence', [
      T('s-01.1', false, 10), T('s-01.2', true, 10),
      T('s-02.1', true, 20),
      T('s-01.1', true, 30, { retest: true }), T('s-01.2', true, 30, { retest: true }),
    ]);
    expect(attempts(s).map((a) => [a.item, a.ok, a.retest, a.hit, a.total])).toEqual([
      ['s-01', false, false, 1, 2], ['s-02', true, false, 1, 1], ['s-01', true, true, 2, 2],
    ]);
    expect(unitReport(s)).toEqual({ firsts: 2, firstOk: 1, parts: { hit: 2, total: 3 }, retests: 1, retestOk: 1, missed: ['s-01'] });
  });

  it('becomes familiar after enough items, two sessions and a strong recent run', () => {
    const one = [S('l4:w1', words(10, 10, 0))];
    expect(stepProgress(one, 'L4', 'w1', 30).state).toBe('practising'); // one session is not enough
    const two = [...one, S('l4:w1', words(10, 9, 1, 11), 1)];
    const p = stepProgress(two, 'L4', 'w1', 30);
    expect(p).toMatchObject({ sessions: 2, seen: 20, state: 'familiar', recentAcc: 0.9 });
    const weak = [...one, S('l4:w1', words(10, 7, 1, 11), 1)];
    expect(stepProgress(weak, 'L4', 'w1', 30).state).toBe('practising'); // 7/10 recent < 80 %
    expect(stepProgress([], 'L4', 'w1', 30).state).toBe('new');
    expect(UNIT_FAMILIAR.recentAcc).toBe(0.8);
  });

  it('a small step needs only as many items as it has', () => {
    const s = [S('l4:w3', words(4, 4, 0)), S('l4:w3', words(4, 4, 1), 1)];
    expect(stepProgress(s, 'L4', 'w3', 4).state).toBe('familiar');
  });

  it('retests never count toward familiar', () => {
    const s = [S('l4:w1', words(10, 0, 0)), S('l4:w1', words(10, 10, 1).map((t) => ({ ...t, retest: true })), 1)];
    expect(stepProgress(s, 'L4', 'w1', 30)).toMatchObject({ recentAcc: 0, state: 'practising' });
  });

  it('keeps per-item history for the next deck', () => {
    const h = itemHistory([S('l4:w1', words(2, 1, 0)), S('l4:w1', [T('w1-02', true, DAY + 5)], 1)], 'L4');
    expect(h.get('w1-01')).toEqual({ n: 1, lastAt: 1000, lastOk: true });
    expect(h.get('w1-02')).toEqual({ n: 2, lastAt: DAY + 5, lastOk: true });
  });

  it('suggests one next step', () => {
    const weak = S('l4:w1', words(10, 4, 0));
    const prog = unitProgress([weak], 'L4', { w1: 30, w2: 31, w3: 19 });
    expect(nextUnitStep('L4', 'w1', unitReport(weak), prog)).toEqual({ kind: 'slower', step: 'w1' });
    const ok = S('l4:w1', words(10, 8, 0));
    expect(nextUnitStep('L4', 'w1', unitReport(ok), unitProgress([ok], 'L4', { w1: 30, w2: 31, w3: 19 }))).toEqual({ kind: 'again', step: 'w1' });
    const done = [S('l4:w1', words(10, 10, 0)), S('l4:w1', words(10, 10, 1, 11), 1)];
    const p2 = unitProgress(done, 'L4', { w1: 30, w2: 31, w3: 19 });
    expect(nextUnitStep('L4', 'w1', unitReport(done[1]!), p2)).toEqual({ kind: 'next', step: 'w2' });
    expect(suggestedStep('L4', p2)).toBe('w2');
    expect(suggestedStep('L4', unitProgress([], 'L4', { w1: 0, w2: 5, w3: 0 }))).toBe('w2'); // skips steps with no recordings
  });
});
