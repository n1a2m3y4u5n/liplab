/**
 * 고도 난청 시작 경로 모의(2026-12-14, docs/03-eval/learner-model-recheck-2026-12-14.md 6절).
 * 제품 앱(apps/app/web)의 추천 코드 learner.js `recommend`를 그대로 돌린다. 가상 학습자는 core.ts `makeCoreLearner`의
 * band 1(고도) 학습자: 능력(a)·배우는 속도(eta)·잊는 속도(tau)·연습 시간을 그대로 쓰고, 짝마다 참 어려움은 아래 가정 표로 준다.
 *   A '지금': 청력 정보 없음 → 첫 과제 모음 짝(L2-0), 다음부터 학습자 모델
 *   B '고도 경로': 청력 정보가 고도 → listen-stages.json paths.severe 순서(있음·없음 → 길이·횟수 → 음절 수 → 높낮이 → 큰 모음), 마치면 학습자 모델
 * 같은 학습자·같은 답 난수로 A와 B를 짝지어 돌린다. 익숙해짐은 제품 규칙(그 짝의 최근 8답이 85% 이상).
 *
 *   cd apps/web && TZ=UTC npx vite-node ../../ml/learner-sim/severe-path.ts -- --seed 37 --n 250 --out ../../ml/learner-sim/results/severe-path-seed37.json
 */
process.env.TZ = 'UTC';
import { writeFileSync } from 'node:fs';
import { makeCoreLearner, type CoreLearner } from './core';
import { bootstrap, mean } from './metrics';
import { hash, hnorm, rand, sigmoid } from './rand';
import { gapDays, learningGain } from './common';

const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };
// @ts-expect-error 제품 앱은 JS
const { recommend } = await import('../../apps/app/web/learner.js');
// @ts-expect-error JSON
const STAGES = (await import('../../apps/app/web/data/listen-stages.json')).default as { pairs: Pair[]; paths: { severe: { pairs: string[] } } };

type Item = { play: string; answer: string; options: string[] };
type Pair = { id: string; unit: string; step: string; ready: boolean; items: Item[] };
type Ev = { kind: 'listen'; pid: string; ok: boolean; t: number; n: number; play: string };

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const SEED = Number(arg('seed', '37'));
const N = Number(arg('n', '250'));
const OUT = arg('out', '');
const SESSIONS = 30;
const ROUND = 8; // 듣기 한 판 = 짝 하나 8문항(p1-listen TOTAL_PAIR)
if (SEED === 1 || SEED === 2) throw new Error('씨앗 1·2는 사전등록 확인에 쓴 것이라 쓰지 않는다');

/**
 * 가정 1: 단계의 참 어려움(로짓). core.ts 의 D(음절·낱말 짝 detect −1.2, 큰 모음 vowels −0.6, 자음 −0.2~0.6)에 맞춰 놓고,
 * 소리 있음/없음·길이·횟수처럼 크기와 시간만으로 갈리는 짝은 더 쉽게 둔다(Erber 위계: 감지 < 구별).
 */
const D_STEP: Record<string, number> = {
  '있음·없음': -2.4, '소리 수·길이': -1.8, '무슨 소리': -1.4, '음절 수': -1.2, '길이': -1.4, '높낮이': -0.9, 'Ling-6': -0.6,
  '큰 대조': -0.6, '작은 대조': 0.0, '이중모음': 0.2, '방식': -0.2, '위치': 0.3, '높은 소리': 0.4, '평음·경음·격음': 0.4, '받침': 0.3,
  '1음절': 0.3, '2음절 주제별': 0.3, '3음절': 0.2, '구': 0.5, '짧은 문장': 0.5, '질문에 답하기': 0.6, '소음': 1.0, '전화 음질': 1.0, '안내 방송': 1.0,
  '가격': 0.2, '시간·날짜': 0.3, '번호': 0.3,
};
/**
 * 가정 2: 고도 난청은 소리의 세부(주파수 모양)에 기대는 짝이 더 어렵다(SPEC × 이 값만큼 더 어렵게). 크기·길이·횟수는 0.
 * 민감도: SPEC 0(가정 없음)·1(기본)·2(두 배).
 */
