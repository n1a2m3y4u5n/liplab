import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from '../state/practice';
import { LADDER, NOISE_START_DB, PLACED_MIN, WARM_START, entryStep, snrTrack, todayPlan, warmSets } from './plan';
import { buildDeck, deckSeed, ladderHearingPrior, refloor, voicesFor, widerSet } from './deck';
import { phonemeMastery, targetPhoneme } from '../state/practice';
import type { WithUnsure } from './unsure';

const NOW = new Date(2026, 11, 9, 10).getTime();
const trial = (o: Partial<TrialLog>): TrialLog => ({
  at: 1, contrast: 'ㅅ·ㅈ·ㅊ', options: ['소', '조', '초'], answer: '조', picked: '조', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const log = (trials: TrialLog[], i = 0): SessionLog => ({ id: `s${i}`, unit: 's-j-ch', title: 't', focus: 'ㅅ·ㅈ·ㅊ', startedAt: i, endedAt: i + 1, trials, effort: null });

describe('ladder content', () => {
  it('only uses syllables that have a recorded clip', () => {
    for (const step of LADDER) for (const set of step.sets) for (const syl of set) expect(voicesFor(syl), `${step.id}: ${syl}`).not.toHaveLength(0);
  });
});

describe('todayPlan', () => {
  it('starts each band at its entry step with a 5-minute first session', () => {
    expect(todayPlan({ band: 1, minutes: 10 }, []).step.id).toBe('detect');
    expect(todayPlan({ band: 2, minutes: 10 }, []).step.id).toBe('vowels');
    const p3 = todayPlan({ band: 3, minutes: 10 }, []);
    expect(p3.step.id).toBe('manner');
    expect(p3.first).toBe(true);
    expect(p3.minutes).toBe(5);
    expect(p3.items).toBe(12);
    expect(p3.counts).toEqual({ warm: 2, core: 9, review: 0, close: 1 });
  });
  it('turns listening off for eyes-first users but keeps a plan for the opt-in link', () => {
    const p = todayPlan({ band: 0, minutes: 5 }, []);
    expect(p.listening).toBe(false);
    expect(p.step.id).toBe('detect');
  });
  it('adds a review segment from recent confusions and uses the profile minutes after the first session', () => {
    const p = todayPlan({ band: 3, minutes: 10 }, [log([trial({ answer: '조', picked: '소', correct: false }), trial({ answer: '조', picked: '소', correct: false })])]);
    expect(p.first).toBe(false);
    expect(p.items).toBe(24);
    expect(p.counts.review).toBeGreaterThan(0);
    expect(p.counts.warm + p.counts.core + p.counts.review + p.counts.close).toBe(24);
    expect(p.confusion).toEqual({ answer: '조', picked: '소', n: 2 });
    expect(p.why).toContain('‘조’를 ‘소’로');
  });
  it('moves on once every sound of the step is familiar, past the ㅗ/ㅜ side step (언어재활사 3차 채점 4번)', () => {
    const voices = ['f1', 'm1'] as const;
    const trials = LADDER[1]!.sets.flatMap((set) => set.flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: set, answer, picked: answer, voice: voices[k % 2]! }))));
    expect(todayPlan({ band: 2, minutes: 5 }, [log(trials)]).step.id).toBe('manner');
    // ㅗ/ㅜ는 곁가지: 학습 탭에서 고르면 그대로 한다
    expect(todayPlan({ band: 2, minutes: 5 }, [log(trials)], NOW, 'o-u').step.id).toBe('o-u');
  });
  it('is not moved by lipreading practice (first listening session stays first, no review from lips misses)', () => {
    const lips = { ...log([trial({ answer: '조', picked: '소', correct: false }), trial({ answer: '조', picked: '소', correct: false })]), unit: 'lips:closed' };
    const p = todayPlan({ band: 3, minutes: 10 }, [lips]);
    expect(p.first).toBe(true);
    expect(p.confusion).toBeNull();
    expect(buildDeck(p, [lips], 1).some((x) => x.seg === 'review')).toBe(false);
  });
});

