// 오늘 탭 코치 추천 카드 값(today-plan.js) 확인.  node web/today-plan.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
const P = await import('./today-plan.js');
const C = await import('./curriculum.js');
const { planCard, eul, times, whenWord, newlyDone } = P;
const CP = await import('./coach-plan.js');

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 17, 15).getTime();
let failed = 0;
const check = (name, fn) => { try { store.clear(); fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };
// 1·2단계 통과, 3단계 입 모양 통과로 저장(6×3, CURR7) — 지금 칸 = 3단계 듣기
const passes = {}; const PASSES0 = passes; for (const id of ['s1.listen', 's1.speak', 's2.listen', 's2.lips', 's2.speak', 's3.lips']) passes[id] = { t: NOW - 3 * DAY, by: 'rule' };
const wrong = (t, a, b) => ({ t, kind: 'listen', pid: 'L3-4', item: '소리', ok: false, pair: [a, b], chosen: '조리', n: 2 });

check('조사: 을/를, 횟수 말', () => {
  assert.equal(eul('ㅅ'), '을'); assert.equal(eul('ㅏ'), '를'); assert.equal(eul('듣기'), '를'); assert.equal(eul('구별'), '을');
  assert.equal(times(3), '세 번'); assert.equal(times(12), '12번');
});
check('때 말: 하루면 오늘·어제, 여러 날이면 최근', () => {
  assert.equal(whenWord([NOW - DAY], NOW), '어제'); assert.equal(whenWord([NOW], NOW), '오늘');
  assert.equal(whenWord([NOW - DAY, NOW - 3 * DAY], NOW), '최근');
});
check('어제 ㅅ을 ㅈ으로 세 번 → 맨 위 줄은 ㅅ·ㅈ 듣기, 이유는 기록 그대로', () => {
  const events = [wrong(NOW - DAY, 'ㅅ', 'ㅈ'), wrong(NOW - DAY + 1000, 'ㅅ', 'ㅈ'), wrong(NOW - DAY + 2000, 'ㅅ', 'ㅈ')];
  const c = planCard({ events, rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  assert.equal(c.items.length, 3);
  assert.equal(c.items[0].name, 'ㅅ·ㅈ 듣기');
  assert.equal(c.why, '어제 ㅅ을 ㅈ으로 세 번 들어서 이 짝을 골랐어요 · 통과까지 9문제');
  assert.equal(c.items[0].next, true); assert.equal(c.items[0].right, '8문제 시작'); // 3단계 듣기는 아직 통과 전이라 한 판 문제 수
  // 통과한 칸이면 남은 수 대신 복습(FIXA)
  const done = planCard({ events, rounds: [], passes: { ...passes, 's3.listen': { t: NOW - 3 * DAY, by: 'rule' } }, profile: { startPoint: 1 }, now: NOW });
  assert.equal(done.items[0].name, 'ㅅ·ㅈ 듣기'); assert.equal(done.items[0].right, '복습 시작');
  assert.equal(c.items.filter((x) => x.next).length, 1);
});
check('오늘 한 줄은 끝냄(체크), 파란 단추는 다음 줄로', () => {
  const events = [wrong(NOW - DAY, 'ㅅ', 'ㅈ'), { t: NOW - 3600e3, kind: 'listen', pid: 'L3-4', item: '사과', ok: true, n: 2 }];
  const c = planCard({ events, rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  assert.equal(c.items[0].done, true); assert.equal(c.items[0].next, false);
  assert.equal(c.items[1].next, true); assert.match(c.items[1].right, /시작$/);
  assert.doesNotMatch(c.items[0].right, /시작/);
});
check('기록이 없으면 지어낸 수 없이 시작 칸부터', () => {
  const c = planCard({ events: [], rounds: [], passes: {}, profile: {}, now: NOW });
  assert.ok(c.items.length >= 1);
  // FIXA: 새로 시작한 사람은 왜 이 단계부터인지(소리 확인 전 기본 4단계), 시작 단추는 실제 한 판 문제 수, 통과까지 남은 수는 이유 줄에
  assert.equal(c.why, '소리 확인 전이라 기본으로 4단계 낱말부터 골랐어요 · 통과까지 12문제');
  assert.equal(c.items[0].right, '8문제 시작');
});
check('통과한 칸이 있으면 통과 칸 수로', () => {
  const c = planCard({ events: [], rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  assert.equal(c.items[0].name, '3단계 듣기');
  assert.equal(c.why, '6칸을 통과해서 다음 차례를 골랐어요 · 통과까지 12문제');
});
check('듣기: 문제 수를 다 채웠고 섞어서 판만 없으면 통과까지 섞어서 한 판(CURR7)', () => {
  const events = Array.from({ length: 14 }, (_, i) => ({ t: NOW - 3 * DAY + (i % 2) * DAY + i * 1000, kind: 'listen', pid: 'L3-4', item: '사', ok: true, n: 2 }));
  const c = planCard({ events, rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  assert.equal(c.items[0].id, 's3.listen'); assert.match(c.why, / · 통과까지 섞어서 한 판$/);
});
check('판 칸 오른쪽 글은 한 판 수를 지어내지 않음(남은 수는 이유 줄)', () => {
  const all = {}; for (const r of C.STAGES6) for (const x of r.cells) if ((x.n <= 4 || x.id === 's5.listen') && x.status === 'open') all[x.id] = { t: NOW - DAY, by: 'rule' };
  const c = planCard({ events: [], rounds: [], passes: all, profile: { startPoint: 1 }, now: NOW });
  const sp = c.items.find((x) => x.id === 's5.speak');
  assert.ok(sp, '5단계 말해 보기가 추천에 있어야 함'); assert.match(sp.right, /^(시작)?$/); assert.doesNotMatch(sp.right, /문장/);
});
check('코치에서 [적용]한 계획이 있으면 그 줄·수(3줄까지), 다음 날은 규칙 추천', () => {
  const rule = planCard({ events: [], rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  CP.applyPlan({ items: [{ cellId: 's3.listen', count: 4, reason: '' }, { cellId: 's5.speak', count: 6, reason: '' }, { cellId: 's2.lips', count: 2, reason: '' }, { cellId: 's1.speak', count: 3, reason: '' }] }, NOW);
  const c = planCard({ events: [], rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  assert.equal(c.coach, true);
  assert.deepEqual(c.items.map((x) => [x.id, x.right]), [['s3.listen', '4문제 시작'], ['s5.speak', '6문장'], ['s2.lips', '2짝']]);
  assert.equal(c.why, '코치와 정한 오늘 계획이에요 · 4개 중 3개');
  const d = planCard({ events: [], rounds: [], passes, profile: { startPoint: 1 }, now: NOW + DAY });
  assert.deepEqual(d.items.map((x) => x.id), rule.items.map((x) => x.id));
  CP.clearApplied();
});
check('없앤 바꾸기 저장값(liplab.today.rot)은 지운다', () => {
  localStorage.setItem('liplab.today.rot', '{"day":"x","n":2}');
  planCard({ events: [], rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  assert.equal(localStorage.getItem('liplab.today.rot'), null);
});
check('새로 끝낸 줄·오늘 칸은 한 번만 팝', () => {
  const x = newlyDone(['a'], true, NOW); assert.deepEqual(x.ids, ['a']); assert.equal(x.week, true);
  const y = newlyDone(['a', 'b'], true, NOW); assert.deepEqual(y.ids, ['b']); assert.equal(y.week, false);
});
check('다음 단계로 건너뛴 줄은 「다음 단계 ·」 이름, 지금 단계에 틀린 것이 있으면 그것 먼저', () => {
  const p0 = C.listenLessons(3)[0].p; const it = p0.items[0].answer;
  // SPEAK34 로 3단계 ④가 열려 있으므로, 다음 단계 줄이 생기게 3단계 ④를 통과로 둔다(PRACT3 합치기)
  const passes = { ...PASSES0, 's3.speak': { t: NOW - 3 * DAY, by: 'rule' } };
  const plain = planCard({ events: [], rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  const cur = plain.map.curRow;
  for (const x of plain.items) { if (x.stage > cur) assert.match(x.name, /^다음 단계 · \d단계 /); else assert.doesNotMatch(x.name, /^다음 단계/); }
  assert.ok(plain.items.some((x) => x.stage > cur), '지금 단계 ③만 남아 다음 단계 줄이 있어야 함');
  const events = [{ t: NOW - DAY, kind: 'listen', pid: p0.id, item: it, ok: false, n: 2 }];
  const c = planCard({ events, rounds: [], passes, profile: { startPoint: 1 }, now: NOW });
  // SPEAK34 합친 뒤(MERGE 12-17): 3단계 ④가 열려 다음 단계 줄이 하나뿐이라, 틀린 기록이 있으면 todayPlan 이 먼저 지금 단계 '틀린 짝' 줄을
  // 넣고 다음 단계 줄이 빠질 수 있다. 그때는 'wrongOnly' 대신 첫 줄이 지금 단계 틀림 줄이면 된다(지금 단계 틀린 것이 먼저라는 뜻은 같음)
  const w = c.items.find((x) => x.why === 'wrongOnly');
  if (w) { assert.equal(w.name, `${cur}단계 틀린 것만`); assert.equal(w.href, `#/practice/listen?wrong=${cur}`); assert.equal(w.left, '1문제'); }
  else { assert.equal(c.items[0].stage, cur); assert.ok(['wrong', 'confused'].includes(c.items[0].why), c.items[0].why); assert.ok(!c.items.some((x) => x.stage > cur)); }
  assert.equal(c.items.length, 3);
  assert.ok(c.items.filter((x) => x.stage > cur).length < plain.items.filter((x) => x.stage > cur).length);
  assert.ok(c.why.length > 0);
});
check('통과 규칙(RULE)은 그대로', () => assert.deepEqual([C.RULE.passN, C.RULE.passAcc, C.RULE.passDays], [12, 0.85, 2]));

if (failed) { console.log(`\n${failed}개 실패`); process.exit(1); }
console.log('\n모두 통과');
