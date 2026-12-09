/**
 * The pre-registered comparison (docs/03-ml/learner-model.md §2–3, v2 in §9): heuristic H vs learner model M, paired
 * per learner.
 *
 *   cd apps/web && TZ=UTC npx vite-node ../../ml/learner-sim/run.ts -- --seed 2 --n 2000            # v2 confirmation
 *   cd apps/web && TZ=UTC npx vite-node ../../ml/learner-sim/run.ts -- --design v1 --seed 0 --n 300  # v1 as it was
 *
 * v1: seed 0 exploration, seed 1 confirmation, one item world per seed, chooser without upkeep.
 * v2: exploration on seeds 0, 3–9 (explore.ts + pool.ts), confirmation on seed 2 run once; every learner meets their
 * own draw of item difficulties; the v2 chooser (upkeep of familiar sounds), the v1 chooser and the no-P ablation are
 * reported next to it, and a hearing check (audiogram prior) is reported apart. Writes ml/learner-sim/results/ and
 * prints the decision table. The v2 confirmation refuses to overwrite its result (it runs once).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CoreTune } from '../../apps/web/src/listen/learner';
import { todayPlan } from '../../apps/web/src/session/plan';
import { buildDeck as coreDeck, deckSeed as coreSeed } from '../../apps/web/src/session/deck';
import { buildDeck as unitDeck, deckSeed as unitSeed } from '../../apps/web/src/listen/deck';
import type { SessionLog } from '../../apps/web/src/state/practice';
import { itemHistory } from '../../apps/web/src/state/units';
import { PRACTICE_VOICES, type Regime, type Run } from './common';
import { makeCoreLearner, runCore } from './core';
import { bootstrap, brier, calibration, calibrationSlope, logLoss, mean, quantile, type Pred } from './metrics';
import { hash } from './rand';
import { makeUnitLearner, runUnits } from './units';

process.env.TZ = 'UTC';
const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1]! : d;
};
const SEED = Number(arg('seed', '0'));
const N = Number(arg('n', '300'));
const CTX = arg('ctx', 'all');
const REGIMES = (arg('regime', 'all') === 'all' ? ['R1', 'R2'] : [arg('regime', 'R1')]) as Regime[];
const DESIGN = arg('design', 'v2') as 'v1' | 'v2';
/** learners per context × regime in the hearing check (v2, reported only) */
const HEAR_N = Number(arg('hear-n', '1000'));
const FORCE = process.argv.includes('--force');
const HERE = dirname(fileURLToPath(import.meta.url));
/** The item world (shared item difficulties): one per seed in v1, one per learner in v2 (§9.4). */
const worldOf = (i: number) => (DESIGN === 'v1' ? 1000 + SEED : hash(`world:${SEED}:${i}`));
/** The v1 chooser, reported next to v2 (the same code with upkeep and coverage off). */
const V1_TUNE: Partial<CoreTune> = { keep: 0, held: 0, cover: 0 };

type Pair = { H: Run; M: Run; F?: Run; V1?: Run };
const share = (xs: { acc: number }[], f: (a: number) => boolean) => (xs.length ? xs.filter((s) => f(s.acc)).length / xs.length : NaN);
const perLearner = (runs: Run[], f: (r: Run) => number) => runs.map(f);
const ffRateOf = (rs: Run[]) => {
  const xs = rs.filter((r) => r.ff !== null);
  return xs.length ? xs.filter((r) => r.ff).length / xs.length : NaN;
};

