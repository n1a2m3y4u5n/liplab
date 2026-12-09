/**
 * Exploration only (docs/03-ml/learner-model.md §9): runs H once and several chooser variants on the same learners and
 * writes each learner's outcomes, so seeds can run in parallel and be pooled (pool.ts). Never on a confirmation seed
 * (1 or 2): it refuses to.
 *
 *   cd apps/web && TZ=UTC npx vite-node ../../ml/learner-sim/explore.ts -- --seed 3 --n 500 --ctx A --only 'v2|keep 2' --out <dir>
 *   npx vite-node ../../ml/learner-sim/pool.ts -- <dir>/*.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CoreTune } from '../../apps/web/src/listen/learner';
import type { Regime, Run } from './common';
import { makeCoreLearner, runCore, type CoreOpts } from './core';
import { makeUnitLearner, runUnits, type UnitOpts } from './units';
import { hash } from './rand';

process.env.TZ = 'UTC';
const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1]! : d;
};
const SEED = Number(arg('seed', '0'));
if (SEED === 1 || SEED === 2) throw new Error('seeds 1 and 2 are confirmation seeds: not for exploration');
const N = Number(arg('n', '300'));
/** A core, B units; Ah / Bh the hearing check (every learner has an audiogram and a truth that partly follows it) */
const CTX = arg('ctx', 'A') as 'A' | 'B' | 'Ah' | 'Bh';
const REGIMES = arg('regime', 'R1,R2').split(',') as Regime[];
const ONLY = arg('only', '');
const OUT = arg('out', '.');
/** 'learner' (v2): every learner meets their own draw of item difficulties; 'seed' (v1): one item world per seed */
const WORLDS = arg('worlds', 'learner') as 'learner' | 'seed';

export type CoreVariant = Partial<Pick<CoreOpts, 'model' | 'tune' | 'audiogram' | 'noPrior'>>;
export type UnitVariant = Partial<Pick<UnitOpts, 'model' | 'oracle' | 'unitTune' | 'audiogram' | 'noPrior'>>;
const v1: Partial<CoreTune> = { keep: 0, held: 0, cover: 0 };
export const CORE: Record<string, CoreVariant> = {
  'M v1': { model: true, tune: v1 },
  'F v1': { model: true, tune: { ...v1, useP: false } },
  'keep 1': { model: true, tune: { keep: 1, held: 0.1, cover: 0 } },
  'keep 2': { model: true, tune: { keep: 2, held: 0.1, cover: 0 } },
  'keep 1 cover .05': { model: true, tune: { keep: 1, held: 0.1, cover: 0.05 } },
  'keep 1 cover .1': { model: true, tune: { keep: 1, held: 0.1, cover: 0.1 } },
  'keep 1 cover .2': { model: true, tune: { keep: 1, held: 0.1, cover: 0.2 } },
  'keep 1 held .2': { model: true, tune: { keep: 1, held: 0.2, cover: 0 } },
  'keep 2 cover .1': { model: true, tune: { keep: 2, held: 0.1, cover: 0.1 } },
};
export const UNIT: Record<string, UnitVariant> = {
  'M v1': { model: true },
  'M .70': { model: true, unitTune: { target: 0.7 } },
  'M .74': { model: true, unitTune: { target: 0.74 } },
  'oracle .78': { model: true, oracle: true },
  'oracle .70': { model: true, oracle: true, unitTune: { target: 0.7 } },
};

/** The hearing check: H and both model arms see the same audiogram and truth; only the deck's use of it differs. */
const HEAR_CORE: Record<string, CoreVariant> = {
  'M prior': { model: true, audiogram: true },
  'M no prior': { model: true, audiogram: true, noPrior: true },
};
const HEAR_UNIT: Record<string, UnitVariant> = {
  'M prior': { model: true, audiogram: true },
  'M no prior': { model: true, audiogram: true, noPrior: true },
};

/** What pool.ts needs from one learner's run. */
export type Row = { itf: number; reached: boolean; ff: boolean | null; F50: number; R3: number; E95: number; acc: number; ll: [number, number]; llCold: [number, number] };
const ll = (ps: Run['preds']['model']): [number, number] => [ps.reduce((a, { p, y }) => a - Math.log(Math.max(1e-6, y ? p : 1 - p)), 0), ps.length];
const share = (xs: { acc: number }[], f: (a: number) => boolean) => (xs.length ? xs.filter((s) => f(s.acc)).length / xs.length : NaN);
const row = (r: Run): Row => ({
  itf: r.itf,
  reached: r.reached,
  ff: r.ff,
  F50: share(r.sessions, (a) => a < 0.5),
  R3: r.sessions.filter((s) => s.missRun >= 3).length / r.sessions.length,
  E95: share(r.sessions, (a) => a > 0.95),
  acc: r.sessions.reduce((a, s) => a + s.acc, 0) / r.sessions.length,
  ll: ll(r.preds.model),
  llCold: ll(r.preds.model.filter((x) => (x.s ?? 0) < 2)),
});

const worldOf = (i: number) => (WORLDS === 'seed' ? 1000 + SEED : hash(`world:${SEED}:${i}`));
mkdirSync(OUT, { recursive: true });
const t0 = performance.now();
for (const regime of REGIMES) {
  const rows: Record<string, Row[]> = { H: [] };
  const table = { A: CORE, B: UNIT, Ah: HEAR_CORE, Bh: HEAR_UNIT }[CTX];
  const variants = Object.entries(table).filter(([k]) => !ONLY || ONLY.split('|').includes(k));
  const hear = CTX === 'Ah' || CTX === 'Bh';
  for (let i = 0; i < N; i++) {
    const world = worldOf(i);
    if (CTX === 'A' || CTX === 'Ah') {
      const L = makeCoreLearner(world, i);
      rows.H!.push(row(runCore(L, { world, regime, model: false, audiogram: hear })));
      for (const [k, v] of variants) (rows[k] ??= []).push(row(runCore(L, { world, regime, model: false, ...(v as CoreVariant) })));
    } else {
      const L = makeUnitLearner(world, i);
      rows.H!.push(row(runUnits(L, { world, regime, model: false, audiogram: hear })));
      for (const [k, v] of variants) (rows[k] ??= []).push(row(runUnits(L, { world, regime, model: false, ...(v as UnitVariant) })));
    }
  }
  const file = join(OUT, `raw-${CTX}-${regime}-seed${SEED}-n${N}.json`);
  writeFileSync(file, JSON.stringify({ ctx: CTX, regime, seed: SEED, n: N, worlds: WORLDS, rows }));
  console.log(`${file} (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
}
