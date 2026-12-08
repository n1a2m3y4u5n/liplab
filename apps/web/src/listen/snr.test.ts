import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from '../state/practice';
import { fmtSnr, nextSnr, replay, SNR, snrStart, snrWords, startTrack, stepsOf, type SnrTrack } from './snr';

const run = (oks: boolean[], from: SnrTrack = startTrack()) => {
  const levels: number[] = [];
  let t = from;
  for (const ok of oks) {
    levels.push(t.level);
    t = nextSnr(t, ok);
  }
  return { levels, end: t };
};

describe('L6 소음: the adaptive SNR rule (2-down-1-up)', () => {
  it('starts at +10 dB, floor 0, ceiling +15, 3 dB steps then 2 dB', () => {
    expect(SNR).toMatchObject({ start: 10, floor: 0, ceil: 15, big: 3, small: 2, down: 2 });
    expect(startTrack().level).toBe(10);
  });

  it('two in a row make it harder, one miss makes it easier', () => {
    const { levels, end } = run([true, true, true, true, false]);
    expect(levels).toEqual([10, 10, 7, 7, 4]);
    expect(end.level).toBe(7); // the miss at +4 → 3 dB easier (no turn before it)
  });

  it('a single right answer does not move the level', () => {
    expect(nextSnr(startTrack(), true).level).toBe(10);
    expect(nextSnr(startTrack(), true).streak).toBe(1);
  });

  it('a miss resets the streak', () => {
    const t = nextSnr(nextSnr(startTrack(), true), false);
    expect(t.streak).toBe(0);
    expect(nextSnr(t, true).level).toBe(t.level);
  });

  it('switches to 2 dB steps after the first turn', () => {
    // down 3 (to 7), up 3 (turn → 10), then down by 2
    const { levels } = run([true, true, false, true, true, true]);
    expect(levels).toEqual([10, 10, 7, 10, 10, 8]);
  });

  it('never goes below 0 dB or above +15 dB', () => {
    expect(run(Array(30).fill(true)).end.level).toBe(0);
    expect(run(Array(30).fill(false)).end.level).toBe(15);
  });

  it('replays a logged session to where it ended, ignoring retests', () => {
    const end = replay([
      { snr: 10, ok: true }, { snr: 10, ok: true }, { snr: 7, ok: false }, { snr: 7, ok: true, retest: true }, { snr: 10, ok: true },
    ]);
    expect(end?.level).toBe(10);
    expect(replay([])).toBeNull();
  });

  it('regroups keyword trials into one showing (every keyword = ok)', () => {
    const t = (contrast: string, at: number, correct: boolean, snr?: number): TrialLog => ({
      at, contrast, options: ['물', '불'], answer: '물', picked: correct ? '물' : '불', correct, retest: false, hinted: false, ms: 1, voice: 'f1', ...(snr === undefined ? {} : { snr }),
    });
    const steps = stepsOf({ trials: [t('n-s-01.1', 1, true, 10), t('n-s-01.2', 1, false, 10), t('n-p-01.1', 2, true, 10), t('x.1', 3, true)] });
    expect(steps).toEqual([{ snr: 10, ok: false, retest: false }, { snr: 10, ok: true, retest: false }]);
  });

  it('a new session starts 3 dB easier than where the last one ended (+10 the first time)', () => {
    expect(snrStart([])).toBe(10);
    const trials = [10, 10, 7, 7].map((snr, i): TrialLog => ({
      at: i + 1, contrast: `n-s-0${i + 1}.1`, options: ['물', '불'], answer: '물', picked: '물', correct: true, retest: false, hinted: false, ms: 1, voice: 'f1', snr,
    }));
    const log: SessionLog = { id: 'u1', unit: 'l6:noise', title: '실생활 · 소음', focus: '소음', startedAt: 1, endedAt: 9, effort: null, trials };
    // four right in a row from +10: 10 → 7 → 4; next session starts at +7
    expect(snrStart([log])).toBe(7);
    expect(snrStart([{ ...log, unit: 'l6:phone' }])).toBe(10);
  });

  it('says the level plainly', () => {
    expect(fmtSnr(6)).toBe('+6 dB');
    expect(fmtSnr(0)).toBe('0 dB');
    expect(snrWords(6)).toBe('말소리가 떠드는 소리보다 6 dB 커요');
    expect(snrWords(0)).toBe('말소리와 떠드는 소리가 같은 크기예요');
  });
});
