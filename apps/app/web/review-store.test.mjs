// 복습 목록 저장소 시험: node web/review-store.test.mjs
import assert from 'node:assert/strict';
import { createReviewStore, mergeLists, mergeItem, keyOf, syncReview, whereText, SOLVED_DAYS, DELETED_DAYS } from './review-store.js';

const DAY = 86_400_000;
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, map: m }; };
let t = Date.UTC(2026, 11, 14, 3, 0, 0);
const clock = { now: () => t, tick: (ms) => { t += ms; } };
const make = (storage = mem()) => ({ storage, s: createReviewStore({ storage, now: clock.now }) });
const wrong = (s, item = '사', extra = {}) => s.record({ t: clock.now(), kind: 'listen', where: '소리 구별', itemId: item, picked: '자', answer: item, ok: false, options: [item, '자'], ...extra });
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('듣기에서 3번 틀리면 한 줄로 합쳐져 3번 틀림, 처음·마지막 시각과 어디서가 남는다', () => {
  const { s } = make();
  const first = t;
  assert.equal(wrong(s, '사', { where: '소리 구별' }), 'added');
  clock.tick(60_000); assert.equal(wrong(s), 'wrong');
  clock.tick(60_000); assert.equal(wrong(s), 'wrong');
  const rows = s.list();
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].wrong, rows[0].right, rows[0].status], [3, 0, 'open']);
  assert.equal(rows[0].first, first); assert.equal(rows[0].last, first + 120_000);
  assert.equal(rows[0].where, '소리 구별');
  assert.deepEqual(rows[0].options, ['사', '자']);
});

test('여섯 걸음: 틀림 → 복습에서 맞힘(목록에서 빠짐) → 맞힌 것에서 되살리기 → 삭제·되돌리기', () => {
  const { s } = make();
  for (let i = 0; i < 3; i += 1) { wrong(s); clock.tick(1000); }
  assert.equal(s.counts().all, 1);
  // 복습에서 맞힘 → 자동 정리: 남은 것에서 빠지고 맞힌 것으로
  assert.equal(s.record({ kind: 'listen', itemId: '사', ok: true }), 'solved');
  assert.equal(s.list().length, 0);
  assert.equal(s.list({ status: 'solved' }).length, 1);
  assert.equal(s.get(keyOf('listen', '사')).right, 1);
  // 되살리기
  s.setStatus([keyOf('listen', '사')], 'open');
  assert.equal(s.list().length, 1);
  // 삭제 → 5초 안에 되돌리기
  const snap = s.setStatus([keyOf('listen', '사')], 'deleted');
  assert.equal(s.list().length, 0); assert.equal(s.statusCounts().open, 0);
  clock.tick(4000);
  assert.equal(s.undo(snap), true);
  assert.equal(s.list().length, 1);
  assert.equal(s.get(keyOf('listen', '사')).wrong, 3);
});

test('되돌리기는 5초가 지나면 하지 않는다', () => {
  const { s } = make();
  wrong(s);
  const snap = s.setStatus([keyOf('listen', '사')], 'deleted');
  clock.tick(5001);
  assert.equal(s.undo(snap), false);
  assert.equal(s.list().length, 0);
});

test('자동 정리를 끄면 맞혀도 남은 것에 둔다(맞힌 횟수만 늘어난다)', () => {
  const { s } = make();
  wrong(s); s.setAutoTidy(false);
  assert.equal(s.record({ kind: 'listen', itemId: '사', ok: true }), 'right');
  const it = s.list()[0];
  assert.deepEqual([it.status, it.right], ['open', 1]);
  assert.equal(s.autoTidy(), false);
});

test('맞힌 것을 다시 틀리면 남은 것으로 돌아오고, 숨긴 것은 숨긴 채로 횟수만 센다', () => {
  const { s } = make();
  wrong(s); s.record({ kind: 'listen', itemId: '사', ok: true });
  clock.tick(1000); wrong(s);
  assert.deepEqual([s.get('listen:사').status, s.get('listen:사').wrong], ['open', 2]);
  s.setStatus(['listen:사'], 'hidden');
  clock.tick(1000); wrong(s);
  assert.deepEqual([s.get('listen:사').status, s.get('listen:사').wrong], ['hidden', 3]);
  assert.equal(s.list().length, 0); assert.equal(s.list({ status: 'hidden' }).length, 1);
});