const SPEC_STEP: Record<string, number> = { '있음·없음': 0, '소리 수·길이': 0, '음절 수': 0, '길이': 0, '무슨 소리': 0.3, '높낮이': 0.3, 'Ling-6': 0.5 };
const specOf = (p: Pair) => SPEC_STEP[p.step] ?? 0.5;

const PAIRS = new Map(STAGES.pairs.map((p) => [p.id, p]));
const roundItems = (p: Pair) => Array.from({ length: Math.max(ROUND, p.items.length) }, (_, i) => p.items[i % p.items.length]!);
const SEV_PROFILE = { lv1: '소리는 들리나 말소리 구별 어려움' };
const START = Date.UTC(2027, 0, 4, 9);

type Cond = { spec: number; shift: number };
type Out = { firstId: string; firstOk: boolean; firstAcc: number; vowel: boolean; pathDone: boolean; familiar: number; itf: number | null; F50: number; inBand: number; E95: number; eyes: boolean };

function run(L: CoreLearner, world: number, severe: boolean, c: Cond): Out {
  const r = rand(hash(`sev-answers:${L.seed}`)); // A·B 같은 답 난수
  const gaps = rand(hash(`sev-gaps:${L.seed}`));
  const s0 = new Map<string, number>(); for (const p of STAGES.pairs) s0.set(p.id, hnorm(L.seed, `s0:${p.id}`, 0.35));
  const s = new Map(s0); let a = L.a + c.shift;
  const events: Ev[] = []; const accs: number[] = [];
  let now = START; let firstId = ''; let firsts = 0; let itf: number | null = null;
  const fam = (id: string) => { const xs = events.filter((e) => e.pid === id).slice(-8); return xs.length >= 8 && xs.filter((e) => e.ok).length / 8 >= 0.85; };
  const profile = severe ? SEV_PROFILE : {};
  for (let si = 0; si < SESSIONS; si++) {
    let ok = 0; let n = 0;
    for (let round = 0; round < (L.minutes === 10 ? 2 : 1); round++) {
      const rec = recommend({ events, profile }) as { id: string } | null;
      const pair = PAIRS.get(rec?.id ?? 'L2-0')!;
      if (!firstId) firstId = pair.id;
      for (const it of roundItems(pair)) {
        const k = it.options.length;
        const d = (D_STEP[pair.step] ?? 0.3) + 0.25 * (k - 2) + c.spec * specOf(pair) + hnorm(world, `pair:${pair.id}`, 0.3) + hnorm(world, `item:${it.play}`, 0.3) + hnorm(L.seed, `li:${it.play}`, 0.2);
        const sig = sigmoid(a + (s.get(pair.id) ?? 0) - d);
        const right = r.u() < 1 / k + (1 - 1 / k) * sig;
        events.push({ kind: 'listen', pid: pair.id, ok: right, t: now + n * 4000, n: k, play: it.play });
        firsts += 1; n += 1; if (right) ok += 1;
        const delta = L.eta * learningGain('R1', sig);
        s.set(pair.id, (s.get(pair.id) ?? 0) + delta);
        for (const q of STAGES.pairs) if (q.id !== pair.id && q.unit === pair.unit && q.step === pair.step) s.set(q.id, (s.get(q.id) ?? 0) + 0.3 * delta);
        a += 0.02 * delta;
        if (itf === null && fam(pair.id)) itf = firsts;
      }
    }
    accs.push(ok / n);
    const days = gapDays(gaps); now += days * 86_400_000;
    const f = Math.exp(-days / L.tau);
    for (const [id, v] of s) { const b = s0.get(id) ?? 0; s.set(id, b + (v - b) * f); }
  }
  const ids = new Set(events.map((e) => e.pid));
  const path = STAGES.paths.severe.pairs;
  const pathEv = events.filter((e) => path.includes(e.pid)).slice(-16);
  return {
    firstId, firstOk: fam(firstId), firstAcc: accs[0]!, vowel: fam('L2-0') || fam('L2-1') || fam('L2-2'),
    pathDone: path.every(fam), familiar: [...ids].filter(fam).length, itf,
    F50: mean(accs.map((x) => (x < 0.5 ? 1 : 0))), inBand: mean(accs.map((x) => (x >= 0.7 && x <= 0.85 ? 1 : 0))), E95: mean(accs.map((x) => (x > 0.95 ? 1 : 0))),
    eyes: severe && pathEv.length >= 16 && pathEv.filter((e) => e.ok).length / 16 < 0.6,
  };
}

