import { describe, expect, it } from 'vitest';
import { dueLips, hitAnswer, hitLip, lipForecast, lipReviewId, missLip, type LipReviewItem } from './lipsReview';

const T0 = new Date(2026, 11, 9, 15, 0).getTime();
const day = (n: number, h = 10) => new Date(2026, 11, 9 + n, h, 0).getTime();

describe('입으로 볼 것: 1·3·7일 대기열', () => {
  it('놓치면 다음 날, 맞힐 때마다 3일·7일 뒤, 세 번 맞히면 빠진다', () => {
    let q: LipReviewItem[] = missLip([], { say: '오', vs: '우', from: 'lips' }, T0);
    expect(q).toHaveLength(1);
    expect(q[0]!.due).toBe(new Date(2026, 11, 10).getTime());
    expect(dueLips(q, T0)).toHaveLength(0);
    expect(dueLips(q, day(1))).toHaveLength(1);

    q = hitLip(q, q[0]!.id, day(1));
    expect(q[0]!.step).toBe(1);
    expect(q[0]!.due).toBe(new Date(2026, 11, 13).getTime());
    q = hitLip(q, q[0]!.id, day(4));
    expect(q[0]!.due).toBe(new Date(2026, 11, 20).getTime());
    q = hitLip(q, q[0]!.id, day(11));
    expect(q).toHaveLength(0);
  });

  it('날이 오기 전에 맞힌 것은 복습으로 세지 않는다', () => {
    const q = missLip([], { say: '성함이 어떻게 되세요', show: '성함이 어떻게 되세요?', from: 'hospital' }, T0);
    expect(hitLip(q, q[0]!.id, T0 + 3_600_000)).toBe(q);
  });

  it('다시 놓치면 처음 간격으로 돌아가고 놓친 횟수가 쌓인다', () => {
    let q = missLip([], { say: '오', vs: '우', from: 'lips' }, T0);
    q = hitLip(q, q[0]!.id, day(1));
    q = missLip(q, { say: '우', vs: '오', from: 'lips' }, day(2));
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ step: 0, misses: 2, say: '우', vs: '오', added: T0 });
    expect(q[0]!.due).toBe(new Date(2026, 11, 12).getTime());
  });

  it('짝은 순서와 상관없이 하나다', () => {
    expect(lipReviewId('오', '우')).toBe(lipReviewId('우', '오'));
    expect(lipReviewId('오')).not.toBe(lipReviewId('오', '우'));
  });

  it('맞힌 문제가 시험한 것만 앞으로 보낸다(짝은 두 말이 다 보기에 있을 때)', () => {
    let q = missLip([], { say: '오', vs: '우', from: 'lips' }, T0);
    q = missLip(q, { say: '번호표 뽑으셨어요', from: 'bank' }, T0);
    const later = day(1);
    // 보기에 '우'가 없으면 오·우 짝을 시험하지 않았다
    expect(hitAnswer(q, '오', ['오', '아'], later)).toBe(q);
    const a = hitAnswer(q, '우', ['오', '우'], later);
    expect(a.find((x) => x.vs)!.step).toBe(1);
    const b = hitAnswer(q, '번호표 뽑으셨어요', ['번호표 뽑으셨어요', '신분증 보여 주세요', '처음 오셨어요'], later);
    expect(b.find((x) => !x.vs)!.step).toBe(1);
  });

  it('예보: 날마다 다시 나올 수, 지난 것은 오늘에', () => {
    let q = missLip([], { say: '오', vs: '우', from: 'lips' }, day(-3));
    q = missLip(q, { say: '신분증 보여 주세요', from: 'hospital' }, T0);
    expect(lipForecast(q, T0, 7)).toEqual([1, 1, 0, 0, 0, 0, 0]);
  });
});
