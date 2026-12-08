/**
 * Post-hoc look at the FF guard (docs/03-ml/learner-model.md §5.5). NOT pre-registered and never part of the decision.
 *
 *   cd apps/web && TZ=UTC npx vite-node ../../ml/learner-sim/posthoc.ts -- --seed 1 --n 2000
 *
 * FF is a rate among the learners who reached 'familiar' within the budget, and M brings more learners there than H.
 * This splits the FF difference into the learners both policies brought there (same people, paired) and the learners
 * only M brought there (a change in who is counted).
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Regime, Run } from './common';
import { makeCoreLearner, runCore } from './core';
import { bootstrap } from './metrics';

process.env.TZ = 'UTC';
const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1]! : d;
};
const SEED = Number(arg('seed', '1'));
const N = Number(arg('n', '2000'));
const world = 1000 + SEED;
const HERE = dirname(fileURLToPath(import.meta.url));

const rate = (xs: boolean[]) => (xs.length ? xs.filter(Boolean).length / xs.length : NaN);
const out: Record<string, unknown> = { seed: SEED, n: N, note: 'post hoc, not pre-registered' };
for (const regime of ['R1', 'R2'] as Regime[]) {
  const pairs: { H: Run; M: Run }[] = [];
  for (let i = 0; i < N; i++) {
    const L = makeCoreLearner(world, i);
    pairs.push({ H: { ...runCore(L, { world, regime, model: false }), log: [] }, M: { ...runCore(L, { world, regime, model: true }), log: [] } });
  }
  const both = pairs.filter((p) => p.H.ff !== null && p.M.ff !== null);
  const onlyM = pairs.filter((p) => p.H.ff === null && p.M.ff !== null);
  const onlyH = pairs.filter((p) => p.H.ff !== null && p.M.ff === null);
  const diffBoth = bootstrap(both.length, (idx) => rate(idx.map((i) => both[i]!.M.ff!)) - rate(idx.map((i) => both[i]!.H.ff!)));
  const r = {
    reachedBoth: both.length,
    reachedOnlyM: onlyM.length,
    reachedOnlyH: onlyH.length,
    ffBothH: rate(both.map((p) => p.H.ff!)),
    ffBothM: rate(both.map((p) => p.M.ff!)),
    ffBothDiff: diffBoth,
    ffOnlyM: rate(onlyM.map((p) => p.M.ff!)),
    ffOnlyH: rate(onlyH.map((p) => p.H.ff!)),
  };
  out[regime] = r;
  const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
  console.log(
    `${regime}: reached by both ${r.reachedBoth}, only M ${r.reachedOnlyM}, only H ${r.reachedOnlyH} | FF on both: H ${pct(r.ffBothH)} M ${pct(r.ffBothM)} diff ${pct(diffBoth.est)} [${pct(diffBoth.lo)}, ${pct(diffBoth.hi)}] | FF only-M ${pct(r.ffOnlyM)} only-H ${pct(r.ffOnlyH)}`,
  );
}
writeFileSync(join(HERE, 'results', `posthoc-ff-seed${SEED}-n${N}.json`), JSON.stringify(out, null, 2));
