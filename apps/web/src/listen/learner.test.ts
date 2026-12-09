import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog, Voice } from '../state/practice';
import {
  BAND,
  coreChooser,
  coreKeys,
  coreObs,
  draw,
  easeAfterMiss,
  easeRuns,
  familyIn,
  fit,
  fitCore,
  HARD_P,
  MAX_ANSWERS,
  observe,
  newLearner,
  predict,
  unitKeys,
  type Ladder,
} from './learner';
import { hash, rng } from './rand';

const LADDER: Ladder = [
  { id: 'vowels', sets: [['아', '이'], ['이', '우'], ['아', '이', '우']] },
  { id: 's-j-ch', sets: [['사', '자'], ['사', '자', '차'], ['소', '조', '초'], ['시', '지', '치']] },
];
const VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2'];
const DAY = 86_400_000;

/**
 * A small simulated learner (not the model's own form): per-sound skill with a weakness, set difficulty, talker
 * quirks, slow learning, a few days between sessions. Every answer is drawn from the true P.
 */
function simulate(seed: number, sessions = 12, perSession = 24): { log: SessionLog[]; truth: (answer: string, set: readonly string[]) => number } {
  const r = rng(seed);
  const n = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
  const a = 0.6 + 0.6 * n();
  const skill = new Map<string, number>();
  const weak = r() < 0.5 ? -1 : 0;
  const voice = Object.fromEntries(VOICES.map((v) => [v, 0.2 * n()]));
  const setD = new Map<string, number>();
  const sets = LADDER.flatMap((s) => s.sets.map((set) => ({ set, step: s.id })));
  const z = (answer: string, set: readonly string[], v: Voice) => {
    const key = [...set].sort().join('');
    if (!setD.has(key)) setD.set(key, 0.3 * n() + 0.25 * (set.length - 2));
    if (!skill.has(answer)) skill.set(answer, (/[사자차소조초시지치]/.test(answer) ? weak : 0) + 0.4 * n());
    return a + skill.get(answer)! - setD.get(key)! + voice[v]!;
  };
  const p = (answer: string, set: readonly string[], v: Voice) => 1 / set.length + (1 - 1 / set.length) / (1 + Math.exp(-z(answer, set, v)));
  const log: SessionLog[] = [];
  let t = Date.UTC(2027, 0, 4, 9);
  for (let s = 0; s < sessions; s++) {
    const trials: TrialLog[] = [];
    for (let i = 0; i < perSession; i++) {
      const { set } = sets[Math.floor(r() * sets.length)]!;
      const answer = set[Math.floor(r() * set.length)]!;
      const v = VOICES[i % 4]!;
      const ok = r() < p(answer, set, v);
      const picked = ok ? answer : set.find((x) => x !== answer)!;
      trials.push({ at: t + i * 30_000, contrast: 'x', options: [...set], answer, picked, correct: ok, retest: false, hinted: false, ms: 900, voice: v });
      skill.set(answer, skill.get(answer)! + 0.02); // slow learning
    }
    log.push({ id: `s${s}`, unit: 's-j-ch', title: 't', focus: 'f', startedAt: t, endedAt: t + perSession * 30_000, trials, effort: null });
    t += (1 + Math.floor(r() * 3)) * DAY;
  }
  return { log, truth: (answer, set) => VOICES.reduce((acc, v) => acc + p(answer, set, v), 0) / VOICES.length };
}

/** Predictions made one answer ahead, as the app would have made them. */
function aheadOf(log: SessionLog[]) {
  const l = newLearner();
  return coreObs(log, LADDER).map((o) => ({ p: observe(l, o), y: o.correct ? 1 : 0 }));
}
const logLoss = (xs: { p: number; y: number }[]) => -xs.reduce((a, { p, y }) => a + Math.log(y ? p : 1 - p), 0) / xs.length;
function ece(xs: { p: number; y: number }[]) {
  const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, y: 0 }));
  for (const { p, y } of xs) {
    const b = bins[Math.min(9, Math.floor(p * 10))]!;
    b.n++;
    b.p += p;
    b.y += y;
  }
  return bins.reduce((a, b) => a + (b.n ? (b.n / xs.length) * Math.abs(b.p / b.n - b.y / b.n) : 0), 0);
}