// 자음은 방식 → 위치 → 높은 소리(02-learning-design §4.1·§6.1 L3). 언어재활사 2차 채점: 첫 연습이 소리 지도 빗금 안의
// ㅅ·ㅈ·ㅊ였고, 그 앞의 방식·위치 단계가 없었다
describe('자음 사다리 순서와 시작 단계가 들어서는 자리', () => {
  const at = (id: string) => LADDER.findIndex((s) => s.id === id);
  it('방식·위치가 높은 소리 앞에 있고, 새 묶음은 모두 녹음이 있다', () => {
    expect(at('manner')).toBeLessThan(at('place'));
    expect(at('place')).toBeLessThan(at('s-j-ch'));
    expect(at('o-u')).toBeLessThan(at('manner'));
    for (const id of ['manner', 'place']) {
      const step = LADDER[at(id)]!;
      for (const set of step.sets) for (const syl of set) expect(voicesFor(syl).length, `${id}: ${syl}`).toBeGreaterThanOrEqual(4);
      // 한 단계 안의 짝은 모두 첫소리만 다르다(같은 모음 ㅏ)
      for (const set of step.sets) expect(new Set(set.map((x) => targetPhoneme(x, set))).size).toBe(set.length);
    }
  });
  it('3·4단계는 자음을 방식부터, 1·2단계는 들어서는 자리 그대로', () => {
    expect(entryStep(3)).toBe(at('manner'));
    expect(entryStep(4)).toBe(at('manner'));
    expect(todayPlan({ band: 4, minutes: 10 }, []).step.id).toBe('manner');
    expect(entryStep(1)).toBe(0);
    expect(entryStep(2)).toBe(at('vowels'));
    // 2단계 학습자는 ㅗ/ㅜ 다음에 방식, 위치를 거쳐 오른다
    const voices = ['f1', 'm1'] as const;
    const known = (ids: string[]) => LADDER.filter((s) => ids.includes(s.id)).flatMap((st) => st.sets.flatMap((set) => set.flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: set, answer, picked: answer, voice: voices[k % 2]! })))));
    expect(todayPlan({ band: 2, minutes: 10 }, [log(known(['vowels', 'o-u']))]).step.id).toBe('manner');
    expect(todayPlan({ band: 2, minutes: 10 }, [log(known(['vowels', 'o-u', 'manner']))]).step.id).toBe('place');
  });
  it('이미 연습하던 자리는 지킨다: 첫 시도가 충분한 뒤 단계에서 오르기 시작', () => {
    const sjc = (n: number) => log(Array.from({ length: n }, (_, k) => trial({ at: k, options: ['사', '자', '차'], answer: '사', picked: k % 3 ? '사' : '자', correct: !!(k % 3) })));
    expect(todayPlan({ band: 3, minutes: 10 }, [sjc(PLACED_MIN)]).step.id).toBe('s-j-ch');
    expect(todayPlan({ band: 4, minutes: 10 }, [sjc(PLACED_MIN)]).step.id).toBe('s-j-ch');
    // 뒤 단계 카드 몇 장(몸풀기, 복습 짝)으로는 자리가 바뀌지 않는다
    expect(todayPlan({ band: 3, minutes: 10 }, [sjc(PLACED_MIN - 1)]).step.id).toBe('manner');
    // 들어서는 자리 아래로는 내려가지 않는다: 모음 기록이 있는 3단계도 방식부터
    const vowels = log(Array.from({ length: 12 }, (_, k) => trial({ at: k, options: ['아', '이'], answer: '아', picked: '아' })));
    expect(todayPlan({ band: 3, minutes: 10 }, [vowels]).step.id).toBe('manner');
  });
});

