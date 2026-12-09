import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from '../state/practice';
import {
  LADDER, REST, SEGMENT_LABEL, goalLine, masteryIn, nextGoal, restLine, restNoteIdea, restingSets,
  snrTrack, soundAcrossSteps, stepKey, stepMastery, summarizeStep, todayPlan,
} from './plan';
import { buildDeck } from './deck';
import { phonemeMastery, summarize, targetPhoneme } from '../state/practice';
import type { UnsureLog, WithUnsure } from './unsure';

/** 고치기 4차(3차 전문가 채점): 모르겠어요 셈, 소리+수업 익숙해짐, 쉬어 가는 짝, 마침 화면 숫자와 다음 목표 */
const NOW = new Date(2026, 11, 9, 10).getTime();
const DAY = 86_400_000;
const VOICES3 = ['f1', 'm1', 'f2'] as const;
const trial = (o: Partial<TrialLog>): TrialLog => ({
  at: 1, contrast: 'ㅅ·ㅈ·ㅊ', options: ['소', '조', '초'], answer: '조', picked: '조', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const log = (trials: TrialLog[], i = 0): SessionLog => ({ id: `s${i}`, unit: 's-j-ch', title: 't', focus: 'ㅅ·ㅈ·ㅊ', startedAt: i, endedAt: i + 1, trials, effort: null });
const un = (o: Partial<UnsureLog>): UnsureLog => ({ at: 1, answer: '사', options: ['사', '자'], voice: 'f1', contrast: 'ㅅ·ㅈ·ㅊ', ...o });
const withU = (trials: TrialLog[], unsure: UnsureLog[], o: Partial<SessionLog> = {}): WithUnsure => ({ ...log(trials), ...o, unsure });

describe('사다리 이름과 연습 구간 이름(같이 쓰는 이름)', () => {
  it('수업 이름은 이름 표 그대로, 글자 묶음은 focus 칸에', () => {
    const names = Object.fromEntries(LADDER.map((s) => [s.id, s.title]));
    expect(names).toEqual({
      detect: '말소리 알아차리기', vowels: '큰 모음 구별', 'o-u': '둥근 모음 구별', manner: '소리 내는 방식 구별', place: '소리 나는 자리 구별',
      's-j-ch': '높은 소리 구별', aspirated: '거센소리 구별', tense: '된소리 구별', finals: '받침 구별',
    });
    for (const s of LADDER) expect(s.title).not.toMatch(/[ㄱ-ㅣ]|첫소리 구별/);
    expect(LADDER.find((s) => s.id === 'manner')!.focus).toBe('ㅁ·ㅅ·ㄷ');
  });
  it('구간 이름: 가볍게 시작, 본 연습(몸풀기·핵심은 쓰지 않는다)', () => {
    expect(SEGMENT_LABEL).toEqual({ warm: '가볍게 시작', core: '본 연습', review: '섞인 복습', close: '마무리' });
  });
  it('방식 묶음은 자리가 같은 코 울림 짝부터(마/바, 나/다 → 사/다 → 마/사/다)', () => {
    expect(LADDER.find((s) => s.id === 'manner')!.sets).toEqual([['마', '바'], ['나', '다'], ['사', '다'], ['마', '사', '다']]);
  });
});

describe("'모르겠어요'는 보기 수 분의 1로 센다(언어재활사 3차 채점 1번)", () => {
  // 확실할 때만 골라 90%(10번 중 9번), 나머지 10번은 모르겠어요
  const picked = Array.from({ length: 10 }, (_, k) => trial({ at: NOW + k * 2, options: ['사', '자'], answer: '사', picked: k === 0 ? '자' : '사', correct: k !== 0, voice: k % 2 ? 'm1' : 'f1' }));
  const unsure = Array.from({ length: 10 }, (_, k) => un({ at: NOW + k * 2 + 1, voice: k % 2 ? 'm1' : 'f1' }));
  it('모르겠어요는 0점이 아니라 찍기 기댓값이고, 소리 + 수업 셈에도 같이 든다(90% 시험 본문은 plan.test.ts)', () => {
    const m = phonemeMastery([withU(picked, unsure)]).s!;
    expect(m.acc).toBeGreaterThan(0.55); // 2지 0.5
    expect(stepMastery([withU(picked, unsure)])[stepKey('s-j-ch', 's')]!.state).toBe('practicing');
  });
  it('찍는 것보다 손해가 아니다: 2지 0.5, 3지 1/3', () => {
    expect(phonemeMastery([withU([], [un({ at: 1 })])]).s!.acc).toBeCloseTo(0.5, 6);
    expect(phonemeMastery([withU([], [un({ at: 1, options: ['사', '자', '차'] })])]).s!.acc).toBeCloseTo(1 / 3, 6);
  });
  it('기록·나의 문항 수에도 든다: 마침 화면과 같은 분모', () => {
    const s = summarize(withU(picked, unsure));
    expect(s).toMatchObject({ items: 20, correctFirst: 9, unsure: 10, focusItems: 20, focusUnsure: 10 });
    expect(s.confusion).toEqual({ answer: '사', picked: '자', n: 1 }); // 모르겠어요는 헷갈린 짝이 아니다
  });
  it('잡음 속 모르겠어요는 잡음 추적에 못 맞힘으로 들어가 다음 문항이 조금 쉬워진다', () => {
    const base = log([trial({ at: 1, snr: 6 })]);
    const t0 = snrTrack([base]);
    const t1 = snrTrack([withU([trial({ at: 1, snr: 6 })], [un({ at: 2, snr: 6 })])]);
    expect(t1.state.trials).toBe(t0.state.trials + 1);
    expect(t1.state.lastDir).toBe(1); // +1 = 쉬운 쪽
  });
});

describe('익숙해짐은 소리 + 수업 단위(언어재활사 3차 채점 3번)', () => {
  const voices = ['f1', 'm1'] as const;
  const known = (sets: string[][]) => sets.flatMap((set) => set.flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: set, answer, picked: answer, voice: voices[k % 2]! }))));
  const manner: SessionLog = { ...log(known([['사', '다'], ['마', '바'], ['나', '다']]), 0), unit: 'manner' };
  // 높은 소리에서는 ㅅ가 우연 수준(두 연습 연달아)
  const chance = (i: number): SessionLog => ({
    ...log(Array.from({ length: 12 }, (_, k) => trial({ at: i * 100 + k, options: ['사', '자', '차'], answer: '사', picked: k % 3 ? '차' : '사', correct: !(k % 3), voice: voices[k % 2]! })), i),
    unit: 's-j-ch',
  });
  it('방식에서 익힌 ㅅ는 높은 소리의 ㅅ를 미리 채우지 않는다', () => {
    const sm = stepMastery([manner]);
    expect(sm[stepKey('manner', 's')]!.state).toBe('familiar');
    expect(sm[stepKey('s-j-ch', 's')]).toBeUndefined();
    expect(masteryIn('manner', sm).s!.state).toBe('familiar');
    expect(masteryIn('s-j-ch', sm)).toEqual({});
  });
  it('수업이 바뀌어 어려워져도 앞 수업의 익숙해짐은 그대로다(퇴보로 읽히지 않게)', () => {
    const hist = [manner, chance(1), chance(2)];
    expect(phonemeMastery(hist).s!.state).toBe('practicing'); // 소리 하나로 세면 '연습 중으로 돌아갔어요'
    const sm = stepMastery(hist);
    expect(sm[stepKey('manner', 's')]!.state).toBe('familiar');
    expect(sm[stepKey('s-j-ch', 's')]!.state).toBe('practicing');
  });
  it('소리 지도용: 소리마다 나오는 수업과 그 가운데 익숙한 수업', () => {
    const across = soundAcrossSteps([manner]);
    const withS = LADDER.filter((st) => st.sets.some((set) => set.some((a) => targetPhoneme(a, set) === 's'))).map((st) => st.id);
    expect(across.s!.steps).toEqual(withS);
    expect(across.s!.steps).toEqual(['manner', 's-j-ch', 'tense']);
    expect(across.s!.familiar).toEqual(['manner']);
  });
});

