// QA(작업 FIXB 12-17): 듣기 ② 입 모양 힌트에 들어갈 때 덮개가 걷히기까지 걸린 시간(1번째·2번째 문제)과, 덮개 동안 뒤 화면이 inert 인지 잰다.
// 사용: node web/_qa/fixb-face.mjs --base http://127.0.0.1:5421 [--w 390] [--cpu 4]
// 헤드리스 소프트웨어 렌더러(swiftshader)라 절대 시간은 실제 기기보다 길다. 고치기 전·후를 같은 조건으로 견주는 용도.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5421');
const W = Number(arg('w', '390')); const CPU = Number(arg('cpu', '1'));
const GLB = 'D:/work/liplab-dev-assets/mh-glb';
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const STAGES = JSON.parse(fs.readFileSync(new URL('../data/listen-stages.json', import.meta.url), 'utf8'));
const PAIR = STAGES.pairs.find((p) => p.id === 'L3-1');

const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: W, height: W < 600 ? 844 : 900 }, locale: 'ko-KR', deviceScaleFactor: 1 });
await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
await ctx.route('**/dev-model/**', (r) => { const f = path.join(GLB, path.basename(new URL(r.request().url()).pathname)); return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'model/gltf-binary', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
const page = await ctx.newPage();
if (CPU > 1) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }); }
await page.goto(`${BASE}/?nol=1&clean=1#/practice/listen?pair=L3-1`, { waitUntil: 'load' });
await page.waitForTimeout(2500);
const ansOf = async () => { const k = Number(await page.evaluate(() => document.querySelector('#lq-progress')?.getAttribute('aria-valuenow'))) || 1; return PAIR.items[(k - 1) % PAIR.items.length].answer; };
const tile = (val, not) => page.locator(`#lq-answers .n-answer${not ? `:not([data-answer="${val}"])` : `[data-answer="${val}"]`}`).first();
const out = [];
for (let q = 1; q <= 2; q += 1) {
  const ans = await ansOf();
  await tile(ans, true).click(); await page.waitForTimeout(300);
  const t0 = Date.now();
  await page.locator('[data-lq-hint]').click();
  await page.waitForTimeout(150);
  const during = await page.evaluate(() => ({ gate: !!document.querySelector('.loading-overlay--gate'), inert: !!document.getElementById('app')?.inert }));
  let tab = null;
  if (during.gate) { await page.keyboard.press('Tab'); tab = await page.evaluate(() => (document.getElementById('app')?.contains(document.activeElement) ? '뒤 화면' : document.activeElement?.closest('.loading-overlay') ? '덮개' : document.activeElement?.tagName)); }
  await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 90000 }).catch(() => {});
  const ms = Date.now() - t0;
  await page.waitForTimeout(400);
  const focus = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
  out.push({ q, ms, ...during, tab, focus, ready: await page.evaluate(() => !!document.querySelector('#lq-face .n-facebox.is-ready')) });
  await tile(ans).click(); await page.waitForTimeout(300);
  await page.locator('[data-lq-retest]').click(); await page.waitForTimeout(500);
  await tile(ans).click(); await page.waitForTimeout(300);
  await page.locator('.lq-go:visible').click(); await page.waitForTimeout(2200);
}
console.log(JSON.stringify({ base: BASE, w: W, cpu: CPU, out }));
await browser.close();
