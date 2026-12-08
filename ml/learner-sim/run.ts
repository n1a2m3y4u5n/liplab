/**
 * The pre-registered comparison (docs/03-ml/learner-model.md §2–3): heuristic H vs learner model M, paired per learner.
 *
 *   cd apps/web && TZ=UTC npx vite-node ../../ml/learner-sim/run.ts -- --seed 0 --n 300
 *
 * Seed 0 = exploration (tuning allowed), seed 1 = confirmation (run once, frozen code). Writes
 * ml/learner-sim/results/seed<N>.json and prints the decision table.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { todayPlan } from '../../apps/web/src/session/plan';
import { buildDeck as coreDeck, deckSeed as coreSeed } from '../../apps/web/src/session/deck';
import { buildDeck as unitDeck, deckSeed as unitSeed } from '../../apps/web/src/listen/deck';
import type { SessionLog } from '../../apps/web/src/state/practice';
import { itemHistory } from '../../apps/web/src/state/units';
import { PRACTICE_VOICES, type Regime, type Run } from './common';
import { makeCoreLearner, runCore } from './core';
import { bootstrap, brier, calibration, calibrationSlope, logLoss, mean, quantile, type Pred } from './metrics';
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
const HERE = dirname(fileURLToPath(import.meta.url));
const world = 1000 + SEED; // the item world (shared item difficulties) for this seed

type Pair = { H: Run; M: Run; F?: Run };
const share = (xs: { acc: number }[], f: (a: number) => boolean) => (xs.length ? xs.filter((s) => f(s.acc)).length / xs.length : NaN);
const perLearner = (runs: Run[], f: (r: Run) => number) => runs.map(f);

function summarize(pairs: Pair[]) {
  const pol = (k: 'H' | 'M' | 'F') => {
    const runs = pairs.map((p) => p[k]!);
    const ffs = runs.filter((r) => r.ff !== null);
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
      FF: ffs.length ? ffs.filter((r) => r.ff).length / ffs.length : NaN,
      budget: mean(runs.map((r) => r.budget)),
    };
  };
  const diff = (f: (r: Run) => number) => bootstrap(pairs.length, (idx) => mean(idx.map((i) => f(pairs[i]!.M) - f(pairs[i]!.H))));
  const ffRate = (idx: number[], k: 'H' | 'M') => {
    const xs = idx.map((i) => pairs[i]![k]).filter((r) => r.ff !== null);
    return xs.length ? xs.filter((r) => r.ff).length / xs.length : NaN;
  };
  const preds = (k: 'H' | 'M', which: 'model' | 'base' | 'ewma') => pairs.flatMap((p) => p[k].preds[which]);
  const pq = (xs: Pred[]) => ({ n: xs.length, logLoss: logLoss(xs), brier: brier(xs), ece: calibration(xs).ece, ...calibrationSlope(xs) });
  const hasF = pairs.every((p) => p.F);
  const vs = (a: 'M' | 'F', b: 'H' | 'F', f: (r: Run) => number) => bootstrap(pairs.length, (idx) => mean(idx.map((i) => f(pairs[i]![a]!) - f(pairs[i]![b]!))));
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
          },
        }
      : {}),
    diff: {
      itf: diff((r) => r.itf),
      F50: diff((r) => share(r.sessions, (a) => a < 0.5)),
      E95: diff((r) => share(r.sessions, (a) => a > 0.95)),
      R3: diff((r) => r.sessions.filter((s) => s.missRun >= 3).length / r.sessions.length),
      FF: bootstrap(pairs.length, (idx) => ffRate(idx, 'M') - ffRate(idx, 'H')),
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

/** The §2.4 decision for one context. */
function decide(r1: ReturnType<typeof summarize>, r2: ReturnType<typeof summarize> | undefined, sp: { median: number }, det: boolean) {
  const checks = {
    primary: r1.diff.itf.hi < 0,
    F50: r1.diff.F50.hi <= 0.01,
    FF: !(r1.diff.FF.hi > 0.02),
    ECE: r1.prediction.onM.model.ece <= 0.05,
    R2: r2 ? r2.diff.itf.hi <= 0.05 * r2.H.itfMean : false,
    speed: sp.median < 5,
    determinism: det,
  };
  return { checks, ship: Object.values(checks).every(Boolean) };
}

