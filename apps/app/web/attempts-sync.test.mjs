// 문항 기록 서버 동기화(learn-store.js syncAttempts) 확인.  node web/attempts-sync.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = globalThis; globalThis.document = { addEventListener() {}, querySelector: () => null, getElementById: () => null, createElement: () => ({ dataset: {} }), head: { appendChild() {} } };
globalThis.addEventListener = () => {};
const { logAttempt, syncAttempts, attemptsOfDay } = await import('./learn-store.js');

const t = Date.now();
logAttempt({ kind: 'listen', item: '소', chosen: '조', ok: false, options: ['소', '조'] });
logAttempt({ kind: 'listen', item: '소', chosen: '소', ok: true, options: ['소', '조'] });
const mine = attemptsOfDay(new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate()).getTime());
assert.equal(mine.length, 2);

const remote = { id: 'a-remote-1', v: 1, t: t - 60_000, kind: 'lips', where: '입 모양 보기', itemId: '바', shown: '바', answer: '바', picked: '파', ok: false };
let posted = []; let gets = 0;
const api = async (path, opts = {}) => {
  if (opts.method === 'POST') { posted.push(...opts.body.attempts); return { ok: true, data: { created: opts.body.attempts.length } }; }
  gets += 1;
  return { ok: true, data: { items: [remote], nextCursor: 'cur-1', hasMore: false } };
};
assert.equal(await syncAttempts({ api, ensureLearner: async () => ({ id: 'L1' }) }), 'ok');
assert.equal(posted.length, 2); // 이 기기의 기록 올림
assert.ok(posted.every((a) => a.v === 1 && a.id && a.itemId));
const day = new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate()).getTime();
assert.ok(attemptsOfDay(day).some((a) => a.id === 'a-remote-1')); // 다른 기기 기록 받아 합침
// 다시 하면 올릴 것이 없고, 받은 기록은 겹치지 않는다
posted = [];
assert.equal(await syncAttempts({ api, ensureLearner: async () => ({ id: 'L1' }) }), 'ok');
assert.equal(posted.length, 0); // 받아 온 기록(a-remote-1)도 다시 올리지 않는다
assert.equal(attemptsOfDay(day).filter((a) => a.id === 'a-remote-1').length, 1);
// 로그인 안 했거나 서버가 안 되면 기기 안에 그대로
assert.equal(await syncAttempts({ api, ensureLearner: async () => ({ reason: 'login' }) }), 'skip');
assert.equal(await syncAttempts({ api: async () => ({ ok: false, status: 0, down: true }), ensureLearner: async () => ({ id: 'L1' }) }), 'fail');
// 한 기록이 422 로 거절돼도 나머지는 올라가고, 오래 둔 문항의 ms 는 한 시간으로 줄여 보낸다
await new Promise((r) => setTimeout(r, 5)); // 앞 기록과 같은 시각이 되지 않게
logAttempt({ kind: 'listen', item: '가', chosen: '가', ok: true, ms: 9_000_000, options: ['가', '나'] });
logAttempt({ kind: 'listen', item: '다', chosen: '다', ok: true, options: ['다', '라'] });
const sent = []; let batchTried = 0;
const api2 = async (path, opts = {}) => {
  if (opts.method === 'POST') {
    const list = opts.body.attempts;
    if (list.length > 1) { batchTried += 1; return { ok: false, status: 422 }; }
    if (list[0].itemId === '다') return { ok: false, status: 422 }; // 하나만 거절
    sent.push(list[0]); return { ok: true, data: {} };
  }
  return { ok: true, data: { items: [], hasMore: false } };
};
assert.equal(await syncAttempts({ api: api2, ensureLearner: async () => ({ id: 'L1' }) }), 'ok');
assert.ok(batchTried >= 1 && sent.some((a) => a.itemId === '가' && a.ms === 3_600_000));
console.log('422 건너뛰기 통과');
console.log('모두 통과');
