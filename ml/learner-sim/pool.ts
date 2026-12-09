/**
 * Pools explore.ts outputs (exploration seeds only) by context × regime and prints each variant against H: paired
 * differences with a two-stage bootstrap (worlds, then learners within a world), as in the v2 confirmation (§9.4).
 *
 *   npx vite-node ../../ml/learner-sim/pool.ts -- <dir>/raw-A-*.json
 */
import { readFileSync } from 'node:fs';
import type { Row } from './explore';
import { clusterBootstrap, mean } from './metrics';

const files = process.argv.slice(2).filter((f) => f.endsWith('.json'));
type Raw = { ctx: string; regime: string; seed: number; n: number; worlds?: 'learner' | 'seed'; rows: Record<string, Row[]> };
const groups = new Map<string, Raw[]>();
for (const f of files) {
  const r = JSON.parse(readFileSync(f, 'utf8')) as Raw;
  const k = `${r.ctx} ${r.regime}`;
  groups.set(k, [...(groups.get(k) ?? []), r]);
}
const pct = (x: number) => (100 * x).toFixed(1);
const ffRate = (rs: Row[]) => {
  const xs = rs.filter((r) => r.ff !== null);
  return xs.length ? xs.filter((r) => r.ff).length / xs.length : NaN;
};
for (const [k, raws] of [...groups].sort()) {
  // one item world per file (v1 design), or per learner (v2): then each learner is their own cluster
  const worlds = raws.flatMap((r) =>
    r.worlds === 'learner' ? r.rows.H!.map((_, i) => Object.fromEntries(Object.entries(r.rows).map(([k, v]) => [k, [v[i]!]]))) : [r.rows],
  );
  const n = worlds.reduce((a, w) => a + w.H!.length, 0);
  const names = Object.keys(worlds[0]!).filter((x) => x !== 'H' && worlds.every((w) => w[x]));
  const H = worlds.flatMap((w) => w.H!);
  console.log(`\n== ${k}: seeds ${raws.map((r) => r.seed).join(',')}, n ${n} ==`);
  console.log(`H${' '.repeat(18)} ITF ${mean(H.map((r) => r.itf)).toFixed(1)}  reached ${pct(H.filter((r) => r.reached).length / n)}%  FF ${pct(ffRate(H))}%  F50 ${pct(mean(H.map((r) => r.F50)))}  R3 ${pct(mean(H.map((r) => r.R3)))}  E95 ${pct(mean(H.map((r) => r.E95)))}  acc ${pct(mean(H.map((r) => r.acc)))}`);
  for (const name of names) {
    const M = worlds.flatMap((w) => w[name]!);
    // paired per-learner values, grouped by world
    const pairs = worlds.map((w) => w.H!.map((h, i) => [h, w[name]![i]!] as const));
    const d = (f: (r: Row) => number) => clusterBootstrap(pairs, (ps) => mean(ps.map(([h, m]) => f(m) - f(h))), 500);
    const ff = clusterBootstrap(pairs, (ps) => ffRate(ps.map((p) => p[1])) - ffRate(ps.map((p) => p[0])), 500);
    const matched = clusterBootstrap(pairs.map((w) => w.filter(([h, m]) => h.ff !== null && m.ff !== null)), (ps) => ffRate(ps.map((p) => p[1])) - ffRate(ps.map((p) => p[0])), 500);
    const ci = (x: { est: number; lo: number; hi: number }, p = false) => (p ? `${pct(x.est)} [${pct(x.lo)}, ${pct(x.hi)}]` : `${x.est.toFixed(1)} [${x.lo.toFixed(1)}, ${x.hi.toFixed(1)}]`);
    console.log(
      `${name.padEnd(19)} LL ${(M.reduce((a, r) => a + r.ll[0], 0) / M.reduce((a, r) => a + r.ll[1], 0)).toFixed(3)} cold ${(M.reduce((a, r) => a + r.llCold[0], 0) / M.reduce((a, r) => a + r.llCold[1], 0)).toFixed(3)} | ITF ${mean(M.map((r) => r.itf)).toFixed(1)} Δ ${ci(d((r) => r.itf))} | reached ${pct(M.filter((r) => r.reached).length / n)}% | FF ${pct(ffRate(M))} Δ ${ci(ff, true)} matched ${ci(matched, true)} | F50 Δ ${ci(d((r) => r.F50), true)} | R3 Δ ${ci(d((r) => r.R3), true)} | E95 Δ ${ci(d((r) => r.E95), true)} | acc Δ ${pct(mean(M.map((r) => r.acc)) - mean(H.map((r) => r.acc)))}`,
    );
  }
}