const files = ['apps/web/src/listen/learner.ts', 'apps/web/src/listen/deck.ts', 'apps/web/src/session/deck.ts', 'apps/web/src/session/plan.ts', 'apps/web/src/state/practice.ts', 'apps/web/src/state/units.ts', 'ml/learner-sim/core.ts', 'ml/learner-sim/units.ts', 'ml/learner-sim/common.ts', 'ml/learner-sim/run.ts', 'ml/learner-sim/metrics.ts', 'ml/learner-sim/rand.ts'];
const root = join(HERE, '..', '..');
const sha = Object.fromEntries(files.map((f) => [f, createHash('sha256').update(readFileSync(join(root, f))).digest('hex').slice(0, 16)]));

const t0 = performance.now();
const out: Record<string, unknown> = { seed: SEED, n: N, world, sha };
const timing = { core: [] as number[], units: [] as number[] };
let sampleCore: SessionLog[] = [];
let sampleUnit: SessionLog[] = [];
const results: Record<string, Record<string, ReturnType<typeof summarize>>> = {};
for (const ctx of ['A', 'B'] as const) {
  if (CTX !== 'all' && CTX !== ctx) continue;
  results[ctx] = {};
  for (const regime of REGIMES) {
    const pairs: Pair[] = [];
    for (let i = 0; i < N; i++) {
      const check = i < 10;
      if (ctx === 'A') {
        const L = makeCoreLearner(world, i);
        const H = runCore(L, { world, regime, model: false, checkDeterminism: check });
        const M = runCore(L, { world, regime, model: true, checkDeterminism: check, timing: timing.core });
        // ablation (reported, not part of the decision): the same chooser without the model, 'focus on sounds not familiar yet' only
        const F = runCore(L, { world, regime, model: true, tune: { useP: false } });
        if (i === 0 && regime === 'R1') sampleCore = M.log;
        pairs.push({ H: { ...H, log: [] }, M: { ...M, log: [] }, F: { ...F, log: [] } });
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
  }
}
out.results = results;
const sp = sampleCore.length && sampleUnit.length ? speed(sampleCore, sampleUnit) : null;
out.speed = sp;
out.simDeckMs = { core: { median: quantile(timing.core, 0.5), p95: quantile(timing.core, 0.95) }, units: { median: quantile(timing.units, 0.5), p95: quantile(timing.units, 0.95) } };
if (sp) {
  out.decision = {
    A: results.A?.R1 ? decide(results.A.R1, results.A.R2, sp.coreM, results.A.R1.deterministic && (results.A.R2?.deterministic ?? true) && sp.sameTwice) : null,
    B: results.B?.R1 ? decide(results.B.R1, results.B.R2, sp.unitM, results.B.R1.deterministic && (results.B.R2?.deterministic ?? true) && sp.sameTwice) : null,
  };
}
out.seconds = (performance.now() - t0) / 1000;
mkdirSync(join(HERE, 'results'), { recursive: true });
const file = join(HERE, 'results', `seed${SEED}${CTX === 'all' && N === 300 ? '' : `-${CTX}-n${N}`}.json`);
writeFileSync(file, JSON.stringify(out, null, 1));

// ── print ──
const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const pct = (x: number) => (Number.isFinite(x) ? `${(100 * x).toFixed(1)}%` : '-');
for (const [ctx, byR] of Object.entries(results)) {
  for (const [regime, s] of Object.entries(byR)) {
    console.log(`\n== ${ctx} ${regime} (n=${N}, seed ${SEED}) ==`);
    console.log(`ITF mean  H ${f(s.H.itfMean)}  M ${f(s.M.itfMean)}  diff ${f(s.diff.itf.est)} [${f(s.diff.itf.lo)}, ${f(s.diff.itf.hi)}]   median H ${f(s.H.itfMedian)} M ${f(s.M.itfMedian)}   reached H ${pct(s.H.reached)} M ${pct(s.M.reached)}`);
    console.log(`F50       H ${pct(s.H.F50)}  M ${pct(s.M.F50)}  diff ${pct(s.diff.F50.est)} [${pct(s.diff.F50.lo)}, ${pct(s.diff.F50.hi)}]`);
    console.log(`E95       H ${pct(s.H.E95)}  M ${pct(s.M.E95)}  diff ${pct(s.diff.E95.est)} [${pct(s.diff.E95.lo)}, ${pct(s.diff.E95.hi)}]`);
    console.log(`in band   H ${pct(s.H.inBand)}  M ${pct(s.M.inBand)}   session acc H ${pct(s.H.sessionAcc)} M ${pct(s.M.sessionAcc)}`);
    console.log(`R3 runs   H ${pct(s.H.R3)}  M ${pct(s.M.R3)}  diff ${pct(s.diff.R3.est)} [${pct(s.diff.R3.lo)}, ${pct(s.diff.R3.hi)}]`);
    console.log(`FF        H ${pct(s.H.FF)}  M ${pct(s.M.FF)}  diff ${pct(s.diff.FF.est)} [${pct(s.diff.FF.lo)}, ${pct(s.diff.FF.hi)}]   steps H ${f(s.H.steps, 2)} M ${f(s.M.steps, 2)}`);
    if (s.F && s.ablation) {
      const a = s.ablation;
      console.log(`ablation F (focus only): ITF ${f(s.F.itfMean)}  F−H ${f(a.itfFminusH.est)} [${f(a.itfFminusH.lo)}, ${f(a.itfFminusH.hi)}]  M−F ${f(a.itfMminusF.est)} [${f(a.itfMminusF.lo)}, ${f(a.itfMminusF.hi)}]  E95 F ${pct(s.F.E95)} (M−F ${pct(a.E95MminusF.est)} [${pct(a.E95MminusF.lo)}, ${pct(a.E95MminusF.hi)}])  F50 F ${pct(s.F.F50)}  steps F ${f(s.F.steps, 2)}  FF F ${pct(s.F.FF)}`);
    }
    const pm = s.prediction.onM;
    console.log(`cold start (sessions 1–2) on M: n ${s.prediction.coldM.n}  LL ${f(s.prediction.coldM.logLoss, 3)}  ECE ${f(s.prediction.coldM.ece, 3)}  slope ${f(s.prediction.coldM.slope, 2)}`);
    console.log(`pred on M: model LL ${f(pm.model.logLoss, 3)} ECE ${f(pm.model.ece, 3)} slope ${f(pm.model.slope, 2)} | base LL ${f(pm.base.logLoss, 3)} ECE ${f(pm.base.ece, 3)} | ewma LL ${f(pm.ewma.logLoss, 3)} ECE ${f(pm.ewma.ece, 3)}`);
    const ph = s.prediction.onH;
    console.log(`pred on H: model LL ${f(ph.model.logLoss, 3)} ECE ${f(ph.model.ece, 3)} slope ${f(ph.model.slope, 2)} | base LL ${f(ph.base.logLoss, 3)} | ewma LL ${f(ph.ewma.logLoss, 3)}`);
  }
}
if (sp) console.log(`\nspeed (1,000 sessions; core ${sp.coreTrials} trials, units ${sp.unitTrials}): core H ${f(sp.coreH.median, 2)} ms, M ${f(sp.coreM.median, 2)} ms (p95 ${f(sp.coreM.p95, 2)}); units H ${f(sp.unitH.median, 2)} ms, M ${f(sp.unitM.median, 2)} ms (p95 ${f(sp.unitM.p95, 2)}); same twice ${sp.sameTwice}`);
console.log(`decision: ${JSON.stringify(out.decision)}`);
console.log(`wrote ${file} in ${f(out.seconds as number)} s`);
