// 앱 버전 확인 시험(가짜 서버·가짜 플러그인). 실행: node web/native/version-check.test.mjs
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/apps/web/package.json')('playwright');

let reply = { status: 200, body: {} };
const asked = [];
const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  if (/^\/[a-z-]+\.js$/.test(path)) { res.setHeader('content-type', 'text/javascript'); return res.end(readFileSync(join(here, path.slice(1)))); }
  if (path === '/') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><title>t</title>'); }
  if (path === '/api/v1/app/version') {
    asked.push(req.url);
    if (reply.hang) return; // 응답 없음
    res.statusCode = reply.status; res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(reply.body));
  }
  res.statusCode = 404; res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
let failed = 0;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c ? '' : '  ' + x}`); if (!c) failed++; };

async function run(replyNow, { version = '1.0.1', seen = null } = {}) {
  reply = replyNow; asked.length = 0;
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(({ version, seen }) => {
    window.__opened = [];
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { App: { getInfo: async () => ({ version }) }, Browser: { open: async ({ url }) => { window.__opened.push(url); } } } };
    if (seen) localStorage.setItem('liplab.update.seen', seen);
  }, { version, seen });
  await page.goto(origin + '/');
  const out = await page.evaluate(async (o) => {
    const V = await import('/version-check.js');
    const calls = [];
    const ui = { openAsk: (a) => { calls.push(a); return { close() {} }; } };
    const res = await V.runVersionCheck({ origin: o, ui, realFetch: window.fetch.bind(window) });
    // 필수 창: 닫히면 다시 뜨는지, 스토어 단추가 주소를 여는지
    let reopened = 0;
    if (res.state === 'required') { calls.at(-1).onClose(); await new Promise((r) => setTimeout(r, 120)); reopened = calls.length - 1; calls.at(-1).actions[0].onClick(); await new Promise((r) => setTimeout(r, 20)); }
    else if (res.state === 'available') calls.at(-1).actions[1].onClick();
    return { state: res.state, calls: calls.map((c) => ({ title: c.title, acts: c.actions.map((a) => a.label), keep: c.actions.some((a) => a.keepOpen) })), reopened, opened: window.__opened, seen: localStorage.getItem('liplab.update.seen') };
  }, origin);
  await page.close();
  return { ...out, errors, query: asked[0] || '' };
}

let r = await run({ status: 200, body: { minVersion: '1.0.5', latest: '1.1.0', updateRequired: true, updateAvailable: true, updateUrl: 'https://play.google.com/store/apps/details?id=kr.liplab.app&x=1' } });
check('필수: 막는 창 1개, 단추는 "스토어로 가기"(keepOpen)', r.state === 'required' && r.calls[0].title.includes('업데이트') && r.calls[0].acts.join() === '스토어로 가기' && r.calls[0].keep, JSON.stringify(r));
check('필수: 닫혀도 다시 뜸, 단추는 updateUrl 을 연다', r.reopened >= 1 && r.opened[0].includes('x=1'), JSON.stringify(r));
check('요청에 platform=android 와 앱 버전이 실림', r.query.includes('platform=android') && r.query.includes('version=1.0.1'), r.query);

r = await run({ status: 200, body: { minVersion: '1.0.0', latest: '1.1.0', updateRequired: false, updateAvailable: true, updateUrl: '' } });
check('선택: 알림 한 번("나중에"/"업데이트"), 업데이트 누르면 기본 스토어 주소', r.state === 'available' && r.calls.length === 1 && r.calls[0].acts.join() === '나중에,업데이트' && r.opened[0].includes('play.google.com') && r.seen === '1.1.0', JSON.stringify(r));

r = await run({ status: 200, body: { minVersion: '1.0.0', latest: '1.1.0', updateRequired: false, updateAvailable: true } }, { seen: '1.1.0' });
check('선택: 같은 최신 버전은 두 번째부터 알리지 않음', r.state === 'seen' && r.calls.length === 0, JSON.stringify(r));

r = await run({ status: 200, body: { minVersion: '1.0.0', latest: '1.0.1', updateRequired: false, updateAvailable: false } });
check('최신이면 아무것도 안 띄움', r.state === 'ok' && r.calls.length === 0);

r = await run({ status: 503, body: {} });
check('서버 오류(503)면 건너뜀, 창 없음', r.state === 'skipped' && r.calls.length === 0, JSON.stringify(r));

const t0 = Date.now();
{
  reply = { hang: true }; asked.length = 0;
  const page = await browser.newPage();
  await page.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { App: { getInfo: async () => ({ version: '1.0.1' }) } } }; });
  await page.goto(origin + '/');
  const out = await page.evaluate(async (o) => { const V = await import('/version-check.js'); return (await V.checkVersion({ origin: o, timeoutMs: 400 })).state; }, origin);
  check('응답이 없으면 시간 초과 후 건너뜀(연습 막지 않음)', out === 'skipped' && Date.now() - t0 < 4000, out);
  await page.close();
}
{
  reply = { status: 200, body: {} };
  const page = await browser.newPage();
  await page.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { App: { getInfo: async () => ({ version: '1.0.1' }) } } }; });
  await page.goto(origin + '/');
  const out = await page.evaluate(async () => { const V = await import('/version-check.js'); return (await V.checkVersion({ origin: 'http://127.0.0.1:1' })).state; });
  check('연결 안 됨(오프라인)이면 건너뜀', out === 'skipped', out);
  await page.close();
}

await browser.close(); server.close();
console.log(failed ? `\n${failed}건 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
