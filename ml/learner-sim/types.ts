/**
 * 가상 학습자 유형별 재확인(2026-12-14, docs/03-eval/learner-model-recheck-2026-12-14.md).
 * 기존 모의기(core.ts `makeCoreLearner`·`runCore`)를 그대로 쓰고, 학습자를 유형으로 나눠 H(규칙)와 M(학습자 모델)을 비교한다.
 * 유형은 모의기가 이미 가진 값(band=시작 단계·청력 정도의 대리, 높은·낮은 소리 약점)으로 가르고,
 * 인공와우·65세 이상은 가정으로 덧씌운다(아래 OVERRIDE, 문서에 가정으로 적는다).
 *
 *   cd apps/web && TZ=UTC npx vite-node ../../ml/learner-sim/types.ts -- --seed 31 --n 250 --out ../../ml/learner-sim/results/types-seed31.json
 */
process.env.TZ = 'UTC';
import { writeFileSync } from 'node:fs';
import { makeCoreLearner, runCore, type CoreLearner } from './core';
import { bootstrap, mean } from './metrics';
import { hash } from './rand';
import type { Run } from './common';
import { LADDER } from '../../apps/web/src/session/plan';

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const SEED = Number(arg('seed', '31'));
const N = Number(arg('n', '250'));
const OUT = arg('out', '');
if (SEED === 1 || SEED === 2) throw new Error('씨앗 1·2는 사전등록 확인에 쓴 것이라 쓰지 않는다');

type Type = { id: string; label: string; pick: (L: CoreLearner) => boolean; tweak?: (L: CoreLearner) => CoreLearner; start: string };
const entryName = (band: number) => LADDER[({ 1: 0, 2: 1, 3: 3, 4: 3 } as const)[band as 1 | 2 | 3 | 4]]!.title;
const TYPES: Type[] = [
  { id: 'hl-mild', label: '경도 난청(보청기)', pick: (L) => L.band === 4, start: entryName(4) },
  { id: 'hl-mod', label: '중등도 난청(보청기)', pick: (L) => L.band === 3, start: entryName(3) },
  { id: 'hl-modsev', label: '중등고도 난청(보청기)', pick: (L) => L.band === 2, start: entryName(2) },
  { id: 'hl-severe', label: '고도 난청(보청기)', pick: (L) => L.band === 1, start: entryName(1) },
  // 가정: 인공와우 사용자는 높은 소리 약점이 크고 목소리마다 편차가 크다
  {
    id: 'ci', label: '인공와우(가정)', pick: (L) => L.band <= 2, start: entryName(2),
    tweak: (L) => {
      const s0 = new Map(L.s0); for (const [k, v] of s0) s0.set(k, v - 0.4);
      const voice = Object.fromEntries(Object.entries(L.voice).map(([k, v]) => [k, v * 2]));
      return { ...L, s0, voice, weak: { high: Math.min(L.weak.high, -1.2), low: L.weak.low } };
    },
  },
  // 가정: 65세 이상은 배우는 속도가 느리고(eta×0.6) 잊는 속도가 빠르며(tau×0.7) 연습 시간이 짧다(5분)
  { id: 'age65', label: '65세 이상(가정)', pick: (L) => L.band >= 2, start: entryName(3), tweak: (L) => ({ ...L, eta: L.eta * 0.6, tau: L.tau * 0.7, minutes: 5 }) },
];

const rows: Record<string, unknown>[] = [];
const t0 = performance.now();
for (const T of TYPES) {
  const pairs: { H: Run; M: Run }[] = [];
  for (let i = 0; pairs.length < N && i < N * 20; i++) {
    const world = hash(`world:${SEED}:${T.id}:${i}`);
    let L = makeCoreLearner(world, i);
    if (!T.pick(L)) continue;
    if (T.tweak) L = T.tweak(L);
    pairs.push({ H: { ...runCore(L, { world, regime: 'R1', model: false }), log: [] }, M: { ...runCore(L, { world, regime: 'R1', model: true }), log: [] } });
  }
  const share = (r: Run, f: (a: number) => boolean) => (r.sessions.length ? r.sessions.filter((s) => f(s.acc)).length / r.sessions.length : NaN);
  const stat = (k: 'H' | 'M') => {
    const rs = pairs.map((p) => p[k]);
    return {
      itf: mean(rs.map((r) => r.itf)), reached: mean(rs.map((r) => (r.reached ? 1 : 0))),
      F50: mean(rs.map((r) => share(r, (a) => a < 0.5))), E95: mean(rs.map((r) => share(r, (a) => a > 0.95))),
      inBand: mean(rs.map((r) => share(r, (a) => a >= 0.7 && a <= 0.85))),
      R3: mean(rs.map((r) => r.sessions.filter((s) => s.missRun >= 3).length / Math.max(1, r.sessions.length))),
      steps: mean(rs.map((r) => r.steps)),
    };
  };
  const ffOf = (rs: Run[]) => { const x = rs.filter((r) => r.ff !== null); return x.length ? x.filter((r) => r.ff).length / x.length : NaN; };
  const dItf = bootstrap(pairs.length, (idx) => mean(idx.map((i) => pairs[i]!.M.itf - pairs[i]!.H.itf)), 1000);
  const dFF = bootstrap(pairs.length, (idx) => ffOf(idx.map((i) => pairs[i]!.M)) - ffOf(idx.map((i) => pairs[i]!.H)), 1000);
  const dF50 = bootstrap(pairs.length, (idx) => mean(idx.map((i) => share(pairs[i]!.M, (a) => a < 0.5) - share(pairs[i]!.H, (a) => a < 0.5))), 1000);
  rows.push({ id: T.id, label: T.label, n: pairs.length, start: T.start, H: stat('H'), M: stat('M'), dItf, dFF, dF50 });
  console.error(`${T.id} done ${((performance.now() - t0) / 1000).toFixed(0)}s`);
}
const out = { seed: SEED, n: N, regime: 'R1', note: 'A(핵심 소리 세션) 맥락. 학습자 유형은 모의기 값(band, 약점)과 가정(인공와우·65+) 덧씌움', rows };
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.rows.map((r: any) => ({ id: r.id, n: r.n, itfH: r.H.itf.toFixed(1), itfM: r.M.itf.toFixed(1), dItf: `${r.dItf.est.toFixed(1)} [${r.dItf.lo.toFixed(1)},${r.dItf.hi.toFixed(1)}]`, dFF: `${(100 * r.dFF.est).toFixed(1)} [${(100 * r.dFF.lo).toFixed(1)},${(100 * r.dFF.hi).toFixed(1)}]`, dF50: `${(100 * r.dF50.est).toFixed(2)} [${(100 * r.dF50.lo).toFixed(2)},${(100 * r.dF50.hi).toFixed(2)}]` })), null, 1));