describe('몸풀기·마무리: 이미 아는 것만', () => {
  const voices = ['f1', 'm1'] as const;
  const knownTrials = (sets: string[][]) => sets.flatMap((set) => set.flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: set, answer, picked: answer, voice: voices[k % 2]! }))));
  it('첫 연습은 가장 큰 대비로, 익히지 않은 짝으로는 몸풀지 않는다', () => {
    for (const band of [1, 2, 3, 4] as const) {
      const p = todayPlan({ band, minutes: 5 }, []);
      expect(p.warm).toEqual(WARM_START);
      const deck = buildDeck(p, [], deckSeed(NOW, []));
      for (const d of deck.filter((x) => x.seg === 'warm' || x.seg === 'close')) expect(WARM_START.map((s) => [...s].sort().join())).toContain([...d.options].sort().join());
    }
  });
  it('그다음은 오늘 단계와 그 아래 가까운 단계에서 소리가 모두 익숙한 묶음만', () => {
    // ㅏ·ㅣ·ㅜ familiar, ㅗ not yet: on ㅗ/ㅜ(학습 탭에서 고름) the warm-up is 큰 모음, never 소/수(언어재활사 2차 채점)
    const hist = [log(knownTrials(LADDER[1]!.sets))];
    const p = todayPlan({ band: 2, minutes: 10 }, hist, NOW, 'o-u');
    expect(p.step.id).toBe('o-u');
    const m = phonemeMastery(hist);
    for (const set of p.warm!) for (const a of set) expect(m[targetPhoneme(a, set)!]?.state).toBe('familiar');
    const ou = new Set(LADDER.find((x) => x.id === 'o-u')!.sets.map((x) => [...x].sort().join()));
    expect(p.warm!.some((x) => ou.has([...x].sort().join()))).toBe(false);
    const deck = buildDeck(p, hist, 5);
    for (const d of deck.filter((x) => x.seg === 'warm' || x.seg === 'close')) expect(ou.has([...d.options].sort().join())).toBe(false);
    // 그 단계와 아래에 익숙한 것이 없으면 → 큰 대비
    expect(warmSets(3, {})).toEqual(WARM_START);
  });
  it('소리 하나가 익숙한 것으로는 모자라고, 그 대비를 연습했어야 한다', () => {
    // ㅂ·ㄷ가 바/파, 다/타(거센소리)로만 익숙하다: 위치 짝 바/다는 들어 본 적이 없으니 몸풀기가 아니다
    const hist = [log(knownTrials([['바', '파'], ['다', '타']]))];
    const p = todayPlan({ band: 3, minutes: 10 }, hist);
    const placeSets = new Set(LADDER.find((x) => x.id === 'place')!.sets.map((x) => [...x].sort().join()));
    expect(p.warm!.some((x) => placeSets.has([...x].sort().join()))).toBe(false);
  });
});

describe('보기 수 올리기: 익숙한 짝은 셋 가운데서 확인한다', () => {
  it('두 소리가 모두 익숙할 때만 보기 2개를 그 단계의 3개 묶음으로 넓힌다', () => {
    const steps = LADDER.find((s) => s.id === 's-j-ch')!.sets;
    expect(widerSet(['사', '자'], steps, new Set(['s', 'j']))).toEqual(['사', '자', '차']);
    expect(widerSet(['사', '자'], steps, new Set(['s']))).toBeNull();
    expect(widerSet(['사', '자', '차'], steps, new Set(['s', 'j', 'ch']))).toBeNull();
    expect(widerSet(['바', '파'], LADDER.find((s) => s.id === 'aspirated')!.sets, new Set(['b', 'p']))).toBeNull(); // 이 짝을 품은 보기 3개 묶음이 없다
  });
  it('모델의 확률을 더 낮은 찍기 바닥으로 옮긴다', () => {
    expect(refloor(0.9, 2, 3)).toBeCloseTo(1 / 3 + (2 / 3) * 0.8, 6);
    expect(refloor(0.5, 2, 3)).toBeCloseTo(1 / 3, 6);
    expect(refloor(1, 2, 3)).toBe(1);
  });
});

describe('buildDeck', () => {
  const sessions = [log([trial({ answer: '조', picked: '소', correct: false })])];
  const plan = todayPlan({ band: 3, minutes: 10 }, sessions);
  const deck = buildDeck(plan, sessions, deckSeed(NOW, sessions));
  it('matches the plan counts and segment order', () => {
    expect(deck).toHaveLength(plan.items);
    expect(deck.slice(0, 2).every((d) => d.seg === 'warm')).toBe(true);
    expect(deck.at(-1)!.seg).toBe('close');
    expect(deck.filter((d) => d.seg === 'review')).toHaveLength(plan.counts.review);
  });
  it('always offers the answer, never repeats an answer back to back, and rotates recorded voices', () => {
    for (let i = 0; i < deck.length; i++) {
      expect(deck[i]!.options).toContain(deck[i]!.answer);
      expect(voicesFor(deck[i]!.answer)).toContain(deck[i]!.voice);
      if (i > 0 && deck[i]!.options.length > 1 && deck[i - 1]!.options.join() === deck[i]!.options.join()) expect(deck[i]!.answer).not.toBe(deck[i - 1]!.answer);
    }
    expect(new Set(deck.map((d) => d.voice)).size).toBeGreaterThanOrEqual(2);
  });
  it('is stable for the same day and history', () => {
    expect(buildDeck(plan, sessions, deckSeed(NOW, sessions))).toEqual(deck);
  });
});