describe('calibration on simulated learners', () => {
  const runs = Array.from({ length: 80 }, (_, i) => aheadOf(simulate(hash(`cal:${i}`)).log));
  const all = runs.flat();
  it('one-answer-ahead predictions are calibrated (ECE under 0.05)', () => {
    expect(all.length).toBeGreaterThan(20_000);
    expect(ece(all)).toBeLessThan(0.05);
  });
  it('predicts better than each learner’s running rate', () => {
    let k = 0;
    const base = runs.flatMap((xs) => {
      k = 0;
      return xs.map(({ y }, i) => {
        const p = (k + 1) / (i + 2);
        k += y;
        return { p, y };
      });
    });
    expect(logLoss(all)).toBeLessThan(logLoss(base));
  });
  it('finds a learner’s weak sounds: P follows the true P across items', () => {
    const { log, truth } = simulate(hash('rank'), 30);
    const l = fitCore(log, LADDER);
    const items = LADDER[1]!.sets.flatMap((set) => set.map((a) => ({ a, set })));
    const pairs = items.map(({ a, set }) => [predict(l, coreKeys(a, set, familyIn(LADDER, set)), 1 / set.length), truth(a, set)] as const);
    const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
    const mx = mean(pairs.map((p) => p[0]));
    const my = mean(pairs.map((p) => p[1]));
    const cov = mean(pairs.map(([x, y]) => (x - mx) * (y - my)));
    const sd = (k: 0 | 1, m: number) => Math.sqrt(mean(pairs.map((p) => (p[k] - m) ** 2)));
    expect(cov / (sd(0, mx) * sd(1, my))).toBeGreaterThan(0.6);
  });
});

describe('determinism', () => {
  const { log } = simulate(7);
  it('the same log gives the same numbers', () => {
    const a = fitCore(log, LADDER);
    const b = fitCore(log, LADDER);
    expect([...a.effects.entries()]).toEqual([...b.effects.entries()]);
  });
  it('reading the log in a different array order gives the same model (it sorts by time)', () => {
    const shuffled = [...log].reverse().map((s) => ({ ...s, trials: [...s.trials].reverse() }));
    expect([...fitCore(shuffled, LADDER).effects.entries()]).toEqual([...fitCore(log, LADDER).effects.entries()]);
  });
  it('the same seed draws the same cards; the chooser is reproducible', () => {
    const deal = (seed: number) => {
      const c = coreChooser({ sets: LADDER[1]!.sets.map((s) => [...s]), ladder: LADDER, history: log });
      const r = rng(seed);
      let last = '';
      return Array.from({ length: 12 }, () => {
        const x = c.next(last, r);
        last = x.answer;
        return `${x.answer}/${x.set.join('')}`;
      });
    };
    expect(deal(3)).toEqual(deal(3));
    expect(deal(3)).not.toEqual(deal(4));
  });
  it('draw is seeded and leans to higher scores', () => {
    const xs = ['a', 'b', 'c'];
    expect(draw(xs, (x) => (x === 'c' ? 0.2 : 0), 3, rng(1))).toEqual(draw(xs, (x) => (x === 'c' ? 0.2 : 0), 3, rng(1)));
    const firsts = Array.from({ length: 300 }, (_, s) => draw(xs, (x) => (x === 'c' ? 0.2 : 0), 1, rng(s))[0]);
    expect(firsts.filter((x) => x === 'c').length).toBeGreaterThan(200);
  });
});

describe('cold start (empty log)', () => {
  const l = fitCore([], LADDER);
  const p = (a: string, set: string[]) => predict(l, coreKeys(a, set, familyIn(LADDER, set)), 1 / set.length);
  it('reads nothing and predicts from the priors', () => {
    expect(l.n).toBe(0);
    expect(l.effects.size).toBe(0);
    expect(coreObs([], LADDER)).toEqual([]);
  });
  it('starts items near the band, easier steps and fewer options higher', () => {
    const two = p('사', ['사', '자']);
    const three = p('사', ['사', '자', '차']);
    expect(two).toBeGreaterThan(BAND.lo);
    expect(two).toBeLessThan(0.95);
    expect(three).toBeLessThan(two);
    expect(p('아', ['아', '이'])).toBeGreaterThan(two); // vowels sit lower on the ladder
  });
  it('a chooser on an empty log still deals a full, valid core', () => {
    const c = coreChooser({ sets: LADDER[1]!.sets.map((s) => [...s]), ladder: LADDER, history: [] });
    const r = rng(9);
    let last = '';
    for (let i = 0; i < 20; i++) {
      const x = c.next(last, r);
      expect(x.set).toContain(x.answer);
      expect(x.answer).not.toBe(last);
      last = x.answer;
    }
  });
});

