// 듣기 '① 소리만 → ② 입 모양 힌트 → ③ 소리만 다시' 기록(LISTENHINT).  node web/listen-hint.test.mjs
// - 첫 시도 기록에 firstTry·hintUsed·retest 가 남는다(retest 는 실제 true/false)
// - 재시험 이벤트는 retest:true·of(첫 시도 시각)로 남고, 통과 계산(curriculum.recordsOf)은 지금처럼 첫 시도만 센다
// - 서버로 올리는 연습 기록(practice-log)의 재시험 시도는 retest:true 로 간다
// - 예전 기록(이 필드가 없는 것)도 그대로 읽힌다
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.window = globalThis; globalThis.document = { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ dataset: {}, style: {}, getContext: () => null }), head: { appendChild() {} } };
globalThis.addEventListener = () => {}; globalThis.dispatchEvent = () => {};
const L = await import('./learn-store.js');
const C = await import('./curriculum.js');

let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };
const raw = () => JSON.parse(store.get('liplab.r5.learn.v1') || '{}');
const last = (xs, n = 1) => xs.slice(-n);

await check('첫 시도 맞음: firstTry true, hintUsed false, retest 없음', () => {
  L.beginSession('listen');
  const ref = L.logAttempt({ kind: 'listen', item: '나', chosen: '나', ok: true, options: ['나', '다'], extra: { pid: 'L3-1', n: 2, play: '나' }, trace: true });
  assert.ok(ref?.t && ref?.id);
  const [a] = last(raw().attempts);
  assert.equal(a.firstTry, true); assert.equal(a.hintUsed, false); assert.equal(a.retest, undefined);
});

await check('틀림 → 힌트 → ③ 맞음: hintUsed true, retest true, 재시험 이벤트(retest·of)', () => {
  const ref = L.logAttempt({ kind: 'listen', item: '나', chosen: '다', ok: false, options: ['나', '다'], extra: { pid: 'L3-1', n: 2, play: '나' }, trace: true });
  assert.equal(L.logHintUsed(ref, { face: true }), true);
  let [a] = last(raw().attempts);
  assert.equal(a.firstTry, false); assert.equal(a.hintUsed, true); assert.equal(a.hintFace, undefined);
  L.logRetest(ref, { kind: 'listen', item: '나', chosen: '나', ok: true, options: ['나', '다'], ms: 900, extra: { pid: 'L3-1', n: 2, play: '나' } });
  [a] = last(raw().attempts);
  assert.equal(a.retest, true); assert.equal(a.ok, false); // 문항 기록의 ok 는 첫 시도 그대로
  const [first, re] = last(raw().events, 2);
  assert.equal(first.ok, false); assert.equal(first.retest, undefined);
  assert.equal(re.retest, true); assert.equal(re.ok, true); assert.equal(re.of, ref.t); assert.equal(re.pid, 'L3-1');
  assert.equal(raw().attempts.length, 2); // 재시험은 문항 기록을 늘리지 않는다
});

await check('③에서 또 틀림: retest false(없음이 아니라 실제 false)', () => {
  const ref = L.logAttempt({ kind: 'listen', item: '나', chosen: '다', ok: false, options: ['나', '다'], extra: { pid: 'L3-1', n: 2, play: '나' }, trace: true });
  L.logHintUsed(ref, { face: false });
  L.logRetest(ref, { kind: 'listen', item: '나', chosen: '다', ok: false, options: ['나', '다'], extra: { pid: 'L3-1', n: 2, play: '나' } });
  const [a] = last(raw().attempts);
  assert.equal(a.retest, false); assert.equal(a.hintFace, false); assert.equal(a.retestPicked, '다');
  const [re] = last(raw().events);
  assert.deepEqual(re.pair?.length, 2); // 헷갈린 짝은 재시험에서도 남는다
});

await check('통과 계산은 첫 시도만: 재시험 맞음은 맞음으로 세지 않는다', () => {
  const by = C.recordsOf('listen', { events: raw().events, rounds: [] });
  const answers = Object.values(by).flatMap((x) => x.answers);
  assert.equal(answers.length, 3); // 첫 시도 3개(맞음 1, 틀림 2). 재시험 2개는 빠진다
  assert.equal(answers.filter((x) => x.ok).length, 1);
});

await check('회차 끝: 서버로 가는 시도에 retest:true 가 실린다(첫 시도는 false)', async () => {
  const sent = [];
  const cur = L.currentSession();
  const trials = cur.trials.map((t) => ({ retest: !!t.retest, correct: t.correct, hinted: !!t.hinted }));
  sent.push(...trials);
  assert.equal(sent.length, 5); // 첫 시도 3 + 재시험 2
  assert.deepEqual(sent.filter((t) => t.retest).map((t) => t.correct), [true, false]);
  assert.ok(sent.filter((t) => t.retest).every((t) => t.hinted));
  assert.ok(sent.filter((t) => !t.retest).every((t) => !t.hinted));
  const summary = L.finishSession('listen');
  assert.equal(summary.count, 3); // 결과 화면의 문제 수는 첫 시도만
});

await check('예전 기록(필드 없음)도 그대로 센다', () => {
  const old = [{ t: 1, kind: 'listen', pid: 'L3-1', ok: true, n: 2 }, { t: 2, kind: 'listen', pid: 'L3-1', ok: false, n: 2 }];
  const answers = Object.values(C.recordsOf('listen', { events: old, rounds: [] })).flatMap((x) => x.answers);
  assert.equal(answers.length, 2); assert.equal(answers.filter((x) => x.ok).length, 1);
});

await check('ref 없이 불러도 깨지지 않는다(첫 시도를 못 남긴 경우)', () => {
  assert.equal(L.logHintUsed(null), false);
  const ev = L.logRetest(null, { kind: 'listen', item: '나', chosen: '나', ok: true, options: ['나', '다'] });
  assert.equal(ev.of, 0); assert.equal(ev.retest, true);
});

console.log(failed ? `실패 ${failed}개` : '모두 통과');
if (failed) process.exitCode = 1;
