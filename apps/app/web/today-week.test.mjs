// 오늘 탭 이번 주 '시작 전' 칸 시험: node web/today-week.test.mjs
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); } };
const { firstDay, beforeCount, dayKey, joinedAt } = await import('./today-week.js');
// UUIDv7: 앞 48비트가 만든 시각(ms)
const v7 = (t) => { const h = t.toString(16).padStart(12, '0'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-7abc-8def-0123456789ab`; };
const TUE = new Date(2026, 11, 15, 10).getTime(); // 2026-12-15 화요일
const SUN = new Date(2026, 11, 20, 10).getTime();
const W = (...s) => [...s, ...Array(7 - s.length).fill('none')];
const tests = [
  ['오늘(화) 가입한 새 계정: 월요일은 시작 전(✕ 아님)', () => assert.equal(beforeCount(W('none', 'today'), '2026-12-15', TUE), 1)],
  ['지난주에 시작한 계정: 시작 전 칸 없음(월요일 ✕ 그대로)', () => assert.equal(beforeCount(W('none', 'today'), '2026-12-08', TUE), 0)],
  ['이번 주 수요일에 시작, 오늘 일요일: 월·화만 시작 전', () => assert.equal(beforeCount(W('none', 'none', 'none', 'none', 'none', 'none', 'today'), '2026-12-16', SUN), 2)],
  ['처음 본 날보다 앞서 연습한 날이 있으면 그날부터(다른 기기에서 하던 사람)', () => assert.equal(beforeCount(W('done', 'today'), '2026-12-15', TUE), 0)],
  ['오늘 칸과 앞으로 올 날은 시작 전으로 세지 않는다', () => assert.equal(beforeCount(W('none', 'today'), '2026-12-25', TUE), 1)],
  ['firstDay: 처음이면 오늘을 적고, 다음에는 그 날을 그대로', () => {
    mem.clear(); assert.equal(firstDay('u1', TUE), '2026-12-15'); assert.equal(firstDay('u1', SUN), '2026-12-15');
  }],
  ['firstDay: 계정마다 따로', () => { mem.clear(); firstDay('u1', TUE); assert.equal(firstDay('u2', SUN), '2026-12-20'); }],
  ['joinedAt: v7 계정 번호에서 만든 시각을 읽고, v7이 아니면 null', () => {
    assert.equal(joinedAt(v7(TUE)), TUE); assert.equal(joinedAt('u1'), null); assert.equal(joinedAt('0f8fad5b-d9cb-469f-a165-70867728950e'), null);
  }],
  ['firstDay: v7 계정은 기기 기록과 상관없이 가입한 날(다른 기기·다시 설치해도 같음)', () => {
    mem.clear(); const id = v7(TUE); assert.equal(firstDay(id, SUN), '2026-12-15');
  }],
  ['dayKey 는 기기 시각 기준 날짜', () => assert.equal(dayKey(TUE), '2026-12-15')],
];
let bad = 0;
for (const [n, f] of tests) { try { f(); console.log(`ok   ${n}`); } catch (e) { bad += 1; console.log(`FAIL ${n}\n     ${e.message}`); } }
console.log(`\n${tests.length - bad}/${tests.length} 통과`); process.exit(bad ? 1 : 0);
