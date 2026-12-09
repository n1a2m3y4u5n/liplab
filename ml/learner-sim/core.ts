/**
 * Context A: the core sound-contrast sessions. Runs the app's own plan, deck and mastery code; only the learner's
 * answers come from the simulated truth (docs/03-ml/learner-model.md §3).
 */
import { weightedSnr, type SnrState } from '@liplab/engine';
import { PHONEMES } from '../../apps/web/src/data/phonemes';
import { hearingPrior, soundDifficulty, type HearingModel } from '../../apps/web/src/hearing/audibility';
import { buildDeck, deckSeed, ladderHearingPrior, voicesFor } from '../../apps/web/src/session/deck';
import { LADDER, todayPlan, type PlanItem } from '../../apps/web/src/session/plan';
import { coreKeys, easeAfterMiss, familyIn, fitCore, predict, SNR_SLOPE, type CoreTune, type ItemPrior } from '../../apps/web/src/listen/learner';
import { phonemeMastery, targetPhoneme, type SessionLog, type TrialLog, type Voice } from '../../apps/web/src/state/practice';
import type { Pred } from './metrics';
import { hash, hnorm, rand, sigmoid, type Rand } from './rand';
import { gapDays, learningGain, type Regime, type Run, type SessionStat, sessionStat, PRACTICE_VOICES } from './common';

const DAY = 86_400_000;
const START = Date.UTC(2027, 0, 4, 9);
export const CORE_SESSIONS = 30;

/** Step difficulty of the truth (§3.2), by ladder id. */
// 방식(마·사·다)은 큰 차이라 ㅅ·ㅈ·ㅊ보다 쉽고, 위치(바·다·가)는 높은 주파수 전이에 기대 중간(2026-12-09 사다리에 더함)
const D: Record<string, number> = { detect: -1.2, vowels: -0.6, 'o-u': 0.2, manner: -0.2, place: 0.3, 's-j-ch': 0.4, aspirated: 0.2, tense: 0.6, finals: 0.3 };
const ENTRY: Record<1 | 2 | 3 | 4, number> = { 1: 0, 2: 1, 3: 3, 4: 3 };
const HZ = new Map(PHONEMES.map((p) => [p.id, p.hz]));

type Item = { answer: string; options: readonly string[]; family: string; skill: string; key: string };
const itemOf = (answer: string, options: readonly string[]): Item => {
  const family = familyIn(LADDER, options);
  const skill = targetPhoneme(answer, [...options]) ?? `cnt:${family}`;
  return { answer, options, family, skill, key: `${answer}|${[...options].sort().join('')}` };
};
/** The skills each ladder step trains (for transfer within a step). */
const STEP_SKILLS = new Map(LADDER.map((s) => [s.id, [...new Set(s.sets.flatMap((set) => set.map((a) => itemOf(a, set).skill)))]]));

export type CoreLearner = {
  id: number;
  seed: number;
  band: 1 | 2 | 3 | 4;
  minutes: 5 | 10;
  a: number;
  eta: number;
  tau: number;
  s0: Map<string, number>;
  voice: Record<string, number>;
  /** the high- and low-sound weaknesses drawn for s0 (0 = none), kept for the hearing check's audiogram */
  weak: { high: number; low: number };
};

const GRID = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
/**
 * The hearing check's audiogram (§9.5), drawn from its own stream so it changes nothing else about the learner: a flat
 * part of 25–55 dB HL with a little jitter; a learner with the simulated high-sound weakness slopes down above 1 kHz in
 * proportion to it, one with the low-sound weakness has the low end raised. Acoustic hearing (no implant).
 */