describe('noise (band 4)', () => {
  it('starts at +15 dB with the core in noise and the warm-up/close in quiet', () => {
    const p = todayPlan({ band: 4, minutes: 10 }, []);
    expect(p.noise?.start).toBe(NOISE_START_DB);
    expect(p.step.title).toMatch(/^잡음 속 /);
    const deck = buildDeck(p, [], 1);
    expect(deck.filter((d) => d.seg === 'warm' || d.seg === 'close').every((d) => !d.noisy)).toBe(true);
    expect(deck.filter((d) => d.seg === 'core').every((d) => d.noisy)).toBe(true);
  });
  it('quiet bands have no noise', () => {
    expect(todayPlan({ band: 3, minutes: 10 }, []).noise).toBeNull();
    expect(buildDeck(todayPlan({ band: 3, minutes: 10 }, []), [], 1).some((d) => d.noisy)).toBe(false);
  });
  it('rebuilds the SNR track from logged levels and starts the next session 2 dB easier than the threshold', () => {
    // alternate right/wrong around +6 dB: plenty of reversals → threshold near the played levels
    const trials = Array.from({ length: 30 }, (_, i) => trial({ at: i, snr: i % 5 === 4 ? 6 : 4, correct: i % 5 !== 4, picked: i % 5 !== 4 ? '조' : '소' }));
    const t = snrTrack([log(trials)]);
    expect(t.threshold).not.toBeNull();
    expect(t.start).toBeCloseTo(t.threshold! + 2, 4);
    expect(todayPlan({ band: 4, minutes: 10 }, [log(trials)]).noise?.start).toBe(t.start);
  });
  it('ignores quiet trials and retests', () => {
    expect(snrTrack([log([trial({}), trial({ snr: 3, retest: true })])]).state.trials).toBe(0);
  });
});

