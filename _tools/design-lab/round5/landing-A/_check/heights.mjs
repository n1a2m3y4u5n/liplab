// 섹션 높이 빠른 확인 (1440x900, 390x844)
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
for (const [w, h] of [[1440, 900], [390, 844], [1024, 768]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/landing-A/index.html`);
  await page.evaluate(() => document.fonts.ready);
  await new Promise(r => setTimeout(r, 800));
  const r = await page.evaluate(() => [...document.querySelectorAll('main > section, footer')].map(s => {
    const kids = [...s.querySelectorAll(':scope > .wrap')];
    const content = kids.length ? Math.round(kids[0].scrollHeight) : 0;
    return `${s.id || s.tagName}:${Math.round(s.offsetHeight)}(${content})`;
  }).join('  '));
  console.log(w, r);
  await ctx.close();
}
await browser.close(); server.close();
