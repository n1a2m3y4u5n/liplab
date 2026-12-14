// 운영(또는 BASE) 상황 대화에서 가짜 마이크(WAV 파일)로 한 번 말해 보고 '이렇게 들렸어요' 화면을 사진으로 남긴다.
//   node apps/app/web/_qa/prod-heard.mjs <wav> <outPrefix> [--base=https://liplab.app] [--state=<storageState.json>] [--turn=1]
//   계정이 없으면(state 파일 없음) 시험 계정(…@example.test)을 한 번 만들고 state 파일에 로그인 상태를 저장한다.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';

const require = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/apps/web/package.json');
const { chromium } = require('playwright');
const [wav, out] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const BASE = opt('base', 'https://liplab.app');
const STATE = opt('state', '');
const WAIT_MS = Number(opt('wait', '6800'));
const DELAY = Number(opt('delay', '0')); // 서버 답을 이만큼(ms) 늦춰 '듣고 있어요' 표시를 본다
if (!wav || !out) { console.error('사용: prod-heard.mjs <wav> <outPrefix>'); process.exit(2); }

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'], deviceScaleFactor: 2, ...(STATE && existsSync(STATE) ? { storageState: STATE } : {}) });
const page = await ctx.newPage();
const heardCalls = [];
page.on('response', async (r) => {
  if (!/\/speaking\/heard/.test(r.url())) return;
  let body = null; try { body = await r.json(); } catch { /* 본문 없음 */ }
  const rec = body?.recognition;
  heardCalls.push({ status: r.status(), ms: Math.round(r.request().timing().responseEnd), engine: rec?.engine, st: rec?.status, text: rec?.heard?.text, verdict: rec?.expected?.verdict, best: rec?.expected?.best, abstain: rec?.abstain, timing: rec?.timing });
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
const go = async (h, w = 1500) => { await page.goto(`${BASE}/#${h}`); await page.waitForTimeout(w); };

await go('/today');
if (/auth|welcome|start/.test(page.url()) || !(await page.locator('body').innerText()).trim()) {
  const email = `qa-heard-${Date.now()}@example.test`;
  await go('/auth/email?mode=signup');
  await page.fill('input[name=email]', email); await page.fill('input[name=displayName]', 'heard'); await page.fill('input[name=password]', 'Qa-pass-1234');
  await page.locator('#au-agree').check({ force: true }); await page.click('#au-submit'); await page.waitForTimeout(3500);
  console.log('시험 계정을 만들었어요:', email);
  await go('/today');
}
if (/auth/.test(page.url())) { console.error('로그인 실패', page.url()); await browser.close(); process.exit(2); }
if (STATE) await ctx.storageState({ path: STATE });

await go('/practice/situation?place=hospital&len=short&v=0', 1800);
await page.waitForSelector('#nk-next', { timeout: 8000 });
await page.click('#nk-next'); // 첫 차례는 상대 말
await page.waitForSelector('#nk-say', { timeout: 8000 });
const target = (await page.locator('#nk-line').innerText()).trim();
await page.screenshot({ path: `${out}-1-before.png` });
await page.click('#nk-say');
await page.waitForTimeout(WAIT_MS);
await page.screenshot({ path: `${out}-2-recording.png` });
if (DELAY) await page.route(/\/speaking\/heard/, async (route) => { await new Promise((r) => setTimeout(r, DELAY)); await route.continue(); });
const t0 = Date.now();
await page.click('#nk-say');
if (DELAY) { await page.waitForTimeout(Math.min(DELAY, 1400)); await page.screenshot({ path: `${out}-2b-waiting.png` }); }
await page.waitForSelector('[data-heardbox]', { timeout: 15000 });
const showMs = Date.now() - t0;
await page.waitForTimeout(700);
const box = (await page.locator('[data-heardbox]').innerText()).replace(/\n+/g, ' | ');
await page.screenshot({ path: `${out}-3-result.png` });
console.log(JSON.stringify({ target, stopToResultMs: showMs, panel: box, heardCalls, errors }, null, 1));
await browser.close();
