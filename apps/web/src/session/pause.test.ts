import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from '../state/practice';
import { coreObs, TIRED_WEIGHT, UNSURE_WEIGHT } from '../listen/learner';
import { LADDER } from './plan';
import { PAUSE, pauseSignal, type PauseAnswer } from './pause';
import { pausedAtOf, type WithUnsure } from './unsure';

/** 쉬어 가기 신호(학습과학 3차 채점 8번): 최근 8문항이 앞보다 15%p 넘게 떨어지고 30% 넘게 느려질 때만 */
const a = (firstTry: boolean, ms: number, o: Partial<PauseAnswer> = {}): PauseAnswer => ({ firstTry, retest: false, ms, seg: 'core', ...o });
const steady = (n: number, rightEvery: number, ms: number) => Array.from({ length: n }, (_, k) => a(k % rightEvery !== 0, ms));

describe('쉬어 가기 신호', () => {
  it('앞 구간보다 정답률이 떨어지고 느려지면 한 번 묻는다', () => {
    const before = steady(10, 10, 1000); // 90%
    const tired = [a(true, 1600), a(false, 1700), a(false, 1500), a(true, 1800), a(false, 1400), a(true, 1650), a(false, 1550), a(true, 1700)]; // 50%, 1.6배
    const s = pauseSignal([...before, ...tired]);
    expect(s).not.toBeNull();
    expect(s!.before - s!.recent).toBeGreaterThan(PAUSE.drop);
    expect(s!.msRecent / s!.msBefore).toBeGreaterThan(PAUSE.slower);
  });
  it('느려지기만 하거나 틀리기만 하면, 또는 문항이 모자라면 묻지 않는다', () => {
    const before = steady(10, 10, 1000);
    expect(pauseSignal([...before, ...steady(8, 2, 1000)])).toBeNull(); // 틀리기만
    expect(pauseSignal([...before, ...steady(8, 10, 2000)])).toBeNull(); // 느려지기만
    expect(pauseSignal([...steady(7, 10, 1000), ...steady(8, 2, 2000)])).toBeNull(); // 앞 구간 7문항
  });
  it('가볍게 시작·마무리와 다시 듣기는 견주지 않는다', () => {
    const warm = Array.from({ length: 10 }, () => a(true, 800, { seg: 'warm' }));
    const retests = Array.from({ length: 10 }, () => a(true, 800, { retest: true }));
    expect(pauseSignal([...warm, ...retests, ...steady(8, 2, 2000)])).toBeNull();
  });
});

describe('쉬어 가기를 보고 이어 한 뒤의 오답은 학습자 모델이 절반만 믿는다', () => {
  const t = (o: Partial<TrialLog>): TrialLog => ({ at: 1, contrast: 'ㅁ·ㅅ·ㄷ', options: ['마', '바'], answer: '마', picked: '마', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o });
  const s: WithUnsure = {
    id: 's1', unit: 'manner', title: '소리 내는 방식 구별', focus: 'ㅁ·ㅅ·ㄷ', startedAt: 0, endedAt: 10, effort: null, pausedAt: 5,
    trials: [t({ at: 1, correct: false, picked: '바' }), t({ at: 6, correct: false, picked: '바' }), t({ at: 7 })],
    unsure: [{ at: 8, answer: '바', options: ['마', '바'], voice: 'm1', contrast: 'ㅁ·ㅅ·ㄷ' }],
  };
  it('신호 전 오답은 그대로, 뒤 오답과 모르겠어요는 절반, 맞힌 답은 그대로', () => {
    expect(pausedAtOf(s)).toBe(5);
    expect(pausedAtOf({ ...s, pausedAt: undefined } as SessionLog)).toBeNull();
    const w = Object.fromEntries(coreObs([s], LADDER).map((o) => [o.at, o.weight ?? 1]));
    expect(w[1]).toBe(1);
    expect(w[6]).toBe(TIRED_WEIGHT);
    expect(w[7]).toBe(1);
    expect(w[8]).toBe(UNSURE_WEIGHT * TIRED_WEIGHT);
  });
});