function summarize(pairs: Pair[]) {
  const pol = (k: 'H' | 'M' | 'F' | 'V1') => {
    const runs = pairs.map((p) => p[k]!);
    return {
      itfMean: mean(runs.map((r) => r.itf)),
      itfMedian: quantile(runs.map((r) => r.itf), 0.5),
      reached: runs.filter((r) => r.reached).length / runs.length,
      F50: mean(perLearner(runs, (r) => share(r.sessions, (a) => a < 0.5))),
      E95: mean(perLearner(runs, (r) => share(r.sessions, (a) => a > 0.95))),
      inBand: mean(perLearner(runs, (r) => share(r.sessions, (a) => a >= 0.7 && a <= 0.85))),
      R3: mean(perLearner(runs, (r) => r.sessions.filter((s) => s.missRun >= 3).length / r.sessions.length)),
      sessionAcc: mean(runs.flatMap((r) => r.sessions.map((s) => s.acc))),
      steps: mean(runs.map((r) => r.steps)),
      FF: ffRateOf(runs),
      budget: mean(runs.map((r) => r.budget)),
    };
  };
  const vs = (a: 'M' | 'F' | 'V1', b: 'H' | 'F' | 'V1', f: (r: Run) => number) => bootstrap(pairs.length, (idx) => mean(idx.map((i) => f(pairs[i]![a]!) - f(pairs[i]![b]!))));
  const ffVs = (a: 'M' | 'F' | 'V1', b: 'H' | 'V1') => bootstrap(pairs.length, (idx) => ffRateOf(idx.map((i) => pairs[i]![a]!)) - ffRateOf(idx.map((i) => pairs[i]![b]!)));
  const R3 = (r: Run) => r.sessions.filter((s) => s.missRun >= 3).length / r.sessions.length;
  const preds = (k: 'H' | 'M', which: 'model' | 'base' | 'ewma') => pairs.flatMap((p) => p[k].preds[which]);
  const pq = (xs: Pred[]) => ({ n: xs.length, logLoss: logLoss(xs), brier: brier(xs), ece: calibration(xs).ece, ...calibrationSlope(xs) });
  const hasF = pairs.every((p) => p.F);
  const hasV1 = pairs.every((p) => p.V1);
  // FF among the learners both policies brought to 'familiar' (reported: separates who is counted from what changed)
  const both = pairs.filter((p) => p.H.ff !== null && p.M.ff !== null);
  return {
    H: pol('H'),
    M: pol('M'),
    ...(hasF
      ? {
          F: pol('F'),
          ablation: {
            itfFminusH: vs('F', 'H', (r) => r.itf),
            itfMminusF: vs('M', 'F', (r) => r.itf),
            E95MminusF: vs('M', 'F', (r) => share(r.sessions, (a) => a > 0.95)),
            F50MminusF: vs('M', 'F', (r) => share(r.sessions, (a) => a < 0.5)),
            R3MminusF: vs('M', 'F', R3),
            FFFminusH: ffVs('F', 'H'),
          },
        }
      : {}),
    ...(hasV1
      ? {
          V1: pol('V1'),
          v1: {
            itfV1minusH: vs('V1', 'H', (r) => r.itf),
            itfMminusV1: vs('M', 'V1', (r) => r.itf),
            FFV1minusH: ffVs('V1', 'H'),
            FFMminusV1: ffVs('M', 'V1'),
            R3V1minusH: vs('V1', 'H', R3),
          },
        }
      : {}),
    diff: {
      itf: vs('M', 'H', (r) => r.itf),
      F50: vs('M', 'H', (r) => share(r.sessions, (a) => a < 0.5)),
      E95: vs('M', 'H', (r) => share(r.sessions, (a) => a > 0.95)),
      R3: vs('M', 'H', R3),
      FF: ffVs('M', 'H'),
      FFmatched: { n: both.length, ...bootstrap(both.length, (idx) => ffRateOf(idx.map((i) => both[i]!.M)) - ffRateOf(idx.map((i) => both[i]!.H))) },
    },
    prediction: {
      onM: { model: pq(preds('M', 'model')), base: pq(preds('M', 'base')), ewma: pq(preds('M', 'ewma')) },
      onH: { model: pq(preds('H', 'model')), base: pq(preds('H', 'base')), ewma: pq(preds('H', 'ewma')) },
      calibrationTableM: calibration(preds('M', 'model')).table,
      /** cold start: the first two sessions (the priors carry most of the prediction) */
      coldM: pq(preds('M', 'model').filter((x) => (x.s ?? 0) < 2)),
    },
    deterministic: pairs.every((p) => p.H.deterministic && p.M.deterministic),
  };
}

