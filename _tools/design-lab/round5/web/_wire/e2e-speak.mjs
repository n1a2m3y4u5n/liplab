// 말하기 실제 녹음 흐름 시험: 가짜 마이크(WAV) → 녹음 → 서버 참고 결과
// 사용: node e2e-speak.mjs <wav> <outPrefix> [width=1440] [--noauth]
import { chromium } from 'playwright';
const [, , wav, outPrefix, widthArg = '1440', ...flags] = process.argv;
const width = Number(widthArg);
const BASE = process.env.WIRE_BASE || 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, permissions: ['microphone'] });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text().slice(0, 200)}`); });
page.on('response', (r) => { if (r.url().includes('/speaking/check')) logs.push(`check -> ${r.status()}`); });
await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#howto-root,.howto-scrim,.hwc-root{display:none !important}'; document.head.appendChild(st); }); });
await page.goto(`${BASE}?clean=1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
if (!flags.includes('--noauth')) {
  const email = `wire-${Date.now().toString(36)}@example.com`;
  const r = await page.evaluate(async (email) => {
    try { const d = await window.liplabAuth.signup({ email, password: 'Wire-test-pass-77!x', displayName: '와이어' }); return { ok: true }; } catch (e) { return { ok: false, code: e.code, detail: e.detail }; }
  }, email);
  logs.push(`signup ${JSON.stringify(r)}`);
}
await page.evaluate(() => { location.hash = '#/practice/speak'; });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${outPrefix}-1-ready.png` });
const mic = page.locator(width >= 1024 ? '#btn-speak-mic-pc' : '#btn-speak-mic-m');
await mic.click();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${outPrefix}-2-recording.png` });
await page.waitForTimeout(2200);
await mic.click(); // 멈추기
await page.waitForTimeout(600);
await page.screenshot({ path: `${outPrefix}-3-checking.png` });
const t0 = Date.now();
await page.waitForSelector('#speak-result .wire-result:not(:has(.wire-spin))', { timeout: 90000 }).catch(() => logs.push('result wait timeout'));
logs.push(`result after ${Date.now() - t0}ms`);
await page.waitForTimeout(800);
const txt = await page.locator('#speak-result').innerText().catch(() => '');
logs.push(`RESULT: ${txt.replace(/\s+/g, ' ')}`);
await page.screenshot({ path: `${outPrefix}-4-result.png`, fullPage: true });
const hasPlay = await page.locator('[id^="btn-speak-mine-"]').count();
logs.push(`내 녹음 듣기 단추 ${hasPlay}개`);
console.log(logs.join('\n'));
await browser.close();