export function simAudiogram(seed: number, weak: { high: number; low: number }) {
  const r = rand(hash(`audiogram:${seed}`));
  const flat = 25 + 30 * r.u();
  const hi: Record<number, number> = { 1000: 5, 2000: 15, 3000: 25, 4000: 35, 6000: 40, 8000: 45 };
  const lo: Record<number, number> = { 250: 40, 500: 30, 1000: 15 };
  return GRID.map((hz) => {
    const db = Math.round(Math.min(110, Math.max(0, flat - weak.high * (hi[hz] ?? 0) - weak.low * (lo[hz] ?? 0) + r.normal(5))));
    return { hz, left: db, right: db };
  });
}
/**
 * Logits of true difficulty per unit of audibility difficulty: the truth 'partly follows' the audiogram (§9.5), at
 * half the slope the app's prior assumes (hearing/audibility `hearingPrior` scale 2), so the prior is mis-specified.
 */
export const AUD_K = 1;
/** The truth's audibility term for a learner with an audiogram model: centred on the whole ladder, uncapped. `k`: logits
 * per unit of audibility difficulty (the hearing-prior check, learner-model.md §11, also runs 0 and −1). */
export function audTruth(m: HearingModel, k: number = AUD_K): ItemPrior {
  const hp = hearingPrior(m, LADDER.flatMap((s) => s.sets), { scale: k, cap: Infinity });
  const memo = new Map<string, number>();
  return (answer, options) => {
    const k = `${answer}|${options.join('')}`;
    let v = memo.get(k);
    if (v === undefined) memo.set(k, (v = hp(answer, options)));
    return v;
  };
}

export function makeCoreLearner(world: number, id: number): CoreLearner {
  const seed = hash(`core-learner:${world}:${id}`);
  const r = rand(seed);
  const band = (1 + Math.floor(r.u() * 4)) as 1 | 2 | 3 | 4;
  const minutes = r.u() < 0.5 ? 5 : 10;
  const entry = LADDER[ENTRY[band]]!.id;
  const a = D[entry]! + 0.6 + r.normal(0.6);
  const eta = r.lognormal(0.03, 0.5);
  const tau = r.lognormal(20, 0.6);
  const high = r.u() < 0.5 ? -(0.4 + r.u() * 1.0) : 0;
  const low = r.u() < 0.25 ? -(0.3 + r.u() * 0.7) : 0;
  const s0 = new Map<string, number>();
  for (const skills of STEP_SKILLS.values()) {
    for (const k of skills) {
      if (s0.has(k)) continue;
      const hz = HZ.get(k);
      s0.set(k, (hz !== undefined && hz >= 3500 ? high : 0) + (hz !== undefined && hz < 900 ? low : 0) + r.normal(0.35));
    }
  }
  const voice: Record<string, number> = {};
  for (const v of [...PRACTICE_VOICES, 'm3']) voice[v] = r.normal(0.2);
  return { id, seed, band, minutes, a, eta, tau, s0, voice, weak: { high, low } };
}

/** `aud`: the truth's audibility term, in the hearing check only. */
type State = { a: number; s: Map<string, number>; aud?: ItemPrior };

/** The truth: P(right) for this learner now (§3.2). */
function truth(world: number, L: CoreLearner, st: State, it: Item, voice: string, snr: number | undefined, retest: boolean) {
  const k = it.options.length;
  const setKey = [...it.options].sort().join('');
  const d = (D[it.family] ?? 0.3) + 0.25 * (k - 2) + hnorm(world, `set:${setKey}`, 0.3) + hnorm(world, `ans:${it.key}`, 0.3) + hnorm(L.seed, `item:${it.key}`, 0.2);
  const z = st.a + (st.s.get(it.skill) ?? 0) - d + (L.voice[voice] ?? 0) + (snr === undefined ? 0 : 0.1 * (snr - 15)) + (retest ? 0.4 : 0) + (st.aud?.(it.answer, it.options) ?? 0);
  const sig = sigmoid(z);
  return { p: 1 / k + (1 - 1 / k) * sig, sig };
}

