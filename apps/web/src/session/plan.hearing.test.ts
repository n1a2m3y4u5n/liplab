import { describe, expect, it } from 'vitest';
import type { Profile } from '../state/profile';
import type { SessionLog, TrialLog } from '../state/practice';
import { LADDER, entryStep, todayPlan } from './plan';

/** The audiogram may reorder/emphasise sets inside today's step — and nothing else (hearing/audibility). */
const GRID = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
const ag = (db: number[]): NonNullable<Profile['audiogram']> => GRID.map((hz, i) => ({ hz, left: db[i], right: db[i] }));
const STEEP = ag([20, 20, 30, 55, 70, 80, 85, 90]);
const FLAT = ag([30, 30, 30, 30, 30, 30, 30, 30]);
const NOW = new Date(2026, 11, 9, 10).getTime();

const trial = (o: Partial<TrialLog>): TrialLog => ({
  at: 1, contrast: 'ㅆ·ㅉ·ㄲ', options: ['사', '싸'], answer: '사', picked: '사', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const log = (trials: TrialLog[], i = 0, unit = 's-j-ch'): SessionLog => ({ id: `s${i}`, unit, title: 't', focus: 'f', startedAt: i, endedAt: i + 1, trials, effort: null });

/** a history that puts a band-3 learner on step `id` (every earlier step from the entry familiar) */
function historyAt(id: string): SessionLog[] {
  const target = LADDER.findIndex((s) => s.id === id);
  const voices = ['f1', 'm1'] as const;
  const trials = LADDER.slice(entryStep(3), target).flatMap((st) =>
    st.sets.flatMap((set) => set.flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: set, answer, picked: answer, voice: voices[k % 2]! })))));
  return [log(trials.length ? trials : [trial({})])];
}
const strip = <T extends { hearing?: unknown; step: { sets: string[][] } }>(p: T) => ({ ...p, hearing: undefined, hearingModel: undefined, step: { ...p.step, sets: undefined } });
/** The plan also hands the audiogram's model to the deck's learner model (a prior, session/deck); set it aside here. */
const bare = <T,>(p: T) => ({ ...p, hearingModel: undefined });