describe('learner model in the core (listen/learner)', () => {
  // ㅏ and ㅣ familiar (12 right each, two voices), ㅜ never heard: the step stays at 큰 모음
  const voices = ['f1', 'm1'] as const;
  const known = log((['아', '이'] as const).flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: ['아', '이'], answer, picked: answer, voice: voices[k % 2]! }))));
  const plan = todayPlan({ band: 2, minutes: 10 }, [known]);
  it('the plan says which of the step’s sounds are already familiar', () => {
    expect(plan.step.id).toBe('vowels');
    expect([...(plan.familiar ?? [])].sort()).toEqual(['a', 'i']);
    expect(todayPlan({ band: 2, minutes: 10 }, []).familiar).toEqual([]);
  });
  it('keeps the plan’s counts and segments, gives each core card its P, and is stable for the same seed', () => {
    const deck = buildDeck(plan, [known], 77, { model: true });
    expect(deck).toHaveLength(plan.items);
    expect(deck.slice(0, 2).every((d) => d.seg === 'warm')).toBe(true);
    expect(deck.at(-1)!.seg).toBe('close');
    for (const d of deck) {
      expect(d.options).toContain(d.answer);
      if (d.seg === 'core') expect(d.p).toBeGreaterThan(0);
      else expect(d.p).toBeUndefined();
    }
    expect(buildDeck(plan, [known], 77, { model: true })).toEqual(deck);
  });
  it('leans to the sound that is not familiar yet', () => {
    const share = (model: boolean) => {
      let n = 0;
      let all = 0;
      for (let seed = 1; seed <= 20; seed++) {
        for (const d of buildDeck(plan, [known], seed, { model }).filter((x) => x.seg === 'core')) {
          all++;
          if (d.answer.endsWith('우') || d.answer === '수' || d.answer === '구' || d.answer === '우') n++;
        }
      }
      return n / all;
    };
    expect(share(true)).toBeGreaterThan(share(false));
  });
  it('익숙한 ㅏ/ㅣ는 핵심에서 아/이/우 셋 가운데 나오고, 둘만으로는 나오지 않는다', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const core = buildDeck(plan, [known], seed).filter((d) => d.seg === 'core');
      expect(core.some((d) => d.options.length === 2 && d.options.includes('아') && d.options.includes('이'))).toBe(false);
    }
    const all = Array.from({ length: 10 }, (_, i) => buildDeck(plan, [known], i + 1)).flat().filter((d) => d.seg === 'core');
    expect(all.some((d) => [...d.options].sort().join() === ['아', '이', '우'].sort().join())).toBe(true);
  });
  it('checks a familiar sound again on an upkeep card, in a talker it was heard in less', () => {
    const deck = buildDeck(plan, [known], 77, { model: true });
    const core = deck.filter((d) => d.seg === 'core');
    // ㅏ and ㅣ were heard only from f1 and m1: their upkeep cards come from the other talkers when recorded
    const checks = core.filter((d) => ['아', '이', '사', '시', '가'].includes(d.answer) && d.voice !== 'f1' && d.voice !== 'm1');
    expect(checks.length).toBeGreaterThanOrEqual(1);
  });
  it('the audiogram prior is ladder-wide, bounded, and absent without an audiogram (then the model deck is unchanged)', () => {
    expect(ladderHearingPrior(undefined)).toBeUndefined();
    expect(buildDeck(plan, [known], 77, { model: true })).toEqual(buildDeck(plan, [known], 77, { model: true, prior: () => 0 }));
    const GRID = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
    const steep = GRID.map((hz, i) => ({ hz, left: [20, 20, 30, 55, 70, 80, 85, 90][i], right: [20, 20, 30, 55, 70, 80, 85, 90][i] }));
    const withEar = todayPlan({ band: 2, minutes: 10, audiogram: steep }, [known]);
    const prior = ladderHearingPrior(withEar.hearingModel)!;
    const at = (id: string) => LADDER.find((s) => s.id === id)!.sets.flatMap((set) => set.map((a) => prior(a, set)));
    const all = LADDER.flatMap((s) => at(s.id));
    for (const v of all) expect(Math.abs(v)).toBeLessThanOrEqual(1);
    // a steep high-frequency loss: ㅅ·ㅈ·ㅊ start harder than the big vowels
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(at('s-j-ch'))).toBeLessThan(mean(at('vowels')) - 0.3);
    expect(prior('가', ['가', '나', '다', '라', '마'])).toBe(0); // not a ladder set
  });
  // v1 shipped off; the v2 chooser passed every pre-registered gate on the confirmation seed (learner-model.md §10),
  // so the core deck now uses the model unless told not to, and model: false still gives the old rule's deck
  it('on by default since the v2 confirmation, and the old deck is unchanged when switched off', () => {
    expect(buildDeck(plan, [known], 77)).toEqual(buildDeck(plan, [known], 77, { model: true }));
    expect(buildDeck(plan, [known], 77).some((d) => d.p !== undefined)).toBe(true);
    expect(buildDeck(plan, [known], 77, { model: false }).some((d) => d.p !== undefined)).toBe(false);
  });
});

// 언어재활사 3차 채점 1번: '모르겠어요'는 보기 수 분의 1(찍기 기댓값)로 익숙해짐에 든다. 나머지 시험은 plan.fix4.test.ts
describe("'모르겠어요'와 익숙해짐", () => {
  it('확실할 때만 골라 90%, 나머지는 모르겠어요 → 익숙해요 안 붙음', () => {
    const picked = Array.from({ length: 10 }, (_, k) => trial({ at: NOW + k * 2, options: ['사', '자'], answer: '사', picked: k === 0 ? '자' : '사', correct: k !== 0, voice: k % 2 ? 'm1' : 'f1' }));
    const unsure = Array.from({ length: 10 }, (_, k) => ({ at: NOW + k * 2 + 1, answer: '사', options: ['사', '자'], voice: (k % 2 ? 'm1' : 'f1') as 'm1' | 'f1', contrast: 'ㅅ·ㅈ·ㅊ' }));
    // 고른 답만 세면 10번 중 9번(90%)이라 익숙해요가 붙는다
    expect(phonemeMastery([log(picked)]).s!.state).toBe('familiar');
    const withUnsure: WithUnsure = { ...log(picked), unsure };
    const m = phonemeMastery([withUnsure]).s!;
    expect(m.trials).toBe(20);
    expect(m.acc).toBeLessThan(0.85);
    expect(m.state).toBe('practicing');
  });
});