describe('the prior hook (audibility, not built yet)', () => {
  it('shifts the prediction of the items it names, and only those', () => {
    const l = fitCore([], LADDER, (a) => (a === '차' ? -1.5 : 0));
    const keys = coreKeys('차', ['사', '자', '차'], 's-j-ch');
    const base = predict(l, keys, 1 / 3);
    expect(predict(l, keys, 1 / 3, -1.5)).toBeLessThan(base - 0.1);
    expect(predict(l, coreKeys('사', ['사', '자', '차'], 's-j-ch'), 1 / 3)).toBeCloseTo(base, 10);
  });
  it('is part of learning too, so the model learns only what the prior does not explain', () => {
    // a learner who misses 차 exactly as much as a −1.5 prior says
    const trials: TrialLog[] = Array.from({ length: 60 }, (_, i) => {
      const answer = ['사', '자', '차'][i % 3]!;
      const ok = answer === '차' ? i % 9 < 5 : i % 9 !== 0;
      return { at: 1000 + i, contrast: 'x', options: ['사', '자', '차'], answer, picked: ok ? answer : '사', correct: ok, retest: false, hinted: false, ms: 900, voice: 'f1' };
    });
    const log: SessionLog[] = [{ id: 's', unit: 's-j-ch', title: 't', focus: 'f', startedAt: 1000, endedAt: 2000, trials, effort: null }];
    const item = `i:차|사자차`;
    const without = fitCore(log, LADDER).effects.get(item)!.m;
    const withPrior = fitCore(log, LADDER, (a) => (a === '차' ? -1.5 : 0)).effects.get(item)!.m;
    expect(without).toBeLessThan(-0.3);
    expect(Math.abs(withPrior)).toBeLessThan(Math.abs(without));
  });
  it('a strongly negative prior moves the chooser away from that item', () => {
    const count = (prior?: (a: string) => number) => {
      const c = coreChooser({ sets: [['사', '자', '차']], ladder: LADDER, history: [], prior });
      const r = rng(5);
      let last = '';
      let n = 0;
      for (let i = 0; i < 60; i++) {
        const x = c.next(last, r);
        if (x.answer === '차') n++;
        last = x.answer;
      }
      return n;
    };
    expect(count((a) => (a === '차' ? -3 : 0))).toBeLessThan(count());
  });
});

describe('frustration guards', () => {
  it('easeRuns: no more than two hard cards in a row, and the first is not hard', () => {
    const ps = [0.4, 0.5, 0.45, 0.9, 0.55, 0.5, 0.52, 0.8, 0.85];
    const out = easeRuns(ps, (x) => x);
    expect(out[0]).toBeGreaterThanOrEqual(HARD_P);
    let run = 0;
    for (const x of out.slice(0, 6)) {
      run = x < HARD_P ? run + 1 : 0;
      expect(run).toBeLessThanOrEqual(2);
    }
    expect([...out].sort()).toEqual([...ps].sort());
  });
  it('easeAfterMiss: after a miss the next model card is the easiest close by; other decks are untouched', () => {
    const deck = [{ k: 'a', p: 0.7 }, { k: 'b', p: 0.6 }, { k: 'c', p: 0.75 }, { k: 'd', p: 0.9 }, { k: 'e', p: 0.95 }];
    expect(easeAfterMiss(deck, 0).map((x) => x.k)).toEqual(['a', 'd', 'c', 'b', 'e']);
    const plain = [{ k: 'a' }, { k: 'b' }, { k: 'c' }] as { k: string; p?: number }[];
    expect(easeAfterMiss(plain, 0)).toBe(plain);
    expect(easeAfterMiss(deck, 0, (x) => x.k === 'd').map((x) => x.k)).toEqual(['a', 'e', 'c', 'd', 'b']); // 'd' is the missed sound
    expect(easeAfterMiss([{ k: 'a', p: 0.5 }, { k: 'r', p: 0.5, retest: true }, { k: 'c', p: 0.9 }], 0).map((x) => x.k)).toEqual(['a', 'r', 'c']);
  });
});