describe('todayPlan with an audiogram', () => {
  it('changes nothing without an audiogram, on the first session, with a CI, or when the step’s sets hardly differ', () => {
    const hist = historyAt('aspirated');
    const plain = todayPlan({ band: 3, minutes: 10 }, hist, NOW);
    expect(plain.hearing ?? null).toBeNull();
    for (const extra of [{ audiogram: null }, { audiogram: STEEP, device: 'ci-both' as const }, { audiogram: FLAT }]) {
      expect(bare(todayPlan({ band: 3, minutes: 10, ...extra }, hist, NOW))).toEqual(plain);
    }
    // 첫 연습: 강조·순서는 그대로 두고, ㅅ가 빗금 안이면 ㅅ 묶음만 그 단계 끝으로 미룬다(언어재활사 3차 채점 4번).
    // 단계·문항 수·이유 줄은 같다. ㅅ가 빗금 밖(15dB 평탄)이거나 인공와우면 아무것도 바꾸지 않는다
    const first = todayPlan({ band: 3, minutes: 10, audiogram: STEEP }, [], NOW);
    const none = todayPlan({ band: 3, minutes: 10 }, [], NOW);
    expect(first.heldBack).toEqual([['사', '다'], ['마', '사', '다']]);
    expect(first.step.sets).toEqual([['마', '바'], ['나', '다']]);
    expect(first.step.focus).toBe('ㅁ·ㄷ');
    expect(bare({ ...first, step: none.step, heldBack: [] })).toEqual(none);
    expect(bare(todayPlan({ band: 3, minutes: 10, audiogram: ag([15, 15, 15, 15, 15, 15, 15, 15]) }, [], NOW))).toEqual(none);
    expect(bare(todayPlan({ band: 3, minutes: 10, audiogram: STEEP, device: 'ci-both' }, [], NOW))).toEqual(none);
  });

  it('ㅅ 묶음은 그 단계의 다른 소리가 다 익숙해지면 돌아온다', () => {
    const voices = ['f1', 'm1'] as const;
    const known = (sets: string[][]) => sets.flatMap((set) => set.flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: set, answer, picked: answer, voice: voices[k % 2]! }))));
    const early = todayPlan({ band: 3, minutes: 10, audiogram: STEEP }, [log(known([['마', '바']]), 0, 'manner')], NOW);
    expect(early.step.sets.some((s) => s.includes('사'))).toBe(false);
    const late = todayPlan({ band: 3, minutes: 10, audiogram: STEEP }, [log(known([['마', '바'], ['나', '다']]), 0, 'manner')], NOW);
    expect(late.step.id).toBe('manner');
    expect(late.heldBack).toEqual([]);
    expect(late.step.sets.some((s) => s.includes('사'))).toBe(true);
  });

  it('hands the deck the audiogram model only when there is a usable audiogram (none for a CI or no audiogram)', () => {
    const hist = historyAt('aspirated');
    expect(todayPlan({ band: 3, minutes: 10 }, hist, NOW).hearingModel).toBeUndefined();
    expect(todayPlan({ band: 3, minutes: 10, audiogram: null }, hist, NOW).hearingModel).toBeUndefined();
    expect(todayPlan({ band: 3, minutes: 10, audiogram: STEEP, device: 'ci-both' }, hist, NOW).hearingModel).toBeUndefined();
    expect(todayPlan({ band: 3, minutes: 10, audiogram: FLAT }, hist, NOW).hearingModel?.sii).toBeGreaterThan(0);
    expect(todayPlan({ band: 3, minutes: 10, audiogram: STEEP }, [], NOW).hearingModel).toBeDefined();
  });

  it('only reorders and repeats sets inside the same step; band, step, counts and copy stay', () => {
    const hist = historyAt('aspirated');
    const plain = todayPlan({ band: 3, minutes: 10 }, hist, NOW);
    const p = todayPlan({ band: 3, minutes: 10, audiogram: STEEP, device: 'ha-both' }, hist, NOW);
    expect(p.step.id).toBe('aspirated');
    expect(strip(p)).toEqual(strip(plain));
    const uniq = [...new Set(p.step.sets.map((s) => s.join('/')))].sort();
    expect(uniq).toEqual(LADDER.find((s) => s.id === 'aspirated')!.sets.map((s) => s.join('/')).sort());
    expect(p.step.sets).toHaveLength(plain.step.sets.length + 1);
    expect(p.hearing!.emphasis).toEqual(p.step.sets[0]);
    expect(p.step.sets.at(-1)).toEqual(p.hearing!.emphasis);
    expect(p.hearing!.note).toContain('청력검사가 아니에요');
    expect(p.hearing!.note).toContain('보청기');
    expect(p.hearing!.note).not.toMatch(/진단|치료|청력 개선|정상|정확도/);
  });

  it('never changes which step is current (mastery reads the ladder, not the audiogram)', () => {
    const audiograms = [STEEP, FLAT, ag([80, 75, 65, 45, 35, 30, 30, 30]), ag([10, 10, 15, 25, 40, 50, 40, 30]), ag([90, 95, 100, 110, 120, 120, 120, 120])];
    for (const id of ['s-j-ch', 'aspirated', 'tense', 'finals']) {
      const hist = historyAt(id);
      for (const band of [1, 2, 3, 4] as const) {
        const plain = todayPlan({ band, minutes: 10 }, hist, NOW);
        for (const audiogram of audiograms) {
          const p = todayPlan({ band, minutes: 10, audiogram }, hist, NOW);
          expect([p.stepIndex, p.step.id, p.counts, p.items, p.noise?.start]).toEqual([plain.stepIndex, plain.step.id, plain.counts, plain.items, plain.noise?.start]);
        }
      }
    }
  });

  it('leaves the first step alone (its sets are also the warm-up)', () => {
    const hist = [log([trial({ options: ['아', '우'], answer: '아', picked: '아' })], 0, 'detect')];
    const p = todayPlan({ band: 1, minutes: 10, audiogram: STEEP }, hist, NOW);
    expect(p.step.id).toBe('detect');
    expect(p.hearing ?? null).toBeNull();
    expect(p.step.sets).toEqual(LADDER[0]!.sets);
  });
});
