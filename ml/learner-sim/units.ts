/**
 * Context B: the listening unit L4 (낱말). Runs the app's unit deck, retest, scoring, logging and progress code; only
 * the learner's answers come from the simulated truth (docs/03-ml/learner-model.md §3).
 */
import { hearingPrior, soundDifficulty } from '../../apps/web/src/hearing/audibility';
import { itemsFor, type StepId, type WordItem } from '../../apps/web/src/listen/bank';
import { pickDistractors } from '../../apps/web/src/listen/words';
import { buildDeck, dealDeck, deckSeed, playable, requeue, wordHearingPrior, type Card, type UnitTune } from '../../apps/web/src/listen/deck';
import { fitUnits, predict, unitKeys } from '../../apps/web/src/listen/learner';
import { score, trialsFor } from '../../apps/web/src/listen/log';
import type { SessionLog, TrialLog } from '../../apps/web/src/state/practice';
import { itemHistory, stepProgress, suggestedStep, unitProgress, unitTag } from '../../apps/web/src/state/units';
import type { Pred } from './metrics';
import { gapDays, learningGain, PRACTICE_VOICES, type Regime, type Run, type SessionStat, sessionStat } from './common';
import { hash, hnorm, rand, sigmoid } from './rand';

const DAY = 86_400_000;
const START = Date.UTC(2027, 0, 4, 9);
export const UNIT_SESSIONS = 20;
const D: Record<string, number> = { w1: 0.3, w2: 0, w3: -0.3 };
const everyone = () => PRACTICE_VOICES;
const TOTALS = { w1: playable('L4', 'w1', everyone).length, w2: playable('L4', 'w2', everyone).length, w3: playable('L4', 'w3', everyone).length };

export type UnitLearner = { id: number; seed: number; a: number; eta: number; tau: number; voice: Record<string, number> };

/**
 * The hearing check's audiogram for a unit learner (§9.5), from its own stream: flat 25–55 dB HL, then one of a flat,
 * a sloping (high-frequency) or a rising (low-frequency) shape, with a little jitter.
 */
export function unitAudiogram(seed: number) {
  const r = rand(hash(`audiogram:${seed}`));
  const flat = 25 + 30 * r.u();
  const u = r.u();
  const k = 0.4 + 0.6 * r.u();
  const hi: Record<number, number> = { 1000: 5, 2000: 15, 3000: 25, 4000: 35, 6000: 40, 8000: 45 };
  const lo: Record<number, number> = { 250: 40, 500: 30, 1000: 15 };
  return [250, 500, 1000, 2000, 3000, 4000, 6000, 8000].map((hz) => {
    const extra = u < 0.5 ? k * (hi[hz] ?? 0) : u < 0.75 ? k * (lo[hz] ?? 0) : 0;
    const db = Math.round(Math.min(110, Math.max(0, flat + extra + r.normal(5))));
    return { hz, left: db, right: db };
  });
}
/** The truth's audibility term (§9.5): per word, centred within its step, `k` (default 1) logits per unit of difficulty,
 * uncapped. The hearing-prior check (learner-model.md §11) also runs k = 0 and −1. */
function unitAudTruth(audiogram: ReturnType<typeof unitAudiogram>, k = 1): Map<string, number> {
  const m = soundDifficulty({ audiogram });
  const out = new Map<string, number>();
  if (!m) return out;
  for (const step of ['w1', 'w2', 'w3'] as const) {
    const words = itemsFor('L4', step) as WordItem[];
    const sets = words.map((it) => [it.word, ...pickDistractors(it, 3)]);
    const hp = hearingPrior(m, sets, { scale: k, cap: Infinity });
    words.forEach((it, i) => out.set(it.id, hp(it.word, sets[i]!)));
  }
  return out;
}

export function makeUnitLearner(world: number, id: number): UnitLearner {
  const seed = hash(`unit-learner:${world}:${id}`);
  const r = rand(seed);
  const voice: Record<string, number> = {};
  const a = 0.6 + r.normal(0.6);
  const eta = r.lognormal(0.03, 0.5);
  const tau = r.lognormal(20, 0.6);
  for (const v of PRACTICE_VOICES) voice[v] = r.normal(0.2);
  return { id, seed, a, eta, tau, voice };
}

type State = { a: number; step: Map<string, number>; item: Map<string, number>; aud?: Map<string, number> };

function truth(world: number, L: UnitLearner, st: State, it: WordItem, voice: string, k: number, retest: boolean) {
  const d = (D[it.step] ?? 0) + hnorm(world, `word:${it.id}`, 0.5) + hnorm(L.seed, `word:${it.id}`, 0.4) + hnorm(L.seed, `topic:${it.topic}`, 0.3);
  const z = st.a + (st.step.get(it.step) ?? 0) + (st.item.get(it.id) ?? 0) - d + (L.voice[voice] ?? 0) + (retest ? 0.4 : 0) + (st.aud?.get(it.id) ?? 0);
  const sig = sigmoid(z);
  return { p: 1 / k + (1 - 1 / k) * sig, sig };
}

/** Mean true P over the step's words (four options, quiet, voices averaged): the false-familiar check. */
function stepTruth(world: number, L: UnitLearner, st: State, step: StepId): number {
  const ps: number[] = [];
  for (const it of itemsFor('L4', step)) for (const v of PRACTICE_VOICES) ps.push(truth(world, L, st, it as WordItem, v, 4, false).p);
  return ps.reduce((x, y) => x + y, 0) / ps.length;
}

