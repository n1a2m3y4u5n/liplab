process.env.TZ = 'UTC';
import { makeCoreLearner, runCore } from '../core';
import { hash } from '../rand';
import { LADDER, stepMastery } from '../../../apps/web/src/session/plan';
import { targetPhoneme } from '../../../apps/web/src/state/practice';
let shown = 0;
for (let i = 0; shown < 3 && i < 200; i++) {
  const world = hash(`world:31:hl-severe:${i}`);
  const L = makeCoreLearner(world, i);
  if (L.band !== 1) continue;
  const run = runCore(L, { world, regime: 'R1', model: false });
  const sm = stepMastery(run.log);
  const keys = Object.entries(sm).filter(([k]) => k.startsWith("detect")); const uT = run.log.flatMap((s: any) => s.trials).filter((t: any) => t.answer === "우" && t.options.includes("아")); const hintedU = uT.filter((t: any) => t.hinted).length; const ret = uT.filter((t: any) => t.retest).map((t: any) => t.correct); const voices = [...new Set(uT.map((t: any) => t.voice))];
  const units = [...new Set(run.log.map((s) => s.unit))];
  const sets = LADDER[0]!.sets.map((set) => set.map((a) => `${a}→${targetPhoneme(a, set)}`).join(','));
  const lastAcc = run.sessions.slice(-5).map((s: any) => s.acc.toFixed(2));
  const ans = new Map<string, number>(); for (const s of run.log) for (const t of s.trials) if (!t.retest) ans.set(t.answer + '/' + t.options.join(''), (ans.get(t.answer + '/' + t.options.join('')) ?? 0) + 1);
  console.log(JSON.stringify({ i, keys, nU: uT.length, hintedU, ret, voices, lastAcc }));
  shown++;
}