/** Mean true first-try P over a step's items, quiet, voices averaged: the false-familiar check (FF). */
function stepTruth(world: number, L: CoreLearner, st: State, stepId: string): number {
  const step = LADDER.find((s) => s.id === stepId)!;
  const ps: number[] = [];
  for (const set of step.sets) for (const a of set) for (const v of PRACTICE_VOICES) ps.push(truth(world, L, st, itemOf(a, set), v, undefined, false).p);
  return ps.reduce((x, y) => x + y, 0) / ps.length;
}

function learn(L: CoreLearner, st: State, it: Item, sig: number, retest: boolean, regime: Regime) {
  const delta = L.eta * learningGain(regime, sig) * (retest ? 0.5 : 1);
  st.s.set(it.skill, (st.s.get(it.skill) ?? 0) + delta);
  for (const k of STEP_SKILLS.get(it.family) ?? []) if (k !== it.skill) st.s.set(k, (st.s.get(k) ?? 0) + 0.3 * delta);
  st.a += 0.02 * delta;
}

function forget(L: CoreLearner, st: State, days: number) {
  const f = Math.exp(-days / L.tau);
  for (const [k, v] of st.s) {
    const s0 = L.s0.get(k) ?? 0;
    st.s.set(k, s0 + (v - s0) * f);
  }
}

export type CoreOpts = {
  world: number;
  regime: Regime;
  model: boolean;
  tune?: Partial<CoreTune>;
  /**
   * The hearing check (§9.5): the learner entered an audiogram (the plan gets it, so the deck's model gets its prior)
   * and the truth partly follows it. `noPrior`: the deck's model ignores the audiogram (the comparison arm).
   */
  audiogram?: boolean;
  noPrior?: boolean;
  /**
   * The hearing-prior check (learner-model.md §11): `k` replaces AUD_K in the truth, `audiogram` replaces how the
   * audiogram is drawn (default `simAudiogram`, tied to the learner's simulated weaknesses). Unset = §9.5 as it was.
   */
  aud?: { k?: number; audiogram?: (seed: number, weak: CoreLearner['weak']) => ReturnType<typeof simAudiogram> };
  sessions?: number;
  checkDeterminism?: boolean;
  timing?: number[];
};

