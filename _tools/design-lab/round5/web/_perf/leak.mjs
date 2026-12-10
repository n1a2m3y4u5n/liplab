// 사용: node leak.mjs <base> <out.json> [query] [n=20]
import { createRequire } from 'module'; const require = createRequire('D:/work/liplab-next/apps/web/package.json');
import fs from 'fs'; const { chromium } = require('playwright');
const [BASE, OUT, Q = '', N = '20'] = process.argv.slice(2);
const br = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--js-flags=--expose-gc'] });
const ctx = await br.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15' });
await ctx.addInitScript("Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>6})");
const page = await ctx.newPage(); const errs = [];
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 150))); page.on('pageerror', (e) => errs.push(String(e).slice(0, 150)));
await page.goto(`${BASE}/_perf/leak.html?n=${N}&${Q}`);
await page.waitForFunction(() => window.__leak, null, { timeout: 300000, polling: 500 });
const rows = await page.evaluate(() => window.__leak);
fs.writeFileSync(OUT, JSON.stringify({ rows, errs }, null, 1));
console.log(rows.map((r) => `${r.i}:${r.ready}ms/${r.heap}MB`).join(' '), '\nerrors', errs.length, errs.slice(0, 2));
await br.close();