describe('쉬어 가는 짝과 단계 내리기(언어재활사 3차 채점 2번)', () => {
  const base = NOW - 2 * DAY;
  /** n번, `right`번마다 한 번 맞힘(1이면 다 맞힘), 놓치면 묶음의 마지막 음절을 고름, 목소리 셋을 돌아가며 */
  const tries = (set: string[], n: number, right: number, at0 = base, vs: readonly string[] = VOICES3) =>
    Array.from({ length: n }, (_, k) => {
      const ok = k % right === 0;
      return trial({ at: at0 + k * 1000, options: set, answer: set[0]!, picked: ok ? set[0]! : set.at(-1)!, correct: ok, voice: vs[k % vs.length] as TrialLog['voice'] });
    });
  const sjc = (trials: TrialLog[], at = base): SessionLog => ({ ...log(trials), unit: 's-j-ch', startedAt: at, endedAt: at + 60_000 });

  it('16번 이상, 목소리 셋 이상, 3지 45% 이하면 쉬어 간다', () => {
    const r = restingSets([sjc(tries(['사', '자', '차'], 18, 3))], NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ step: 's-j-ch', set: ['사', '자', '차'], n: 18, voices: 3, pair: ['사', '차'] });
    expect(r[0]!.rate).toBeCloseTo(6 / 18, 6);
    expect(r[0]!.until).toBe(r[0]!.since + REST.reopenDays * DAY);
  });
  it('조건이 하나라도 모자라면 쉬지 않는다: 15번, 목소리 둘, 2지 70%', () => {
    expect(restingSets([sjc(tries(['사', '자', '차'], 15, 3))], NOW)).toEqual([]);
    expect(restingSets([sjc(tries(['사', '자', '차'], 18, 3, base, ['f1', 'm1']))], NOW)).toEqual([]);
    const two = (rightOf10: number) => Array.from({ length: 20 }, (_, k) => {
      const ok = k % 10 < rightOf10;
      return trial({ at: base + k * 1000, options: ['사', '자'], answer: '사', picked: ok ? '사' : '자', correct: ok, voice: VOICES3[k % 3] });
    });
    expect(restingSets([sjc(two(6))], NOW)).toHaveLength(1); // 2지 60%는 쉰다
    expect(restingSets([sjc(two(7))], NOW)).toEqual([]);
  });
  it('힌트를 본 답은 세지 않고, 모르겠어요는 보기 수 분의 1로 센다', () => {
    const hinted = tries(['사', '자', '차'], 18, 3).map((t) => ({ ...t, hinted: true }));
    expect(restingSets([sjc(hinted)], NOW)).toEqual([]);
    const unsureOnly = Array.from({ length: 18 }, (_, k) => un({ at: base + k * 1000, options: ['사', '자', '차'], voice: VOICES3[k % 3] }));
    expect(restingSets([{ ...sjc([]), unsure: unsureOnly } as WithUnsure], NOW)).toHaveLength(1);
  });
  it('4주가 지나거나 조절·맵핑 노트가 새로 생기면 다시 열고, 그때부터 새로 센다', () => {
    const hist = [sjc(tries(['사', '자', '차'], 18, 3))];
    expect(restingSets(hist, NOW + 25 * DAY)).toHaveLength(1);
    expect(restingSets(hist, NOW + 27 * DAY)).toEqual([]);
    expect(restingSets(hist, NOW, [NOW - DAY])).toEqual([]);
    expect(restingSets(hist, NOW, [base - DAY])).toHaveLength(1); // 쉬기 전의 노트는 상관없다
    // 다시 연 뒤 몇 번 더 어려워도 16번이 다시 모일 때까지는 쉬지 않는다
    const after = { ...sjc(tries(['사', '자', '차'], 6, 3, NOW + 30 * DAY), NOW + 30 * DAY), id: 'later' };
    expect(restingSets([...hist, after], NOW + 31 * DAY)).toEqual([]);
  });
  it('단계 짝 절반 이상이 쉬어 가면 바로 앞 단계로 내리고, 이유 한 줄과 노트 제안을 준다', () => {
    const hist = [sjc([...tries(['사', '자', '차'], 18, 3), ...tries(['소', '조', '초'], 18, 3, base + 100_000)])];
    const p = todayPlan({ band: 3, minutes: 10 }, hist, NOW);
    expect(p.step.id).toBe('place');
    expect(p.stepBack?.from.id).toBe('s-j-ch');
    expect(p.stepBack?.rest.map((r) => r.set.join(''))).toEqual(['사자차', '소조초']);
    expect(p.why).toBe('ㅅ·ㅊ은 지금 소리만으로는 어려울 수 있어요. 더 큰 차이부터 다시 다져요.');
    expect(p.why).not.toMatch(/진단|치료|정상|합격|정확도/);
    expect(restLine(p.stepBack!.rest)).toBe(p.why);
    expect(restNoteIdea(p.stepBack!.rest)).toBe('다음 조절(맵핑) 때 ‘사와 차가 비슷하게 들려요’라고 말해 보기');
    expect(p.resting).toHaveLength(2);
  });
  it('절반이 안 되면 단계는 그대로, 쉬어 가는 짝만 본 연습에서 빠진다', () => {
    const hist = [sjc([...tries(['사', '자', '차'], 18, 3), ...tries(['사', '자'], 8, 1, base + 100_000)])];
    const p = todayPlan({ band: 3, minutes: 10 }, hist, NOW);
    expect(p.step.id).toBe('s-j-ch');
    expect(p.stepBack).toBeNull();
    expect(p.step.sets.map((s) => s.join(''))).toEqual(['사자', '소조초', '시지치']);
    for (let seed = 1; seed <= 5; seed++) {
      for (const d of buildDeck(p, hist, seed).filter((x) => x.seg === 'core')) expect([...d.options].sort().join('')).not.toBe(['사', '자', '차'].sort().join(''));
    }
  });
  it('학습 탭에서 직접 고르면 그 단계를 하되, 쉬어 가는 짝은 본 연습에서 뺀다', () => {
    const hist = [sjc([...tries(['사', '자', '차'], 18, 3), ...tries(['소', '조', '초'], 18, 3, base + 100_000)])];
    const p = todayPlan({ band: 3, minutes: 10 }, hist, NOW, 's-j-ch');
    expect(p.step.id).toBe('s-j-ch');
    expect(p.stepBack).toBeNull();
    expect(p.why).toContain('직접 고른 단계');
    expect(p.step.sets.map((s) => s.join(''))).toEqual(['사자', '시지치']);
  });
});