describe('upkeep of familiar sounds (v2)', () => {
  // ㅅ heard often, always in 사/자 and mostly from f1; the other sets of the step never
  const trials: TrialLog[] = Array.from({ length: 24 }, (_, i) => ({
    at: 1000 + i, contrast: 'x', options: ['사', '자'], answer: '사', picked: '사', correct: true, retest: false, hinted: false, ms: 900, voice: i % 6 === 0 ? 'm1' : 'f1',
  }));
  const history: SessionLog[] = [{ id: 's', unit: 's-j-ch', title: 't', focus: 'f', startedAt: 1000, endedAt: 2000, trials, effort: null }];
  const sets = LADDER[1]!.sets.map((s) => [...s]);
  const deal = (seed: number, o: { slots?: number; familiar?: string[]; tune?: Parameters<typeof coreChooser>[0]['tune'] } = {}) => {
    const c = coreChooser({ sets, ladder: LADDER, history, familiar: o.familiar ?? ['s'], slots: o.slots, tune: o.tune });
    const r = rng(seed);
    let last = '';
    return Array.from({ length: o.slots ?? 9 }, () => {
      const x = c.next(last, r);
      last = x.answer;
      return x;
    });
  };
  it('checks each familiar sound twice per session (keep 2), on spaced slots, and only when the deck says how many slots', () => {
    const picks = deal(1, { slots: 9 });
    const checks = picks.map((x, i) => [x, i] as const).filter(([x]) => x.check);
    expect(checks.map(([, i]) => i)).toEqual([2, 6]); // spread over nine
    for (const [x] of checks) expect(['사', '소', '시']).toContain(x.answer); // ㅅ items
    expect(deal(1).some((x) => x.check)).toBe(false); // no slots: no schedule, as in v1
    expect(deal(1, { slots: 9, tune: { keep: 1 } }).map((x, i) => (x.check ? i : -1)).filter((i) => i >= 0)).toEqual([4]);
    expect(deal(1, { slots: 9, familiar: ['s', 'j', 'ch'] }).filter((x) => x.check)).toHaveLength(4); // at most half
  });
  it('checks on the items and talkers of that sound heard least', () => {
    let fresh = 0;
    for (let seed = 0; seed < 40; seed++) {
      const x = deal(seed, { slots: 9, tune: { keep: 1 } }).find((y) => y.check)!;
      if (x.set.length > 2) fresh++; // 사/자 is the only set ㅅ was heard in
      expect(x.voices?.slice(0, 2).sort()).toEqual(['f2', 'm2']); // never heard in f2 or m2, then m1, then f1
      expect(x.voices?.at(-1)).toBe('f1');
    }
    expect(fresh).toBeGreaterThan(30);
  });
  it('keep 0 is the v1 chooser (no upkeep)', () => {
    expect(deal(1, { slots: 9, tune: { keep: 0 } }).some((x) => x.check)).toBe(false);
  });
});

describe('size and speed', () => {
  const long = (() => {
    const { log } = simulate(11, 40);
    const out: SessionLog[] = [];
    for (let k = 0; out.length < 1000; k++) for (const s of log) if (out.length < 1000) out.push({ ...s, id: `${s.id}-${k}`, startedAt: s.startedAt + k * 400 * DAY, endedAt: s.endedAt + k * 400 * DAY, trials: s.trials.map((t) => ({ ...t, at: t.at + k * 400 * DAY })) });
    return out;
  })();
  it(`reads at most the last ${MAX_ANSWERS} answers`, () => {
    expect(fitCore(long, LADDER).n).toBeLessThanOrEqual(MAX_ANSWERS);
    expect(fitCore(long.slice(0, 10), LADDER).n).toBe(240);
  });
  it('a chooser on a 1,000-session log is quick (budget 5 ms on a desktop; generous bound here for CI)', () => {
    const sets = LADDER[1]!.sets.map((s) => [...s]);
    coreChooser({ sets, ladder: LADDER, history: long, familiar: [] });
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) coreChooser({ sets, ladder: LADDER, history: long, familiar: [] });
    expect((performance.now() - t0) / 5).toBeLessThan(50);
  });
});

describe('unit keys', () => {
  it('share the learner across units and keep families apart', () => {
    const l = fit([
      ...Array.from({ length: 30 }, (_, i) => ({ at: i, keys: unitKeys('l4:w1', `w1-0${i % 5}`, 'f1'), correct: i % 4 !== 0, guess: 0.25 })),
    ]);
    const seen = predict(l, unitKeys('l4:w1', 'w1-01'), 0.25);
    const otherFamily = predict(l, unitKeys('l5:phrase', 'p-01'), 0.25);
    expect(seen).toBeGreaterThan(0.25);
    expect(Math.abs(seen - otherFamily)).toBeLessThan(0.2); // borrowed through the learner, less sure
    expect(unitKeys('l4:w1', 'w1-01', 'synth')).toEqual(['g', 'f:l4:w1', 'i:w1-01']);
  });
});
