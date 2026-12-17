// 기록 탭 맨 위 '오늘 문항 N개 중 M개' 등 집계에서 ③ 소리만 다시(retest) 줄 빼기(FIXA, QAPROD 심각 2).  node web/records-retest.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = globalThis; globalThis.document = { addEventListener() {}, querySelector: () => null, getElementById: () => null, createElement: () => ({ dataset: {}, style: {} }), head: { appendChild() {} }, documentElement: { dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.addEventListener = () => {}; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { logAttempt, logRetest, beginSession, finishSession } = await import('./learn-store.js');
const { dayCounts } = await import('./screens/t4-records.js');

// 한 판 8문제: 첫 시도 2개 맞음, 6개 틀림 → 그중 5개는 ③ 다시 맞힘, 1개는 ③ 다시도 틀림
beginSession('listen');
for (let i = 0; i < 8; i += 1) {
  const ok = i < 2;
  const ref = logAttempt({ kind: 'listen', item: '사', chosen: ok ? '사' : '자', ok, options: ['사', '자'], extra: { pid: 'L3-4', n: 2 }, trace: true });
  if (!ok) logRetest(ref, { kind: 'listen', item: '사', chosen: i < 7 ? '사' : '자', ok: i < 7, options: ['사', '자'], extra: { pid: 'L3-4' } });
}
finishSession('listen');
const d = new Date(); const k = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const rec = dayCounts().get(k);
assert.equal(rec.q, 8, `문항 수는 첫 시도 8개(재시험 6줄 빼고): ${rec.q}`);
assert.equal(rec.ok, 2, `맞힌 수는 첫 시도 2개: ${rec.ok}`);
console.log('ok   기록 탭 집계: 오늘 문항 8개 중 2개(판 끝 화면과 같음)\n\n모두 통과');

// 이번 주: 목소리 공 한 판만 한 날도 연습한 날(QADATA)
{
  const { logRound } = await import('./curriculum.js'); const { applyLearning, resetLearning } = await import('./learn-store.js'); const { USER } = await import('./data.js');
  resetLearning(); logRound({ k: 'ball', s: 1 }); applyLearning();
  assert.equal(USER.week.find((x) => x.today).state, 'done'); assert.equal(USER.weekDays, 1);
  console.log('ok   이번 주: 놀이·목소리 공 판만 한 날도 체크');
}