export type UnitOpts = {
  world: number;
  regime: Regime;
  model: boolean;
  /** exploration only: choose by the learner's true P instead of the model's (an upper bound for any predictor) */
  oracle?: boolean;
  unitTune?: Partial<UnitTune>;
  /** the hearing check (§9.5): an audiogram in the profile, a truth that partly follows it; `noPrior` ignores it */
  audiogram?: boolean;
  noPrior?: boolean;
  /** the hearing-prior check (learner-model.md §11): the truth's slope on the audiogram (default 1, as in §9.5) */
  audK?: number;
  sessions?: number;
  checkDeterminism?: boolean;
  timing?: number[];
};

export function runUnits(L: UnitLearner, o: UnitOpts): Run {
  const r = rand(hash(`answers:${L.seed}`));
  const gaps = rand(hash(`gaps:${L.seed}`));
  const audiogram = o.audiogram ? unitAudiogram(L.seed) : null;
  const hearing = audiogram ? soundDifficulty({ audiogram }) : null;
  const st: State = { a: L.a, step: new Map(), item: new Map(), ...(audiogram ? { aud: unitAudTruth(audiogram, o.audK ?? 1) } : {}) };
  const sessions: SessionLog[] = [];
  const stats: SessionStat[] = [];
  const preds: Run['preds'] = { model: [], base: [], ewma: [] };
  let now = START;
  let firsts = 0;
  let itf: number | null = null;
  let ff: boolean | null = null;
  let deterministic = true;
  const n = o.sessions ?? UNIT_SESSIONS;
  for (let si = 0; si < n; si++) {
    const step = suggestedStep('L4', unitProgress(sessions, 'L4', TOTALS));
    const seed = deckSeed('L4', step, now);
    const args = {
      unit: 'L4' as const, step, seed, voicesOf: everyone, history: itemHistory(sessions, 'L4'), log: sessions, model: o.model, tune: o.unitTune,
      hearing, ...(o.noPrior ? { prior: () => 0 } : {}),
    };
    const t0 = performance.now();
    const deal = () => {
      if (!o.oracle) return buildDeck(args);
      const pool = playable('L4', step, everyone);
      const p = new Map(pool.map((it) => [it.id, PRACTICE_VOICES.reduce((a, v) => a + truth(o.world, L, st, it as WordItem, v, 4, false).p, 0) / PRACTICE_VOICES.length]));
      return dealDeck(args, pool, p);
    };
    let deck: Card[] = deal();
    o.timing?.push(performance.now() - t0);
    if (o.checkDeterminism && JSON.stringify(deal()) !== JSON.stringify(deck)) deterministic = false;

    const prior = o.noPrior ? undefined : wordHearingPrior(hearing, 'L4', step, () => true);
    const l = fitUnits(sessions, prior);
    const before = sessions.flatMap((s) => s.trials).filter((t) => !t.retest);
    const base = (before.filter((t) => t.correct).length + 1) / (before.length + 2);
    const mine = before.filter((t) => t.contrast.startsWith(`${step}-`));
    const stepRate = (mine.filter((t) => t.correct).length + 1) / (mine.length + 2);
    const expected = new Map(deck.map((c) => [c.key, predict(l, unitKeys(unitTag('L4', step), c.item.id), 0.25, prior?.(c.item.id) ?? 0)]));

    const trials: TrialLog[] = [];
    for (let i = 0; i < deck.length; i++) {
      const card = deck[i]!;
      const it = card.item as WordItem;
      if (card.choice.kind !== 'word') throw new Error('L4 cards are words');
      const options = card.choice.options;
      const { p, sig } = truth(o.world, L, st, it, card.voice, options.length, !!card.retest);
      const ok = r.u() < p;
      const picked = ok ? card.choice.answer : r.pick(options.filter((x) => x !== card.choice.answer));
      const delta = L.eta * learningGain(o.regime, sig) * (card.retest ? 0.5 : 1);
      st.item.set(it.id, (st.item.get(it.id) ?? 0) + delta);
      st.step.set(it.step, (st.step.get(it.step) ?? 0) + 0.25 * delta);
      const at = now + i * 30_000;
      trials.push(...trialsFor({ card, answer: { kind: 'word', picked }, at, ms: Math.round(800 + 900 * (1 - sig) + r.normal(150)), hinted: false }));
      if (!card.retest) {
        firsts++;
        preds.model.push({ p: expected.get(card.key)!, y: ok ? 1 : 0, s: si });
        preds.base.push({ p: base, y: ok ? 1 : 0 });
        preds.ewma.push({ p: stepRate, y: ok ? 1 : 0 });
      }
      if (!score(card, { kind: 'word', picked }).ok) deck = requeue(deck, i, everyone);
    }
    sessions.push({ id: `u${si}`, unit: unitTag('L4', step), title: 'L4', focus: step, startedAt: now, endedAt: now + deck.length * 30_000, trials, effort: null });
    stats.push(sessionStat(trials));
    if (itf === null && stepProgress(sessions, 'L4', 'w1', TOTALS.w1).state === 'familiar') {
      itf = firsts;
      ff = stepTruth(o.world, L, st, 'w1') < 0.8;
    }
    const gap = gapDays(gaps);
    const f = Math.exp(-gap / L.tau);
    for (const m of [st.step, st.item]) for (const [k, v] of m) m.set(k, v * f);
    now += gap * DAY;
  }
  const steps = unitProgress(sessions, 'L4', TOTALS).filter((p) => p.state === 'familiar').length;
  return { itf: itf ?? firsts, reached: itf !== null, budget: firsts, ff, sessions: stats, preds, steps, deterministic, log: sessions };
}
