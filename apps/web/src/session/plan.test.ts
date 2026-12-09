import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from '../state/practice';
import { LADDER, NOISE_START_DB, snrTrack, todayPlan } from './plan';
import { buildDeck, deckSeed, ladderHearingPrior, voicesFor } from './deck';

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
    expect(p3.step.id).toBe('s-j-ch');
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
  it('moves on once every sound of the step is familiar', () => {
    const voices = ['f1', 'm1'] as const;
    const trials = LADDER[1]!.sets.flatMap((set) => set.flatMap((answer) => Array.from({ length: 12 }, (_, k) => trial({ at: k, options: set, answer, picked: answer, voice: voices[k % 2]! }))));
    expect(todayPlan({ band: 2, minutes: 5 }, [log(trials)]).step.id).toBe('o-u');
  });
  it('is not moved by lipreading practice (first listening session stays first, no review from lips misses)', () => {
    const lips = { ...log([trial({ answer: '조', picked: '소', correct: false }), trial({ answer: '조', picked: '소', correct: false })]), unit: 'lips:closed' };
    const p = todayPlan({ band: 3, minutes: 10 }, [lips]);
    expect(p.first).toBe(true);
    expect(p.confusion).toBeNull();
    expect(buildDeck(p, [lips], 1).some((x) => x.seg === 'review')).toBe(false);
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
