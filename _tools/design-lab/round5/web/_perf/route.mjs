// 실제 앱 화면 점검: 독화(#/practice/lipread)·비교(#/practice/lipread/compare)를 오가며 오류·표시 시간·재진입 시간을 본다.
import { createRequire } from 'module'; const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { chromium } = require('playwright');
const [W, H, BASE, OUT, UAK = 'ipad', CPU = '1'] = process.argv.slice(2);
const UAS = { ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' };
const br = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const ctx = await br.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: UAK === 'phone' ? 3 : 2, hasTouch: UAK !== 'desktop', ...(UAS[UAK] ? { userAgent: UAS[UAK] } : {}) });
await ctx.addInitScript("Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>6})");
const page = await ctx.newPage(); const errs = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errs.push(`[${m.type()}] ` + m.text().slice(0, 160))); page.on('pageerror', (e) => errs.push('pageerror ' + String(e).slice(0, 200)));
if (+CPU > 1) { const c = await ctx.newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: +CPU }); }
const t = [];
const visit = async (hash, label) => {
  const t0 = Date.now();
  await page.evaluate((h) => { location.hash = h; }, hash);
  // 캔버스가 생기고 로더 덮개가 사라질 때까지
  await page.waitForFunction(() => { const c = document.querySelector('canvas'); return c && !document.querySelector('.liplab-3d-loader') && window.__ll3d && window.__ll3d.renders > 0; }, null, { timeout: 60000, polling: 50 }).catch(() => errs.push('timeout ' + label));
  t.push([label, Date.now() - t0]);
};
await page.goto(`${BASE}/index.html#/practice`, { waitUntil: 'load' });
await page.waitForTimeout(6000); // 탭 첫 화면에서 한가한 시간(미리 받기)
const pre = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /glb/.test(e.name)).map((e) => e.name.split('/').pop() + ':' + (e.transferSize / 1e6).toFixed(1)));
await visit('#/practice/lipread', 'lipread#1');
await page.screenshot({ path: OUT + '-lipread.png' });
const st1 = await page.evaluate(() => ({ ...window.__ll3d }));
for (let i = 0; i < 3; i++) { await page.evaluate(() => { location.hash = '#/practice'; }); await page.waitForTimeout(500); await visit('#/practice/lipread', 'lipread#' + (i + 2)); }
await visit('#/practice/lipread/compare', 'compare'); await page.waitForTimeout(1500);
await page.screenshot({ path: OUT + '-compare.png' });
console.log(JSON.stringify({ prefetchedBeforeEnter: pre, times: t, st1, errs: errs.slice(0, 6) }));
await br.close();