export function runCore(L: CoreLearner, o: CoreOpts): Run {
  const r: Rand = rand(hash(`answers:${L.seed}`)); // same answer stream for both policies (common random numbers)
  const gaps = rand(hash(`gaps:${L.seed}`));
  const audiogram = o.audiogram ? (o.aud?.audiogram ?? simAudiogram)(L.seed, L.weak) : null;
  const ear = audiogram ? soundDifficulty({ audiogram }) : null;
  const st: State = { a: L.a, s: new Map(L.s0), ...(ear ? { aud: audTruth(ear, o.aud?.k ?? AUD_K) } : {}) };
  const sessions: SessionLog[] = [];
  const stats: SessionStat[] = [];
  const preds: { model: Pred[]; base: Pred[]; ewma: Pred[] } = { model: [], base: [], ewma: [] };
  const entry = ENTRY[L.band];
  let now = START;
  let firsts = 0;
  let itf: number | null = null;
  let ff: boolean | null = null;
  let deterministic = true;
  let lastTruth = 1; // the entry step's true P at the end of the last session (before the break's forgetting)
  const n = o.sessions ?? CORE_SESSIONS;
  for (let si = 0; si <= n; si++) {
    const plan = todayPlan({ band: L.band, minutes: L.minutes, ...(audiogram ? { audiogram } : {}) }, sessions, now);
    if (itf === null && plan.stepIndex !== entry) {
      itf = firsts;
      ff = lastTruth < 0.8;
    }
    if (si === n) break;
    const seed = deckSeed(now, sessions);
    const t0 = performance.now();
    const dOpts = { model: o.model, tune: o.tune, ...(o.noPrior ? { prior: () => 0 } : {}) };
    let deck: (PlanItem & { retest?: boolean })[] = buildDeck(plan, sessions, seed, dOpts);
    o.timing?.push(performance.now() - t0);
    if (o.checkDeterminism && JSON.stringify(buildDeck(plan, sessions, seed, dOpts)) !== JSON.stringify(deck)) deterministic = false;

    // what the model (and two simple predictors) expected for each card, from the log before this session
    const prior = o.noPrior ? undefined : ladderHearingPrior(plan.hearingModel);
    const l = fitCore(sessions, LADDER, prior);
    const m = phonemeMastery(sessions);
    const before = sessions.flatMap((s) => s.trials).filter((t) => !t.retest);
    const base = (before.filter((t) => t.correct).length + 1) / (before.length + 2);
    const expect = (x: PlanItem) => {
      const it = itemOf(x.answer, x.options);
      const off = x.noisy && plan.noise ? SNR_SLOPE * (plan.noise.start - 15) : 0;
      const id = targetPhoneme(x.answer, x.options);
      return { model: predict(l, coreKeys(x.answer, x.options, it.family), 1 / x.options.length, off + (prior?.(x.answer, x.options) ?? 0)), base, ewma: id && m[id] ? m[id]!.acc : base };
    };
    const expected = new Map(deck.map((x) => [x.key, expect(x)]));

    let snr: SnrState | null = plan.noise?.state ?? null;
    const trials: TrialLog[] = [];
    for (let i = 0; i < deck.length; i++) {
      const x = deck[i]!;
      const it = itemOf(x.answer, x.options);
      const level = x.noisy && snr ? snr.level : undefined;
      const { p, sig } = truth(o.world, L, st, it, x.voice, level, !!x.retest);
      const ok = r.u() < p;
      const others = x.options.filter((y) => y !== x.answer);
      const picked = ok ? x.answer : r.pick(others);
      learn(L, st, it, sig, !!x.retest, o.regime);
      const at = now + i * 30_000;
      trials.push({ at, contrast: x.contrast, options: [...x.options], answer: x.answer, picked, correct: ok, retest: !!x.retest, hinted: false, ms: Math.round(800 + 900 * (1 - sig) + r.normal(150)), voice: x.voice, ...(level !== undefined ? { snr: level } : {}) });
      if (!x.retest) {
        firsts++;
        const e = expected.get(x.key)!;
        preds.model.push({ p: e.model, y: ok ? 1 : 0, s: si });
        preds.base.push({ p: e.base, y: ok ? 1 : 0 });
        preds.ewma.push({ p: e.ewma, y: ok ? 1 : 0 });
      }
      if (level !== undefined && !x.retest && snr) snr = weightedSnr(snr, ok ? 1 : 0);
      if (!ok && !x.retest) {
        const other = voicesFor(x.answer).find((v) => v !== x.voice) ?? x.voice;
        // as session/useSession: the retest three cards later, then (model-chosen decks) an easier card next
        const copy = [...deck];
        copy.splice(Math.min(copy.length, i + 3), 0, { ...x, key: `${x.key}r`, retest: true, voice: other as Voice });
        deck = easeAfterMiss(copy, i, (y) => y.answer === x.answer);
      }
    }
    sessions.push({ id: `s${si}`, unit: plan.step.id, title: plan.step.title, focus: plan.step.focus, startedAt: now, endedAt: now + deck.length * 30_000, trials, effort: null });
    stats.push(sessionStat(trials));
    if (itf === null) lastTruth = stepTruth(o.world, L, st, LADDER[entry]!.id);
    const gap = gapDays(gaps);
    forget(L, st, gap);
    now += gap * DAY;
  }
  // steps from the entry that are all familiar at the end
  const m = phonemeMastery(sessions);
  let steps = 0;
  for (let i = entry; i < LADDER.length; i++) {
    const ids = new Set(LADDER[i]!.sets.flatMap((set) => set.map((a) => targetPhoneme(a, set))).filter((x): x is string => !!x));
    if ([...ids].every((id) => m[id]?.state === 'familiar')) steps++;
    else break;
  }
  return { itf: itf ?? firsts, reached: itf !== null, budget: firsts, ff, sessions: stats, preds, steps, deterministic, log: sessions };
}
