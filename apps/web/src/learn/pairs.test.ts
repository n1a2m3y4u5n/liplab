import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog, Voice } from '../state/practice';
import { LADDER_PAIRS, familiarPairs, optionsSpan, pairMastery, stepPairs } from './pairs';

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 1, 10).getTime();
const T = (o: Partial<TrialLog>): TrialLog => ({
  at: 0, contrast: 'ㅅ·ㅈ·ㅊ', options: ['사', '자'], answer: '사', picked: '사', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
let seq = 0;
const S = (day: number, trials: Partial<TrialLog>[], unit = 's-j-ch'): SessionLog => {
  const start = T0 + day * DAY;
  return { id: `p${seq++}`, unit, title: '', focus: 'ㅅ·ㅈ·ㅊ', startedAt: start, endedAt: start + 600_000, trials: trials.map((t, i) => T({ at: start + i * 1000, ...t })), effort: null };
};
/** n번 맞힌 사/자 문항(목소리 둘을 번갈아) */
const right = (n: number, options = ['사', '자'], voices: Voice[] = ['f1', 'm1']): Partial<TrialLog>[] =>
  Array.from({ length: n }, (_, i) => ({ options, answer: options[i % options.length]!, picked: options[i % options.length]!, voice: voices[i % voices.length]! }));

describe('익숙한 짝', () => {
  it('사다리 단계 묶음에서 짝을 만든다(음절 수 묶음은 뺀다, 셋 묶음은 세 짝)', () => {
    const keys = LADDER_PAIRS.map((p) => p.key);
    expect(keys).toContain('사/자');
    expect(keys).toContain('자/차');
    expect(keys).not.toContain('배/배추');
    // 셋 묶음 마/사/다는 세 짝(사다리 묶음이 바뀌어도 이 셋은 들어 있다)
    const manner = LADDER_PAIRS.filter((p) => p.steps.includes('manner')).map((p) => p.key);
    expect(manner).toEqual(expect.arrayContaining(['다/마', '다/사', '마/사']));
  });

  it('들어 본 적 없으면 아직, 기준을 넘으면 익숙해요', () => {
    expect(familiarPairs(pairMastery([]))).toBe(0);
    const stats = pairMastery([S(0, right(12))]);
    expect(stats.get('사/자')!.state).toBe('familiar');
    expect(stats.get('사/차')!.state).toBe('new');
    expect(familiarPairs(stats)).toBe(1);
  });

  it('목소리가 하나뿐이면 아직 익숙해요가 아니다', () => {
    const stats = pairMastery([S(0, right(12, ['사', '자'], ['f1']))]);
    expect(stats.get('사/자')!.state).toBe('practicing');
  });

  it('소리 하나가 익숙해도 다른 짝은 따로 센다(마/사에서 ㅅ를 잘 골라도 사/자는 아직)', () => {
    const stats = pairMastery([S(0, right(12, ['마', '사']), 'manner')]);
    expect(stats.get('마/사')!.state).toBe('familiar');
    expect(stats.get('사/자')!.state).toBe('new');
    const total = (id: string) => LADDER_PAIRS.filter((p) => p.steps.includes(id)).length;
    expect(stepPairs(stats, 'manner')).toEqual({ familiar: 1, total: total('manner') });
    expect(stepPairs(stats, 's-j-ch')).toEqual({ familiar: 0, total: total('s-j-ch') });
    expect(total('s-j-ch')).toBe(9); // 사/자/차, 소/조/초, 시/지/치
  });

  it('셋 묶음에서 틀리면 실제로 고른 쪽과의 짝만 틀림으로 센다', () => {
    const miss = Array.from({ length: 10 }, (_, i) => ({ options: ['사', '자', '차'], answer: '사', picked: '자', correct: false, voice: (i % 2 ? 'm1' : 'f1') as Voice }));
    const stats = pairMastery([S(0, miss)]);
    expect(stats.get('사/자')!.n).toBe(10);
    expect(stats.get('사/차')!.n).toBe(0);
  });

  it('익숙해진 날을 남기고, 두 번 연달아 기준 아래면 내려간다', () => {
    const wrong = (n: number) => Array.from({ length: n }, (_, i) => ({ answer: '사', picked: '자', correct: false, voice: (i % 2 ? 'm1' : 'f1') as Voice }));
    const a = S(0, right(12));
    expect(pairMastery([a]).get('사/자')!.familiarAt).toBe(a.endedAt);
    expect(pairMastery([a, S(1, wrong(10))]).get('사/자')!.state).toBe('familiar'); // 한 번은 버틴다
    expect(pairMastery([a, S(1, wrong(10)), S(2, wrong(10))]).get('사/자')!.state).toBe('practicing');
  });
});

describe('보기 수', () => {
  it('첫 연습과 마지막 연습에서 가장 많이 나온 보기 개수', () => {
    expect(optionsSpan([])).toBeNull();
    const first = S(0, right(8));
    const last = S(3, [...right(6, ['사', '자', '차']), ...right(2)]);
    expect(optionsSpan([last, first])).toEqual({ from: 2, to: 3 });
  });
});