test('이미 맞힌·숨긴 문항을 연습에서 맞혀도 상태는 그대로, 목록에 없는 문항을 맞힌 것은 기록하지 않는다', () => {
  const { s } = make();
  assert.equal(s.record({ kind: 'listen', itemId: '가', ok: true }), null);
  assert.equal(s.list({ status: 'solved' }).length, 0);
  wrong(s); s.setStatus(['listen:사'], 'hidden');
  assert.equal(s.record({ kind: 'listen', itemId: '사', ok: true }), null);
  assert.equal(s.get('listen:사').status, 'hidden');
});

test('유형별 개수·정렬(최근 틀린 순 · 많이 틀린 순)', () => {
  const { s } = make();
  wrong(s, '사'); clock.tick(1000);
  wrong(s, '자'); wrong(s, '자'); clock.tick(1000);
  s.record({ kind: 'lips', itemId: '바', ok: false, picked: '파' }); clock.tick(1000);
  s.record({ kind: 'speak', itemId: '안녕하세요', ok: false }); s.record({ kind: 'play', itemId: '낱말 맞히기 3', ok: false });
  assert.deepEqual(s.counts(), { all: 5, listen: 2, lips: 1, speak: 1, talk: 0, play: 1 });
  assert.deepEqual(s.list({ type: 'listen' }).map((x) => x.item), ['자', '사']); // 최근 순
  assert.deepEqual(s.list({ type: 'listen', sort: 'many' }).map((x) => [x.item, x.wrong]), [['자', 2], ['사', 1]]);
  assert.equal(s.list({ type: 'talk' }).length, 0);
});

test('맞힌 것은 30일, 삭제 표시는 60일 뒤 정리된다', () => {
  const { s } = make();
  wrong(s, '가'); wrong(s, '나'); wrong(s, '다');
  s.record({ kind: 'listen', itemId: '가', ok: true });
  s.setStatus(['listen:나'], 'deleted');
  clock.tick((SOLVED_DAYS + 1) * DAY);
  wrong(s, '라'); // 저장 때 정리
  assert.equal(s.get('listen:가'), null);
  assert.ok(s.get('listen:나'));
  clock.tick((DELETED_DAYS - SOLVED_DAYS) * DAY + DAY);
  wrong(s, '마');
  assert.equal(s.get('listen:나'), null);
  assert.ok(s.get('listen:다'));
});

test('다른 기기(새 저장소 + 같은 서버 상태): 맞힘·숨김·삭제가 이어진다', () => {
  const server = [];
  const A = make().s;
  wrong(A, '사'); wrong(A, '자'); wrong(A, '바'); wrong(A, '파');
  A.record({ kind: 'listen', itemId: '사', ok: true });
  A.setStatus(['listen:자'], 'hidden');
  A.setStatus(['listen:바'], 'deleted');
  server.splice(0, server.length, ...mergeLists(server, A.forSync(), t));
  const B = make().s; // 새 기기: 저장소 비어 있음
  B.applyRemote(server);
  assert.equal(B.get('listen:사').status, 'solved');
  assert.equal(B.get('listen:자').status, 'hidden');
  assert.equal(B.get('listen:바').status, 'deleted');
  assert.equal(B.get('listen:파').status, 'open');
  assert.deepEqual(B.list().map((x) => x.item), ['파']);
  assert.equal(B.isDirty(), false);
});