/** The hearing check (§9.5, reported only): the audiogram prior on vs off, and vs H, all with the same audiogram. */
function hearingCheck(runs: { H: Run; P: Run; Z: Run }[]) {
  const n = runs.length;
  const d = (a: 'P' | 'Z', b: 'H' | 'Z', f: (r: Run) => number) => bootstrap(n, (idx) => mean(idx.map((i) => f(runs[i]![a]) - f(runs[i]![b]))));
  const ff = (a: 'P' | 'Z', b: 'H' | 'Z') => bootstrap(n, (idx) => ffRateOf(idx.map((i) => runs[i]![a])) - ffRateOf(idx.map((i) => runs[i]![b])));
  const preds = (k: 'P' | 'Z', cold: boolean) => runs.flatMap((r) => r[k].preds.model.filter((x) => !cold || (x.s ?? 0) < 2));
  const pq = (xs: Pred[]) => ({ n: xs.length, logLoss: logLoss(xs), ece: calibration(xs).ece, ...calibrationSlope(xs) });
  return {
    n,
    itf: { H: mean(runs.map((r) => r.H.itf)), prior: mean(runs.map((r) => r.P.itf)), noPrior: mean(runs.map((r) => r.Z.itf)) },
    itfPriorMinusNoPrior: d('P', 'Z', (r) => r.itf),
    itfPriorMinusH: d('P', 'H', (r) => r.itf),
    itfNoPriorMinusH: d('Z', 'H', (r) => r.itf),
    ffPriorMinusNoPrior: ff('P', 'Z'),
    ffPriorMinusH: ff('P', 'H'),
    R3PriorMinusNoPrior: d('P', 'Z', (r) => r.sessions.filter((s) => s.missRun >= 3).length / r.sessions.length),
    prediction: { prior: pq(preds('P', false)), noPrior: pq(preds('Z', false)), priorCold: pq(preds('P', true)), noPriorCold: pq(preds('Z', true)) },
  };
}

/** A 1,000-session log made by repeating one learner's log later in time (only the length matters for speed). */
function longLog(log: SessionLog[], sessions: number): SessionLog[] {
  const span = (log.at(-1)!.endedAt - log[0]!.startedAt) + 86_400_000;
  const out: SessionLog[] = [];
  for (let k = 0; out.length < sessions; k++) {
    for (const s of log) {
      if (out.length >= sessions) break;
      const dt = k * span;
      out.push({ ...s, id: `${s.id}-${k}`, startedAt: s.startedAt + dt, endedAt: s.endedAt + dt, trials: s.trials.map((t) => ({ ...t, at: t.at + dt })) });
    }
  }
  return out;
}

function speed(coreLog: SessionLog[], unitLog: SessionLog[]) {
  const time = (f: () => unknown) => {
    for (let i = 0; i < 5; i++) f();
    const ts: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now();
      f();
      ts.push(performance.now() - t0);
    }
    return { median: quantile(ts, 0.5), p95: quantile(ts, 0.95) };
  };
  const core = longLog(coreLog, 1000);
  const now = core.at(-1)!.endedAt + 86_400_000;
  const plan = todayPlan({ band: 3, minutes: 10 }, core, now);
  const seed = coreSeed(now, core);
  const units = longLog(unitLog, 1000);
  const uNow = units.at(-1)!.endedAt + 86_400_000;
  const uOpts = { unit: 'L4' as const, step: 'w1' as const, seed: unitSeed('L4', 'w1', uNow), voicesOf: () => PRACTICE_VOICES, history: itemHistory(units, 'L4'), log: units };
  return {
    coreTrials: core.reduce((a, s) => a + s.trials.length, 0),
    unitTrials: units.reduce((a, s) => a + s.trials.length, 0),
    coreH: time(() => coreDeck(plan, core, seed, { model: false })),
    coreM: time(() => coreDeck(plan, core, seed, { model: true })),
    unitH: time(() => unitDeck({ ...uOpts, model: false })),
    unitM: time(() => unitDeck({ ...uOpts, model: true })),
    sameTwice: JSON.stringify(coreDeck(plan, core, seed, { model: true })) === JSON.stringify(coreDeck(plan, core, seed, { model: true })) &&
      JSON.stringify(unitDeck({ ...uOpts, model: true })) === JSON.stringify(unitDeck({ ...uOpts, model: true })),
  };
}

