// 사용: node capture.mjs <w> <h> <q> <out.png> [cam=front] [base] [ua=ipad|desktop]
import { createRequire } from 'module'; const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { chromium } = require('playwright');
const [W, H, Q, OUT, CAM = 'front', BASE = 'http://127.0.0.1:5392', UA = 'ipad'] = process.argv.slice(2);
const br = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const ctx = await br.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 2, hasTouch: UA === 'ipad',
  ...(UA === 'ipad' ? { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15' } : {}) });
const page = await ctx.newPage(); const errs = [];
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 150))); page.on('pageerror', (e) => errs.push(String(e).slice(0, 150)));
await page.goto(`${BASE}/_perf/stage.html?mode=idle&cam=${CAM}${Q && Q !== 'auto' ? '&q=' + Q : ''}`);
await page.waitForFunction(() => window.__perf?.ready, null, { timeout: 60000 });
const want = process.env.WANT; // 기다릴 head 파일 이름 조각(예: hq)
if (want) await page.waitForFunction((w) => window.__ll3d?.head.includes(w), want, { timeout: 60000 });
await page.waitForTimeout(500);
await page.evaluate(() => { window.__ctl.seek(0); });
await page.waitForTimeout(300);
const info = await page.evaluate(() => window.__ll3d);
await page.locator('#box').screenshot({ path: OUT });
console.log(JSON.stringify({ q: Q, head: info.head, dpr: info.dpr, tier: info.tier, w: info.w, h: info.h }), 'errors', errs.length);
await br.close();