test('두 기기가 따로 바꾸면: 횟수는 큰 쪽, 상태는 나중에 바꾼 쪽', () => {
  const a = { key: 'listen:사', type: 'listen', item: '사', where: 'x', options: ['사', '자'], first: 100, last: 500, wrong: 3, right: 0, status: 'open', statusAt: 500 };
  const b = { ...a, first: 200, last: 400, wrong: 2, right: 1, status: 'solved', statusAt: 450 };
  const m = mergeItem(a, b);
  assert.deepEqual([m.first, m.last, m.wrong, m.right, m.status], [100, 500, 3, 1, 'open']);
  const later = mergeItem(a, { ...b, statusAt: 600 });
  assert.equal(later.status, 'solved');
});

test('되돌리기 뒤 상태가 다른 기기에서도 이긴다(되돌린 시각이 더 최신)', () => {
  const A = make().s; wrong(A);
  const server1 = mergeLists([], A.forSync(), t);
  clock.tick(1000);
  const snap = A.setStatus(['listen:사'], 'deleted'); // 삭제가 서버에 올라감
  const server2 = mergeLists(server1, A.forSync(), t);
  clock.tick(1000);
  A.undo(snap);
  const server3 = mergeLists(server2, A.forSync(), t);
  assert.equal(server3[0].status, 'open');
});

test('예전 연습 기록에서 틀린 것만 한 번 가져온다', () => {
  const { s } = make();
  const ev = [
    { t: 1000, kind: 'listen', item: '사', ok: false, chosen: '자' }, { t: 2000, kind: 'listen', item: '사', ok: false, chosen: '차' },
    { t: 3000, kind: 'review', item: '바', ok: false, chosen: '파' }, { t: 4000, kind: 'listen', item: '마', ok: true },
    { t: 5000, kind: 'talk', item: '병원에 왔어요', ok: true }, { t: 6000, kind: 'speak', item: '안녕하세요', ok: false },
  ];
  assert.equal(s.migrate([], ev), 3);
  assert.equal(s.migrate([], ev), 0);
  assert.deepEqual([s.get('listen:사').wrong, s.get('listen:사').first, s.get('listen:사').last], [2, 1000, 2000]);
  assert.deepEqual(s.get('listen:바').options, ['바', '파']);
  assert.equal(s.get('speak:안녕하세요').type, 'speak');
});

test('깨진 저장 내용·잘못된 서버 값은 걸러 낸다', () => {
  const st = mem(); st.setItem('liplab.review.v1', '{broken');
  const { s } = make(st);
  assert.equal(s.list().length, 0);
  s.applyRemote([{ key: 'x', type: 'video', item: '사' }, { type: 'listen', item: '가'.repeat(100), wrong: -4, status: 'zzz', options: ['a', 'b', 'c', 'd', 'e'] }, null]);
  const it = s.list()[0];
  assert.equal(s.list().length, 1);
  assert.deepEqual([it.item.length, it.wrong, it.status, it.options.length], [60, 0, 'open', 4]);
  assert.ok(it.key.length <= 90);
});

test('서버와 맞추기: 올리고, 받은 것을 합치고, 로그인 안 했거나 실패하면 기기 안에 그대로 둔다', async () => {
  const { s } = make();
  wrong(s);
  assert.equal(s.isDirty(), true);
  let sent = null;
  const api = async (path, opts) => { sent = { path, body: opts.body }; return { ok: true, data: { rev: 1, items: [{ ...opts.body.items[0], right: 2, status: 'solved', statusAt: t + 5 }] } }; };
  const ok = await syncReview({ api, ensureLearner: async () => ({ id: 'L1' }), store: s });
  assert.equal(ok, 'ok');
  assert.equal(sent.path, '/learners/L1/review-state');
  assert.equal(sent.body.items[0].key, 'listen:사');
  assert.deepEqual([s.get('listen:사').status, s.get('listen:사').right], ['solved', 2]);
  assert.equal(s.isDirty(), false);
  assert.equal(await syncReview({ api: async () => ({ ok: false, status: 0, down: true }), ensureLearner: async () => ({ id: 'L1' }), store: s }), 'fail');
  assert.equal(await syncReview({ api, ensureLearner: async () => ({ reason: 'login' }), store: s }), 'skip');
});