type Summary = ReturnType<typeof summarize>;
/** The decision for one context: §2.4 in v1; §9.3 in v2 (core: + R3 guard; units: non-inferiority + R3 benefit). */
function decide(ctx: 'A' | 'B', r1: Summary, r2: Summary | undefined, sp: { median: number }, det: boolean) {
  const common = {
    F50: r1.diff.F50.hi <= 0.01,
    FF: !(r1.diff.FF.hi > 0.02),
    ECE: r1.prediction.onM.model.ece <= 0.05,
    R2: r2 ? r2.diff.itf.hi <= 0.05 * r2.H.itfMean : false,
    speed: sp.median < 5,
    determinism: det,
  };
  const checks =
    DESIGN === 'v1'
      ? { primary: r1.diff.itf.hi < 0, ...common }
      : ctx === 'A'
        ? { primary: r1.diff.itf.hi < 0, ...common, R3: r1.diff.R3.hi <= 0.01 }
        : { primaryNonInferior: r1.diff.itf.hi <= 0.05 * r1.H.itfMean, secondaryR3: r1.diff.R3.hi < 0, ...common, E95: r1.diff.E95.hi <= 0.02 };
  return { checks, ship: Object.values(checks).every(Boolean) };
}

const files = [
  'apps/web/src/listen/learner.ts', 'apps/web/src/listen/deck.ts', 'apps/web/src/session/deck.ts', 'apps/web/src/session/plan.ts', 'apps/web/src/state/practice.ts',
  'apps/web/src/state/units.ts', 'apps/web/src/hearing/audibility.ts', 'ml/learner-sim/core.ts', 'ml/learner-sim/units.ts', 'ml/learner-sim/common.ts',
  'ml/learner-sim/run.ts', 'ml/learner-sim/metrics.ts', 'ml/learner-sim/rand.ts',
  // the deck reads which talkers recorded each syllable from the clip index (another workstream edits it)
  'apps/web/src/audio/clips.ts', 'apps/web/src/data/devClips.json',
];
const root = join(HERE, '..', '..');
const sha = Object.fromEntries(files.map((f) => [f, createHash('sha256').update(readFileSync(join(root, f))).digest('hex').slice(0, 16)]));

const file =
  DESIGN === 'v1'
    ? join(HERE, 'results', `seed${SEED}${CTX === 'all' && N === 300 ? '' : `-${CTX}-n${N}`}.json`)
    : join(HERE, 'results', `seed${SEED}-v2${CTX === 'all' ? '' : `-${CTX}`}-n${N}.json`);
if (DESIGN === 'v2' && SEED === 2 && existsSync(file) && !FORCE) throw new Error(`${file} exists: the v2 confirmation runs once (docs/03-ml/learner-model.md §9.6)`);

