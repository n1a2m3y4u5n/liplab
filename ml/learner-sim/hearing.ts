/**
 * The hearing-prior check (docs/03-ml/learner-model.md §11, pre-registered before it ran): should the audiogram prior
 * stay in the core deck's learner model (on since v2) and should the unit deck get it (off)? Three arms on the same
 * learners and audiograms — H (rule), P (model + audiogram prior), Z (model, prior off) — in three truth worlds:
 *
 *   plus   the truth partly follows the audiogram (§9.5 as it was: k = +1; core audiograms tied to the weaknesses)
 *   zero   the truth ignores the audiogram (k = 0; core audiograms drawn apart from the weaknesses)
 *   minus  the truth runs against it (k = −1; independent audiograms). Reported only.
 *
 *   cd apps/web && TZ=UTC npx vite-node ../../ml/learner-sim/hearing.ts -- --seed 19 --n 2000 --ctx A --world zero --out <file>
 *   npx vite-node ../../ml/learner-sim/hearing.ts -- --decide <dir>     # gates and decision from the six files
 *
 * Seeds 0–17 were exploration and 1, 2 earlier confirmations; the confirmation of this check is seed 19, run once.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Regime, Run } from './common';
import { makeCoreLearner, runCore } from './core';
import { bootstrap, calibration, logLoss, mean, type Pred } from './metrics';
import { hash } from './rand';
import { makeUnitLearner, runUnits, unitAudiogram } from './units';

process.env.TZ = 'UTC';
const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1]! : d;
};

type World = 'plus' | 'zero' | 'minus';
const K: Record<World, number> = { plus: 1, zero: 0, minus: -1 };
const share = (xs: { acc: number }[], f: (a: number) => boolean) => (xs.length ? xs.filter((s) => f(s.acc)).length / xs.length : NaN);
const R3 = (r: Run) => r.sessions.filter((s) => s.missRun >= 3).length / r.sessions.length;
const F50 = (r: Run) => share(r.sessions, (a) => a < 0.5);
const E95 = (r: Run) => share(r.sessions, (a) => a > 0.95);
const ffRate = (rs: Run[]) => {
  const xs = rs.filter((r) => r.ff !== null);
  return xs.length ? xs.filter((r) => r.ff).length / xs.length : NaN;
};
type Arm = 'H' | 'P' | 'Z';
type Triple = Record<Arm, Run>;

function summarize(rows: Triple[]) {
  const n = rows.length;
  const d = (a: Arm, b: Arm, f: (r: Run) => number) => bootstrap(n, (idx) => mean(idx.map((i) => f(rows[i]![a]) - f(rows[i]![b]))));
  const ff = (a: Arm, b: Arm) => bootstrap(n, (idx) => ffRate(idx.map((i) => rows[i]![a])) - ffRate(idx.map((i) => rows[i]![b])));
  const arm = (k: Arm) => {
    const rs = rows.map((r) => r[k]);
    return { itf: mean(rs.map((r) => r.itf)), reached: rs.filter((r) => r.reached).length / n, F50: mean(rs.map(F50)), E95: mean(rs.map(E95)), R3: mean(rs.map(R3)), FF: ffRate(rs) };
  };
  const preds = (k: Arm, cold: boolean): Pred[] => rows.flatMap((r) => r[k].preds.model.filter((x) => !cold || (x.s ?? 0) < 2));
  const pq = (xs: Pred[]) => ({ n: xs.length, logLoss: logLoss(xs), ece: calibration(xs).ece });
  const pairs = (a: Arm, b: Arm) => ({ itf: d(a, b, (r) => r.itf), F50: d(a, b, F50), E95: d(a, b, E95), R3: d(a, b, R3), FF: ff(a, b) });
  return {
    n,
    arms: { H: arm('H'), P: arm('P'), Z: arm('Z') },
    PminusH: pairs('P', 'H'),
    PminusZ: pairs('P', 'Z'),
    ZminusH: pairs('Z', 'H'),
    prediction: { P: pq(preds('P', false)), Z: pq(preds('Z', false)), Pcold: pq(preds('P', true)), Zcold: pq(preds('Z', true)) },
  };
}

function run(seed: number, n: number, ctx: 'A' | 'B', world: World, regimes: Regime[]) {
  const k = K[world];
  const out: Record<string, ReturnType<typeof summarize>> = {};
  const t0 = performance.now();
  for (const regime of regimes) {
    const rows: Triple[] = [];
    for (let i = 0; i < n; i++) {
      const w = hash(`world:${seed}:${i}`);
      if (ctx === 'A') {
        const L = makeCoreLearner(w, i);
        // plus keeps §9.5's audiogram (drawn from the learner's simulated weaknesses); zero/minus draw it apart from them
        const aud = world === 'plus' ? { k } : { k, audiogram: (s: number) => unitAudiogram(s) };
        rows.push({
          H: { ...runCore(L, { world: w, regime, model: false, audiogram: true, aud }), log: [] },
          P: { ...runCore(L, { world: w, regime, model: true, audiogram: true, aud }), log: [] },
          Z: { ...runCore(L, { world: w, regime, model: true, audiogram: true, noPrior: true, aud }), log: [] },
        });
      } else {
        const L = makeUnitLearner(w, i);
        rows.push({
          H: { ...runUnits(L, { world: w, regime, model: false, audiogram: true, audK: k }), log: [] },
          P: { ...runUnits(L, { world: w, regime, model: true, audiogram: true, audK: k }), log: [] },
          Z: { ...runUnits(L, { world: w, regime, model: true, audiogram: true, noPrior: true, audK: k }), log: [] },
        });
      }
    }
    out[regime] = summarize(rows);
    console.error(`${ctx} ${world} ${regime} n=${n} done (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  }
  return { seed, n, ctx, world, k, seconds: (performance.now() - t0) / 1000, results: out };
}

type Result = ReturnType<typeof run>;

/** §11.3 gates. Every margin is the one the learner model itself had to pass (§9.3), applied to P, plus 'the prior must
 * not slow learning' (P − Z). Pass in both 'plus' and 'zero' worlds = the context gets the prior. */
