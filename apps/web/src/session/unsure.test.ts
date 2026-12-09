import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from '../state/practice';
import { coreObs, fitCore, predict, coreKeys, familyIn, UNSURE_WEIGHT } from '../listen/learner';
import { LADDER, recentConfusions } from './plan';
import { reviewCards } from './review';
import { unsureOf, type UnsureLog, type WithUnsure } from './unsure';

/** '모르겠어요'는 오답과 따로 남고(이 기기에만), 헷갈린 짝이 되지 않으며, 다음 문항 고르기에는 오답의 절반 무게로 쓰인다 */
const trial = (o: Partial<TrialLog>): TrialLog => ({
  at: 1, contrast: 'ㅁ·ㅅ·ㄷ', options: ['마', '다'], answer: '마', picked: '마', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const unsure = (o: Partial<UnsureLog>): UnsureLog => ({ at: 2, answer: '다', options: ['마', '다'], voice: 'm1', contrast: 'ㅁ·ㅅ·ㄷ', ...o });
const log = (trials: TrialLog[], u?: UnsureLog[]): WithUnsure => ({
  id: 's1', unit: 'manner', title: '방식 구별', focus: 'ㅁ·ㅅ·ㄷ', startedAt: 0, endedAt: 10, trials, effort: null, ...(u ? { unsure: u } : {}),
});

describe('모르겠어요', () => {
  it('연습 기록에서 다시 읽고, 없는 기록(서버에서 되살린 것 포함)에는 없다', () => {
    expect(unsureOf(log([trial({})]))).toEqual([]);
    expect(unsureOf(log([trial({})], [unsure({})]))).toHaveLength(1);
    expect(unsureOf({ ...log([trial({})]), unsure: 'x' } as unknown as SessionLog)).toEqual([]);
  });

  it('헷갈린 짝이 되지 않는다: 복습 카드도, 헷갈린 짝 목록도 없다', () => {
    const s = [log([trial({ at: 1 })], [unsure({ at: 2 }), unsure({ at: 3 })])] as SessionLog[];
    expect(reviewCards(s)).toEqual([]);
    expect(recentConfusions(s)).toEqual([]);
  });

  it('학습자 모델은 맞히지 못한 답으로, 오답의 절반 무게로 읽는다', () => {
    const base = log([trial({ at: 1 })]);
    const withU = log([trial({ at: 1 })], [unsure({ at: 2 })]);
    const a = coreObs([base], LADDER);
    const b = coreObs([withU], LADDER);
    expect(b).toHaveLength(a.length + 1);
    const u = b.find((o) => o.at === 2)!;
    expect(u.correct).toBe(false);
    expect(u.weight).toBe(UNSURE_WEIGHT);
    expect(UNSURE_WEIGHT).toBeLessThan(1);
    // '모르겠어요' 뒤에는 그 문항이 더 어렵게 보이고, 오답 뒤에는 그보다 더 어렵게 보인다
    const wrong = log([trial({ at: 1 }), trial({ at: 2, answer: '다', picked: '마', correct: false, voice: 'm1' })]);
    const keys = coreKeys('다', ['마', '다'], familyIn(LADDER, ['마', '다']));
    const p = (s: SessionLog) => predict(fitCore([s], LADDER), keys, 0.5);
    expect(p(withU)).toBeLessThan(p(base));
    expect(p(wrong)).toBeLessThan(p(withU));
  });
});