test('문항 기록(attempt record v1)에서 만든다: 복습에서 푼 것(kind review)은 듣기 문항이고 어디서는 복습', () => {
  const { s } = make();
  const at = (o) => ({ v: 1, id: 'a-1', t: t, kind: 'listen', where: '소리 구별', itemId: '소', shown: '소', answer: '소', picked: '조', ok: false, options: ['소', '조'], ...o });
  assert.equal(s.record(at({})), 'added');
  assert.equal(s.record(at({ kind: 'review', where: '복습', picked: '조', ok: false })), 'wrong');
  assert.equal(s.get('listen:소').where, '복습');
  assert.equal(whereText(s.get('listen:소')), '듣기 > 복습');
  assert.equal(s.record(at({ kind: 'review', where: '복습', picked: '소', ok: true })), 'solved');
  assert.equal(whereText({ type: 'speak', where: '말하기' }), '말하기');
  assert.equal(whereText({ type: 'listen', where: '소리 구별' }), '듣기'); // CURR7: 옛 이름 '소리 구별'·'소리만 듣기'는 합친 이름 '듣기'(유형 이름과 같아 한 번만)
  assert.equal(whereText({ type: 'listen', where: '소리만 듣기' }), '듣기');
  // 기록에서 가져오기: 문항 기록의 틀린 것만, 첫소리 통계 기록은 문항 기록보다 앞선 것만
  const s2 = make().s;
  const attempts = [at({ t: 5000, itemId: '바', picked: '파', options: ['바', '파'] }), at({ t: 6000, itemId: '바', ok: true, picked: '바' })];
  const events = [{ t: 1000, kind: 'listen', item: '마', ok: false, chosen: '나' }, { t: 5000, kind: 'listen', item: '바', ok: false, chosen: '파' }];
  assert.equal(s2.migrate(attempts, events), 2);
  assert.deepEqual([s2.get('listen:바').wrong, s2.get('listen:마').wrong], [1, 1]);
});

test('어려웠던 말 합치기: 같은 말은 한 줄·틀린 횟수로, 이미 센 연습 문항은 다시 세지 않고, 두 번 가져오지 않는다', () => {
  const { s } = make();
  s.record({ t, kind: 'listen', where: '소리 구별', itemId: '공', answer: '공', picked: '콩', ok: false, options: ['공', '콩'] });
  s.record({ t, kind: 'listen', where: '소리 구별', itemId: '물', answer: '물', picked: '불', ok: false, options: ['물', '불'] });
  const hard = [
    { text: '바다 / 바지', kind: '듣기' }, { text: '바다 / 파도', kind: '듣기' }, { text: '공 / 콩', kind: '듣기' }, { text: '물 / 풀', kind: '듣기' },
    { text: '티끌 모아 태산', kind: '수수께끼·속담' }, { text: '오이 / 우유', kind: '독화' }, { text: '처방전은 어디서 받나요?', kind: '상황 대화' },
  ];
  assert.equal(s.importHard(hard), 4);
  assert.equal(s.get('listen:바다').wrong, 2);
  assert.deepEqual(s.get('listen:바다').options, ['바다', '바지', '파도']);
  assert.equal(s.get('listen:공').wrong, 1);
  assert.equal(s.get('listen:물').wrong, 2);
  assert.equal(s.get('play:티끌 모아 태산').where, '수수께끼·속담');
  assert.equal(s.get('lips:오이').type, 'lips');
  assert.equal(s.get('talk:처방전은 어디서 받나요?').where, '상황 대화');
  assert.equal(s.importHard(hard), 0);
  assert.equal(s.get('listen:바다').wrong, 2);
  assert.equal(s.list().filter((x) => x.item === '바다').length, 1);
  // 놀이에서 다시 담은 같은 말은 한 번 더 센다
  s.importHard([{ text: '바다', kind: '수수께끼·속담' }]);
  assert.equal(s.get('listen:바다').wrong, 3);
});

test('기록 지우기', () => {
  const { s } = make(); wrong(s); s.wipe();
  assert.equal(s.list().length, 0);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, '\n    ', e.message); }
}
if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log(`${tests.length}개 통과`);