function gates(ctx: 'A' | 'B', r: Result) {
  const r1 = r.results.R1!;
  const r2 = r.results.R2!;
  const common = {
    F50: r1.PminusH.F50.hi <= 0.01,
    FF: r1.PminusH.FF.hi <= 0.02,
    ECE: r1.prediction.P.ece <= 0.05,
    R2: r2.PminusH.itf.hi <= 0.05 * r2.arms.H.itf,
    notSlowerR1: r1.PminusZ.itf.hi <= 0.05 * r1.arms.Z.itf,
    notSlowerR2: r2.PminusZ.itf.hi <= 0.05 * r2.arms.Z.itf,
  };
  return ctx === 'A'
    ? { primary: r1.PminusH.itf.hi < 0, ...common, R3: r1.PminusH.R3.hi <= 0.01 }
    : { primaryNonInferior: r1.PminusH.itf.hi <= 0.05 * r1.arms.H.itf, secondaryR3: r1.PminusH.R3.hi < 0, E95: r1.PminusH.E95.hi <= 0.02, ...common };
}

const DECIDE = arg('decide', '');
if (DECIDE) {
  const files = readdirSync(DECIDE).filter((f) => /^hear-[AB]-(plus|zero|minus)-seed\d+\.json$/.test(f));
  const all = files.map((f) => JSON.parse(readFileSync(join(DECIDE, f), 'utf8')) as Result);
  const pick = (ctx: string, world: string) => all.find((x) => x.ctx === ctx && x.world === world);
  const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-');
  const pct = (x: number) => (Number.isFinite(x) ? `${(100 * x).toFixed(1)}%` : '-');
  const ci = (x: { est: number; lo: number; hi: number }, p = false) => (p ? `${pct(x.est)} [${pct(x.lo)}, ${pct(x.hi)}]` : `${f(x.est)} [${f(x.lo)}, ${f(x.hi)}]`);
  const decision: Record<string, unknown> = {};
  for (const ctx of ['A', 'B'] as const) {
    const per: Record<string, unknown> = {};
    for (const world of ['plus', 'zero', 'minus'] as const) {
      const r = pick(ctx, world);
      if (!r) continue;
      const g = gates(ctx, r);
      per[world] = { gates: g, pass: Object.values(g).every(Boolean) };
      for (const regime of ['R1', 'R2'] as const) {
        const s = r.results[regime]!;
        console.log(`\n== ${ctx} ${world} ${regime} (seed ${r.seed}, n ${s.n}) ==`);
        console.log(`ITF  H ${f(s.arms.H.itf)}  P ${f(s.arms.P.itf)}  Z ${f(s.arms.Z.itf)} | P−H ${ci(s.PminusH.itf)}  P−Z ${ci(s.PminusZ.itf)}  Z−H ${ci(s.ZminusH.itf)}`);
        console.log(`FF   H ${pct(s.arms.H.FF)}  P ${pct(s.arms.P.FF)}  Z ${pct(s.arms.Z.FF)} | P−H ${ci(s.PminusH.FF, true)}  P−Z ${ci(s.PminusZ.FF, true)}  Z−H ${ci(s.ZminusH.FF, true)}`);
        console.log(`R3   P−H ${ci(s.PminusH.R3, true)}  P−Z ${ci(s.PminusZ.R3, true)} | F50 P−H ${ci(s.PminusH.F50, true)}  P−Z ${ci(s.PminusZ.F50, true)} | E95 P−H ${ci(s.PminusH.E95, true)}  P−Z ${ci(s.PminusZ.E95, true)}`);
        const p = s.prediction;
        console.log(`pred LL P ${f(p.P.logLoss, 3)} Z ${f(p.Z.logLoss, 3)} | cold P ${f(p.Pcold.logLoss, 3)} Z ${f(p.Zcold.logLoss, 3)} | ECE P ${f(p.P.ece, 3)} Z ${f(p.Z.ece, 3)}`);
      }
      console.log(`gates ${ctx} ${world}: ${JSON.stringify(g)} → ${Object.values(g).every(Boolean) ? 'pass' : 'fail'}`);
    }
    const ok = (w: string) => (per[w] as { pass: boolean } | undefined)?.pass === true;
    decision[ctx] = { ...per, prior: ok('plus') && ok('zero') ? 'on' : 'off' };
  }
  console.log(`\ndecision: A (core) prior ${(decision.A as { prior: string }).prior}, B (units) prior ${(decision.B as { prior: string }).prior}`);
  writeFileSync(join(DECIDE, 'hear-decision.json'), JSON.stringify(decision, null, 1));
} else {
  const SEED = Number(arg('seed', '18'));
  const N = Number(arg('n', '30'));
  const CTX = arg('ctx', 'A') as 'A' | 'B';
  const WORLD = arg('world', 'zero') as World;
  const OUT = arg('out', '');
  if (!OUT) throw new Error('--out <file> is required');
  if (SEED === 19 && existsSync(OUT)) throw new Error(`${OUT} exists: the seed-19 confirmation runs once (learner-model.md §11.4)`);
  if ([1, 2].includes(SEED)) throw new Error('seeds 1 and 2 belong to earlier confirmations');
  const res = run(SEED, N, CTX, WORLD, ['R1', 'R2']);
  writeFileSync(OUT, JSON.stringify(res, null, 1));
  console.error(`wrote ${OUT} (${res.seconds.toFixed(0)} s)`);
}
