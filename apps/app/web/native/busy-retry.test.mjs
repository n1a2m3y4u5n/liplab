// 서버 바쁨(503 + Retry-After) 다시 시도 시험. 실행: node web/native/busy-retry.test.mjs
import { api, configure } from './api-client.js';
let fail = 0;
const t = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m || ''} ${a} != ${b}`); };
const res = (status, body, h = {}) => ({ ok: status < 400, status, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/json' : h[k.toLowerCase()] ?? null) }, json: async () => body });
const run = (seq) => { let n = 0; globalThis.fetch = async () => seq[Math.min(n++, seq.length - 1)]; configure({ native: false, origin: '', getCsrf: async () => ({}) }); return () => n; };
const busy = () => res(503, { code: 'SERVER_BUSY' }, { 'retry-after': '0.05' });

await t('503 한 번 뒤 성공하면 성공으로 돌려준다', async () => { const n = run([busy(), res(200, { a: 1 })]); const r = await api('/x'); eq(r.ok, true); eq(n(), 2); });
await t('503 두 번 뒤 성공(최대 2번 다시)', async () => { const n = run([busy(), busy(), res(200, {})]); const r = await api('/x'); eq(r.ok, true); eq(n(), 3); });
await t('계속 503이면 3번만 부르고 기존 오류 모양', async () => { const n = run([busy()]); const r = await api('/x'); eq(r.ok, false); eq(r.status, 503); eq(r.code, 'SERVER_UNAVAILABLE'); eq(n(), 3); });
await t('SCORER_BUSY도 같다', async () => { const n = run([res(503, { code: 'SCORER_BUSY' }, { 'retry-after': '0.05' }), res(200, {})]); eq((await api('/x', { method: 'POST', body: {} })).ok, true); eq(n(), 2); });
await t('Retry-After 없는 503은 다시 하지 않는다', async () => { const n = run([res(503, { code: 'X' })]); const r = await api('/x'); eq(r.ok, false); eq(n(), 1); });
await t('일반 400은 다시 하지 않는다', async () => { const n = run([res(400, { code: 'BAD' })]); await api('/x'); eq(n(), 1); });
console.log(fail ? `${fail}건 실패` : '전부 통과'); process.exit(fail ? 1 : 0);