describe('마침 화면: 본 연습 숫자와 다음 목표(학습과학 3차 채점 4번, UX 리서처 4번)', () => {
  it('본 연습은 그 수업의 보기 묶음만, 가볍게 시작과 다른 수업의 복습 짝은 전체에만', () => {
    const l = withU(
      [
        trial({ at: 1, options: ['아', '이'], answer: '아', picked: '아' }), // 가볍게 시작
        trial({ at: 2, options: ['마', '바'], answer: '바', picked: '마', correct: false }),
        trial({ at: 3, options: ['사', '다'], answer: '사', picked: '사' }),
        trial({ at: 4, options: ['사', '자'], answer: '자', picked: '자' }), // 다른 수업의 복습 짝
        trial({ at: 5, options: ['마', '바'], answer: '바', picked: '바', retest: true }),
      ],
      [un({ at: 6, options: ['나', '다'], answer: '나' })],
      { unit: 'manner', focus: 'ㅁ·ㅅ·ㄷ' },
    );
    expect(summarizeStep(l)).toMatchObject({ items: 5, correctFirst: 3, focusItems: 3, focusCorrect: 1, focusUnsure: 1, retests: 1, retestOk: 1 });
    // 사다리 밖 기록은 예전처럼 글자 칸으로: ㅁ·ㅅ·ㄷ에 드는 첫 시도(사/다의 사, 사/자의 자는 아님)
    expect(summarizeStep({ ...l, unit: 'demo' }).focusItems).toBe(1);
  });
  it('아직 익숙하지 않은 소리 하나와 남은 조건을 한 줄로', () => {
    const voices = ['f1', 'm1'] as const;
    const trials = Array.from({ length: 12 }, (_, k) => {
      const miss = k >= 9;
      return trial({ at: k, options: ['바', '파'], answer: '파', picked: miss ? '바' : '파', correct: !miss, voice: voices[k % 2]! });
    });
    const l: SessionLog = { ...log(trials), unit: 'aspirated' };
    const g = nextGoal([l], l)!;
    expect(g).toMatchObject({ id: 'p', jamo: 'ㅍ', pair: ['파', '바'], missing: 'acc', trials: 12 });
    expect(goalLine(g)).toBe(`‘파/바’에서 ㅍ은 지금 ${Math.round(g.acc * 100)}%예요. 85%를 넘으면 익숙해져요.`);
    // 다 맞혔지만 8번이 안 되면 남은 수를
    const few: SessionLog = { ...log(trials.slice(0, 5).map((t) => ({ ...t, picked: '파', correct: true }))), unit: 'aspirated' };
    expect(goalLine(nextGoal([few], few)!)).toMatch(/3번 더 들으면 익숙해질 수 있어요\.$/);
    // 목소리 하나뿐이면
    const one: SessionLog = { ...log(trials.map((t) => ({ ...t, voice: 'f1' as const, picked: '파', correct: true }))), unit: 'aspirated' };
    expect(goalLine(nextGoal([one], one)!)).toMatch(/다른 목소리로도 들으면 익숙해져요\.$/);
    // 그 수업에서 들은 소리가 다 익숙하면 없다
    const done: SessionLog = { ...log(trials.map((t) => ({ ...t, picked: '파', correct: true }))), unit: 'aspirated' };
    expect(nextGoal([done], done)).toBeNull();
  });
});
