// 문항 기록에 '푼 과정'(다시 듣기·느리게·힌트)이 남는지.  node web/attempt-work.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = globalThis; globalThis.document = { addEventListener() {}, querySelector: () => null, getElementById: () => null, createElement: () => ({ dataset: {} }), head: { appendChild() {} } };
globalThis.addEventListener = () => {};
const { logAttempt, attemptsOfDay } = await import('./learn-store.js');
const { usage } = await import('./usage-log.js');

const day = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); })();
usage.note('play'); usage.note('play'); usage.note('cam');
logAttempt({ kind: 'listen', item: '소', chosen: '조', ok: false, options: ['소', '조'], ms: 2300, extra: { speed: 0.75 } });
logAttempt({ kind: 'lips', item: '바', chosen: '바', ok: true, options: ['바', '파'], ms: 1500, extra: { speed: 1, hint: true } });
const [a, b] = attemptsOfDay(day);
assert.equal(a.plays, 2); assert.equal(a.cams, 1); assert.equal(a.slow, true); assert.equal(a.hinted, undefined);
assert.equal(b.plays, undefined); assert.equal(b.slow, undefined); assert.equal(b.hinted, true); // 힌트가 보이는 상태로 푼 것
assert.equal(a.v, 1); // 형식 버전은 그대로(선택 필드만 더함)
// 사용 기록을 고르지 않았어도(pending) 내 문항 기록의 이 숫자는 남는다
assert.equal(usage.level(), 'pending'); assert.equal(usage.pending(), 0);
console.log('모두 통과');
