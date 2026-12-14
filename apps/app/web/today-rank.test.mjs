// 오늘 탭 랭킹 칸 값 시험: node web/today-rank.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// 전시판(다른 사람 줄이 있는 판) 시험은 모듈 상태가 달라 따로 한 번 더 돌린다
const EXH = process.argv.includes('--exhibit');
if (EXH) globalThis.window = { LIPLAB_EXHIBIT: true };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
const { todayRank, stepOfLeague } = await import('./today-rank.js');

const tests = [];
const test = (name, fn) => { if ((name.includes('전시판') ? true : false) === EXH) tests.push([name, fn]); };
const reset = () => { mem.clear(); };
const rec = (best) => mem.set('liplab.rank.rec.lipread', JSON.stringify({ bestScore: best, bestTime: 60, lastScore: best, lastTime: 60, hasPlayed: true }));

test('기록이 없으면 none (앱에 든 예시 점수는 내 기록이 아니다)', () => {
  reset();
  assert.equal(todayRank().kind, 'none');
});

test('기록은 있고 별명을 안 켰으면 played — 순위를 지어내지 않는다', () => {
  reset(); rec(16);
  const r = todayRank();
  assert.equal(r.kind, 'played'); assert.equal(r.best, 16); assert.equal(r.rank, undefined);
});

test('별명을 켰어도 순위표에 나 혼자면 1위라고 하지 않고 played', () => {
  reset(); rec(16); mem.set('liplab.rank.join', '1');
  assert.equal(todayRank().kind, 'played');
});

test('처음 온 주가 이번 주면 새싹 리그, 그 뒤엔 경기 리그', () => {
  reset(); rec(16);
  mem.set('liplab.rank.since', '12월 둘째 주');
  assert.equal(todayRank().league, '새싹 리그');
  mem.set('liplab.rank.since', '11월 첫째 주');
  assert.equal(todayRank().league, '은 리그');
});

test('계단 세 칸: 새싹·구리=0, 은=1, 금·별빛=2, 모르면 0', () => {
  assert.deepEqual(['새싹 리그', '구리 리그', '은 리그', '금 리그', '별빛 리그', '??'].map(stepOfLeague), [0, 0, 1, 2, 2, 0]);
});

test('다른 사람 줄이 있을 때(전시판) 순위·사람 수·지난주 대비가 나온다', () => {
  reset(); rec(21); mem.set('liplab.rank.join', '1');
  const r = todayRank();
  assert.equal(r.kind, 'rank');
  assert.ok(r.rank >= 1 && r.rank <= r.size && r.size > 1, JSON.stringify(r));
  assert.ok(Number.isInteger(r.delta) && r.delta >= 0);
});

let bad = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { bad += 1; console.log(`FAIL ${name}\n     ${e.message}`); }
}
console.log(`\n${tests.length - bad}/${tests.length} 통과`);
if (!EXH && !bad) bad = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--exhibit'], { stdio: 'inherit' }).status;
process.exit(bad ? 1 : 0);