const t0 = performance.now();
const out: Record<string, unknown> = { design: DESIGN, seed: SEED, n: N, worlds: DESIGN === 'v1' ? `one: ${1000 + SEED}` : 'one per learner: hash(`world:${seed}:${i}`)', sha };
const timing = { core: [] as number[], units: [] as number[] };
let sampleCore: SessionLog[] = [];
let sampleUnit: SessionLog[] = [];
const results: Record<string, Record<string, Summary>> = {};
const hearing: Record<string, Record<string, ReturnType<typeof hearingCheck>>> = {};
for (const ctx of ['A', 'B'] as const) {
  if (CTX !== 'all' && CTX !== ctx) continue;
  results[ctx] = {};
  for (const regime of REGIMES) {
    const pairs: Pair[] = [];
    for (let i = 0; i < N; i++) {
      const check = i < 10;
      const world = worldOf(i);
      if (ctx === 'A') {
        const L = makeCoreLearner(world, i);
        const tune = DESIGN === 'v1' ? V1_TUNE : undefined;
        const H = runCore(L, { world, regime, model: false, checkDeterminism: check });
        const M = runCore(L, { world, regime, model: true, tune, checkDeterminism: check, timing: timing.core });
        // reported, not part of the decision: the same chooser without the model's P ('focus' and upkeep only)
        const F = runCore(L, { world, regime, model: true, tune: { ...tune, useP: false } });
        const V1 = DESIGN === 'v2' ? runCore(L, { world, regime, model: true, tune: V1_TUNE }) : null;
        if (i === 0 && regime === 'R1') sampleCore = M.log;
        pairs.push({ H: { ...H, log: [] }, M: { ...M, log: [] }, F: { ...F, log: [] }, ...(V1 ? { V1: { ...V1, log: [] } } : {}) });
      } else {
        const L = makeUnitLearner(world, i);
        const H = runUnits(L, { world, regime, model: false, checkDeterminism: check });
        const M = runUnits(L, { world, regime, model: true, checkDeterminism: check, timing: timing.units });
        if (i === 0 && regime === 'R1') sampleUnit = M.log;
        pairs.push({ H: { ...H, log: [] }, M: { ...M, log: [] } });
      }
    }
    results[ctx]![regime] = summarize(pairs);
    console.error(`${ctx} ${regime} done (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
    if (DESIGN !== 'v2' || HEAR_N <= 0) continue;
    // the hearing check: every learner has an audiogram and a truth that partly follows it (§9.5)
    const hr: { H: Run; P: Run; Z: Run }[] = [];
    for (let i = 0; i < HEAR_N; i++) {
      const world = worldOf(i);
      if (ctx === 'A') {
        const L = makeCoreLearner(world, i);
        hr.push({
          H: { ...runCore(L, { world, regime, model: false, audiogram: true }), log: [] },
          P: { ...runCore(L, { world, regime, model: true, audiogram: true }), log: [] },
          Z: { ...runCore(L, { world, regime, model: true, audiogram: true, noPrior: true }), log: [] },
        });
      } else {
        const L = makeUnitLearner(world, i);
        hr.push({
          H: { ...runUnits(L, { world, regime, model: false, audiogram: true }), log: [] },
          P: { ...runUnits(L, { world, regime, model: true, audiogram: true }), log: [] },
          Z: { ...runUnits(L, { world, regime, model: true, audiogram: true, noPrior: true }), log: [] },
        });
      }
    }
    (hearing[ctx] ??= {})[regime] = hearingCheck(hr);
    console.error(`${ctx} ${regime} hearing check done (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  }
}
out.results = results;
out.hearing = hearing;
const sp = sampleCore.length && sampleUnit.length ? speed(sampleCore, sampleUnit) : null;
out.speed = sp;
out.simDeckMs = { core: { median: quantile(timing.core, 0.5), p95: quantile(timing.core, 0.95) }, units: { median: quantile(timing.units, 0.5), p95: quantile(timing.units, 0.95) } };
if (sp) {
  out.decision = {
    A: results.A?.R1 ? decide('A', results.A.R1, results.A.R2, sp.coreM, results.A.R1.deterministic && (results.A.R2?.deterministic ?? true) && sp.sameTwice) : null,
    B: results.B?.R1 ? decide('B', results.B.R1, results.B.R2, sp.unitM, results.B.R1.deterministic && (results.B.R2?.deterministic ?? true) && sp.sameTwice) : null,
  };
}
out.seconds = (performance.now() - t0) / 1000;
mkdirSync(join(HERE, 'results'), { recursive: true });
writeFileSync(file, JSON.stringify(out, null, 1));

// ── print ──
const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const pct = (x: number) => (Number.isFinite(x) ? `${(100 * x).toFixed(1)}%` : '-');
const ci = (x: { est: number; lo: number; hi: number }, p = false) => (p ? `${pct(x.est)} [${pct(x.lo)}, ${pct(x.hi)}]` : `${f(x.est)} [${f(x.lo)}, ${f(x.hi)}]`);
for (const [ctx, byR] of Object.entries(results)) {
  for (const [regime, s] of Object.entries(byR)) {
    console.log(`\n== ${ctx} ${regime} (n=${N}, seed ${SEED}, design ${DESIGN}) ==`);
    console.log(`ITF mean  H ${f(s.H.itfMean)}  M ${f(s.M.itfMean)}  diff ${ci(s.diff.itf)}   median H ${f(s.H.itfMedian)} M ${f(s.M.itfMedian)}   reached H ${pct(s.H.reached)} M ${pct(s.M.reached)}`);
    console.log(`F50       H ${pct(s.H.F50)}  M ${pct(s.M.F50)}  diff ${ci(s.diff.F50, true)}`);
    console.log(`E95       H ${pct(s.H.E95)}  M ${pct(s.M.E95)}  diff ${ci(s.diff.E95, true)}`);
    console.log(`in band   H ${pct(s.H.inBand)}  M ${pct(s.M.inBand)}   session acc H ${pct(s.H.sessionAcc)} M ${pct(s.M.sessionAcc)}`);
    console.log(`R3 runs   H ${pct(s.H.R3)}  M ${pct(s.M.R3)}  diff ${ci(s.diff.R3, true)}`);
    console.log(`FF        H ${pct(s.H.FF)}  M ${pct(s.M.FF)}  diff ${ci(s.diff.FF, true)}   matched (n ${s.diff.FFmatched.n}) ${ci(s.diff.FFmatched, true)}   steps H ${f(s.H.steps, 2)} M ${f(s.M.steps, 2)}`);
    if (s.F && s.ablation) {
      const a = s.ablation;
      console.log(`ablation F (no P): ITF ${f(s.F.itfMean)}  F−H ${ci(a.itfFminusH)}  M−F ${ci(a.itfMminusF)}  E95 M−F ${ci(a.E95MminusF, true)}  R3 F ${pct(s.F.R3)} (M−F ${ci(a.R3MminusF, true)})  FF F ${pct(s.F.FF)} (F−H ${ci(a.FFFminusH, true)})`);
    }
    if (s.V1 && s.v1) {
      const a = s.v1;
      console.log(`v1 chooser: ITF ${f(s.V1.itfMean)}  V1−H ${ci(a.itfV1minusH)}  M−V1 ${ci(a.itfMminusV1)}  FF V1 ${pct(s.V1.FF)} (V1−H ${ci(a.FFV1minusH, true)}, M−V1 ${ci(a.FFMminusV1, true)})  R3 V1−H ${ci(a.R3V1minusH, true)}  reached V1 ${pct(s.V1.reached)}`);
    }
    const pm = s.prediction.onM;
    console.log(`cold start (sessions 1–2) on M: n ${s.prediction.coldM.n}  LL ${f(s.prediction.coldM.logLoss, 3)}  ECE ${f(s.prediction.coldM.ece, 3)}  slope ${f(s.prediction.coldM.slope, 2)}`);
    console.log(`pred on M: model LL ${f(pm.model.logLoss, 3)} ECE ${f(pm.model.ece, 3)} slope ${f(pm.model.slope, 2)} | base LL ${f(pm.base.logLoss, 3)} ECE ${f(pm.base.ece, 3)} | ewma LL ${f(pm.ewma.logLoss, 3)} ECE ${f(pm.ewma.ece, 3)}`);
    const ph = s.prediction.onH;
    console.log(`pred on H: model LL ${f(ph.model.logLoss, 3)} ECE ${f(ph.model.ece, 3)} slope ${f(ph.model.slope, 2)} | base LL ${f(ph.base.logLoss, 3)} | ewma LL ${f(ph.ewma.logLoss, 3)}`);
  }
}
for (const [ctx, byR] of Object.entries(hearing)) {
  for (const [regime, h] of Object.entries(byR)) {
    const p = h.prediction;
    console.log(
      `\nhearing check ${ctx} ${regime} (n=${h.n}, reported only): ITF H ${f(h.itf.H)} prior ${f(h.itf.prior)} no prior ${f(h.itf.noPrior)} | prior−no prior ${ci(h.itfPriorMinusNoPrior)}  prior−H ${ci(h.itfPriorMinusH)} | FF prior−no prior ${ci(h.ffPriorMinusNoPrior, true)} prior−H ${ci(h.ffPriorMinusH, true)} | R3 prior−no prior ${ci(h.R3PriorMinusNoPrior, true)}`,
    );
    console.log(`  prediction: LL prior ${f(p.prior.logLoss, 3)} vs ${f(p.noPrior.logLoss, 3)}; cold (sessions 1–2) ${f(p.priorCold.logLoss, 3)} vs ${f(p.noPriorCold.logLoss, 3)}; ECE ${f(p.prior.ece, 3)} vs ${f(p.noPrior.ece, 3)}`);
  }
}
if (sp) console.log(`\nspeed (1,000 sessions; core ${sp.coreTrials} trials, units ${sp.unitTrials}): core H ${f(sp.coreH.median, 2)} ms, M ${f(sp.coreM.median, 2)} ms (p95 ${f(sp.coreM.p95, 2)}); units H ${f(sp.unitH.median, 2)} ms, M ${f(sp.unitM.median, 2)} ms (p95 ${f(sp.unitM.p95, 2)}); same twice ${sp.sameTwice}`);
console.log(`decision: ${JSON.stringify(out.decision)}`);
console.log(`wrote ${file} in ${f(out.seconds as number)} s`);