const CONDS: (Cond & { id: string })[] = [
  { id: '기본(SPEC 1)', spec: 1, shift: 0 }, { id: 'SPEC 0', spec: 0, shift: 0 }, { id: 'SPEC 2', spec: 2, shift: 0 }, { id: '능력 −0.5', spec: 1, shift: -0.5 },
];
const learners: { L: CoreLearner; world: number }[] = [];
for (let i = 0; learners.length < N && i < N * 20; i++) {
  const world = hash(`world:${SEED}:hl-severe:${i}`);
  const L = makeCoreLearner(world, i);
  if (L.band === 1) learners.push({ L, world });
}
const rows: Record<string, unknown>[] = [];
const t0 = performance.now();
for (const c of CONDS) {
  const pairs = learners.map(({ L, world }) => ({ A: run(L, world, false, c), B: run(L, world, true, c) }));
  const stat = (k: 'A' | 'B') => {
    const xs = pairs.map((p) => p[k]);
    const itfs = xs.map((x) => x.itf).filter((x): x is number => x !== null);
    return {
      first: [...new Set(xs.map((x) => x.firstId))].join(','), firstOk: mean(xs.map((x) => +x.firstOk)), firstAcc: mean(xs.map((x) => x.firstAcc)),
      vowel: mean(xs.map((x) => +x.vowel)), pathDone: mean(xs.map((x) => +x.pathDone)), familiar: mean(xs.map((x) => x.familiar)),
      anyFam: mean(xs.map((x) => +(x.itf !== null))), itf: itfs.length ? mean(itfs) : null,
      F50: mean(xs.map((x) => x.F50)), inBand: mean(xs.map((x) => x.inBand)), E95: mean(xs.map((x) => x.E95)), eyes: mean(xs.map((x) => +x.eyes)),
    };
  };
  const d = (f: (o: Out) => number) => bootstrap(pairs.length, (idx) => mean(idx.map((i) => f(pairs[i]!.B) - f(pairs[i]!.A))), 1000);
  rows.push({ cond: c.id, n: pairs.length, A: stat('A'), B: stat('B'), dFirstOk: d((o) => +o.firstOk), dVowel: d((o) => +o.vowel), dF50: d((o) => o.F50), dFirstAcc: d((o) => o.firstAcc) });
  console.error(`${c.id} done ${((performance.now() - t0) / 1000).toFixed(0)}s`);
}
const out = { seed: SEED, n: N, sessions: SESSIONS, note: '제품 learner.js recommend 그대로. A 지금(모음 짝부터) / B 고도 경로. 참 어려움은 가정 표(D_STEP·SPEC_STEP)', rows };
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
const pc = (x: number) => (100 * x).toFixed(0);
const ci = (b: { est: number; lo: number; hi: number }) => `${pc(b.est)} [${pc(b.lo)}, ${pc(b.hi)}]`;
for (const r of rows as any[]) {
  console.log(`${r.cond} n=${r.n}`);
  for (const k of ['A', 'B']) { const x = r[k]; console.log(`  ${k} 첫과제 ${x.first} 도달 ${pc(x.firstOk)}% 첫판 ${pc(x.firstAcc)}% 큰모음 ${pc(x.vowel)}% 경로끝 ${pc(x.pathDone)}% 익숙한짝 ${x.familiar.toFixed(1)} 첫익숙까지 ${x.itf?.toFixed(0)}답(${pc(x.anyFam)}%) F50 ${pc(x.F50)}% 띠 ${pc(x.inBand)}% E95 ${pc(x.E95)}% 눈먼저 ${pc(x.eyes)}%`); }
  console.log(`  B−A 첫과제 ${ci(r.dFirstOk)} 큰모음 ${ci(r.dVowel)} F50 ${ci(r.dF50)} 첫판 ${ci(r.dFirstAcc)}`);
}
