// 긴 작업이 어디서 나는지: 스크롤 위치와 함께 기록
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('D:/work/liplab-next/node_modules/playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const serveRoot = path.resolve(here, '..', '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => { const f = path.join(serveRoot, decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
const runs = [];
for (let k = 0; k < 3; k++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/landing-A/index.html`);
  await page.evaluate(() => document.fonts.ready);
  await new Promise(r => setTimeout(r, 2600));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push([Math.round(e.duration), Math.round(scrollY), Math.round(e.startTime)]))).observe({ type: 'longtask' }); });
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let y = 0; y < max; y += 120) { await page.evaluate(y => window.scrollTo(0, y), y); await new Promise(r => setTimeout(r, 32)); }
  await new Promise(r => setTimeout(r, 300));
  runs.push(await page.evaluate(() => ({ lt: window.__lt, secs: [...document.querySelectorAll('main > section')].map(s => s.id + ':' + Math.round(s.offsetTop)) })));
  await ctx.close();
}
await browser.close(); server.close();
console.log(JSON.stringify(runs, null, 1));
