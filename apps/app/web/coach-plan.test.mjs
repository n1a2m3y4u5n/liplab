// AI 코치 계산(coach-plan.js) 확인.  node web/coach-plan.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
const P = await import('./coach-plan.js');
const C = await import('./curriculum.js');

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 17, 15).getTime(); // 지역 시간 오후 3시
let failed = 0;
const check = (name, fn) => { try { store.clear(); fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };
const wrong = (pair, t, pid = 'L3-4') => ({ kind: 'listen', pid, ok: false, pair, n: 2, t });
const right = (t, pid = 'L3-4') => ({ kind: 'listen', pid, ok: true, n: 2, t });

check('서버 칸 목록(catalog.json)이 catalog() 와 같다(다르면 node web/_qa/coach-catalog.mjs)', () => {
  const server = JSON.parse(readFileSync(new URL('../../api/src/liplab_api/modules/coach/catalog.json', import.meta.url), 'utf8'));
  assert.deepEqual(server, P.catalogForServer());
  assert.equal(server.length, 16);
});
check('수치 범위·분 어림이 서버와 같다', () => {
  const py = readFileSync(new URL('../../api/src/liplab_api/modules/coach/service.py', import.meta.url), 'utf8');
  assert.match(py, /COUNT_RANGE = \{"answers": \(2, 20\), "rounds": \(1, 8\)\}/);
  assert.match(py, /PER_MIN = \{"answers": 0\.5, "rounds": 1\.0\}/);
  assert.match(py, /MAX_MINUTES = 30/); assert.match(py, /MAX_ITEMS = 5/);
  assert.deepEqual(P.COUNT_RANGE, { answers: [2, 20], rounds: [1, 8] }); assert.equal(P.MAX_MINUTES, 30); assert.equal(P.MAX_ITEMS, 5);
  assert.ok(py.includes(P.RULE_LINE), '통과 규칙 한 줄이 같다');
});
check('통과 규칙 한 줄은 RULE 그대로(12문제 85% 2일)', () => {
  assert.equal(P.RULE_LINE, '통과 판정은 규칙대로 해요 · 12문제 85% 2일');
  assert.deepEqual([C.RULE.passN, C.RULE.passAcc, C.RULE.passDays], [12, 0.85, 2]);
});
check('첫 말: 가장 최근 연습한 날 가장 많이 헷갈린 짝(AI 없이)', () => {
  const y = NOW - DAY;
  const events = [wrong(['ㅅ', 'ㅈ'], y), wrong(['ㅅ', 'ㅈ'], y + 1), wrong(['ㅅ', 'ㅈ'], y + 2), wrong(['ㄴ', 'ㄷ'], y + 3), right(y + 4), wrong(['ㅁ', 'ㅂ'], NOW - 5 * DAY)];
  assert.equal(P.openingLine({ events, rounds: [], profile: {}, now: NOW, passes: {} }), '어제 ㅅ을 ㅈ으로 세 번 들었어요. 오늘은 그 짝부터 할까요?');
});
check('첫 말: 오늘·모음·낱말 조사', () => {
  assert.match(P.openingLine({ events: [wrong(['ㅏ', 'ㅓ'], NOW - 1000)], rounds: [], profile: {}, now: NOW, passes: {} }), /^오늘 ㅏ를 ㅓ로 한 번 들었어요/);
  assert.match(P.openingLine({ events: [wrong(['선', '산'], NOW - 3 * DAY)], rounds: [], profile: {}, now: NOW, passes: {} }), /^3일 전에 선을 산으로 한 번/);
});
check('첫 말: 기록이 없으면 지금 칸부터', () => {
  assert.equal(P.openingLine({ events: [], rounds: [], profile: { startPoint: 2 }, now: NOW, passes: {} }), '아직 기록이 없어요. 오늘은 2단계 듣기부터 가볍게 해 볼까요?');
});
check('첫 말: 틀린 것 없이 연습했으면 연습한 날 수와 지금 칸', () => {
  const events = [right(NOW - DAY), right(NOW - 2 * DAY)];
  assert.match(P.openingLine({ events, rounds: [], profile: { startPoint: 3 }, now: NOW, passes: {} }), /^최근 7일 중 2일 연습했어요\. 오늘은 4단계 듣기를 이어서 할까요\?$/); // 시작점 3 → 4단계
});
check('빠른 질문 칩: 헷갈린 소리가 있으면 그 소리로', () => {
  assert.equal(P.quickChips({ events: [wrong(['ㅅ', 'ㅈ'], NOW - DAY)], now: NOW })[0], '왜 ㅅ이 어려워요?');
  assert.equal(P.quickChips({ events: [wrong(['ㅏ', 'ㅓ'], NOW - DAY)], now: NOW })[0], '왜 ㅏ가 어려워요?');
  assert.equal(P.quickChips({ events: [], now: NOW })[0], '오늘 뭐부터 할까요?');
  assert.deepEqual(P.quickChips({ events: [], now: NOW }).slice(1), ['쉬운 걸로', '내일 계획 보기']);
});
check('서버로 보내는 요약: 칸 기록·헷갈린 짝·연습한 날만(이름·이메일·녹음 없음)', () => {
  const events = [...Array.from({ length: 6 }, (_, i) => right(NOW - DAY + i)), wrong(['ㅅ', 'ㅈ'], NOW - DAY + 10), wrong(['ㅅ', 'ㅈ'], NOW - 2 * DAY)];
  const s = P.summaryFor({ events, rounds: [], profile: { startPoint: 3, name: '홍길동' }, now: NOW, passes: {} });
  assert.deepEqual(Object.keys(s).sort(), ['cells', 'confused', 'cur', 'days7']);
  const c = s.cells.find((x) => x.id === 's3.listen');
  assert.deepEqual([c.n, c.acc, c.passed], [8, 75, false]);
  assert.deepEqual(s.confused, [{ heard: 'ㅅ', as: 'ㅈ', n: 2 }]);
  assert.equal(s.days7, 2);
  assert.ok(!JSON.stringify(s).includes('홍길동'));
});
check('규칙 추천 → 계획(문제 칸 8문제·판 칸 3판), 분 어림', () => {
  const rule = C.todayPlan({ events: [], rounds: [], profile: { startPoint: 2 }, now: NOW, passes: {} });
  const p = P.planFromRule(rule);
  assert.deepEqual(p.items.map((x) => [x.cellId, x.count]), [['s2.listen', 8], ['s2.lips', 3], ['s2.speak', 3]]);
  assert.equal(p.minutes, 10); // 4 + 3 + 3
});
check('[적용]만 저장, 오늘 날짜만 유효, 오늘 탭은 coachToday 로 받는다', () => {
  const rule = C.todayPlan({ events: [], rounds: [], profile: { startPoint: 2 }, now: NOW, passes: {} });
  assert.equal(P.coachToday(rule, NOW), rule, '적용 전에는 규칙 그대로');
  assert.equal(P.currentPlan({ rule, now: NOW }).from, 'rule');
  const saved = P.applyPlan({ items: [{ cellId: 's3.listen', count: 4, reason: 'ㅅ·ㅈ' }, { cellId: 's5.speak', count: 6, reason: '' }] }, NOW);
  assert.equal(saved.minutes, 8);
  const v = JSON.parse(store.get(P.COACH_KEY));
  assert.equal(v.day, P.dayKey(NOW));
  const today = P.coachToday(rule, NOW);
  assert.deepEqual(today.map((x) => [x.id, x.label, x.why]), [['s3.listen', '4문제 시작', 'coach'], ['s5.speak', '6문장 시작', 'coach']]);
  assert.ok(today[0].href.startsWith('#/practice/listen'));
  assert.equal(P.currentPlan({ rule, now: NOW }).from, 'coach');
  assert.equal(P.coachToday(rule, NOW + DAY), rule, '다음 날에는 규칙으로 돌아간다');
});
check('저장소가 손상되거나 잘못된 줄이어도 깨지지 않는다', () => {
  assert.equal(P.applyPlan({ items: [{ cellId: 's9.x', count: 4 }, { cellId: 's3.lips', count: 99 }] }, NOW), null, '없는 칸·범위 밖 수는 버림');
  store.set(P.COACH_KEY, '{망가짐'); assert.equal(P.appliedToday(NOW), null);
  store.set(P.COACH_KEY, JSON.stringify({ day: P.dayKey(NOW), plan: { items: [{ cellId: 's3.listen', count: 99 }, { cellId: 's2.lips', count: 2 }] } }));
  assert.deepEqual(P.appliedToday(NOW).items.map((x) => x.cellId), ['s2.lips']);
});
check('옛 칸 id 로 저장된 코치 계획(CURR7 전)은 새 듣기 칸으로 읽고, 두 옛 듣기 칸이 겹치면 하나만', () => {
  store.set(P.COACH_KEY, JSON.stringify({ day: P.dayKey(NOW), plan: { items: [{ cellId: 's3.distinguish', count: 4 }, { cellId: 's3.listen-only', count: 6 }, { cellId: 's2.lips', count: 2 }] } }));
  assert.deepEqual(P.appliedToday(NOW).items.map((x) => [x.cellId, x.count]), [['s3.listen', 4], ['s2.lips', 2]]);
});
check('바뀐 줄 표시(8 → 4, 새 칸은 0에서)', () => {
  const d = P.diffPlan({ items: [{ cellId: 'a', count: 8 }, { cellId: 'b', count: 4 }] }, { items: [{ cellId: 'a', count: 4 }, { cellId: 'b', count: 4 }, { cellId: 'c', count: 6 }] });
  assert.deepEqual(d.items.map((x) => [x.prev, x.count, x.changed]), [[8, 4, true], [4, 4, false], [0, 6, true]]);
  assert.equal(d.changedN, 2);
});
check('을/를', () => { assert.equal(P.eulReul('ㅅ'), '을'); assert.equal(P.eulReul('ㅏ'), '를'); assert.equal(P.eulReul('사과'), '를'); assert.equal(P.eulReul('선'), '을'); });

if (failed) { console.log(`\n${failed}개 실패`); process.exit(1); }
console.log('\n모두 통과');
