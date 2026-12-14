// 모든 화면을 한 번씩 열어 페이지 오류(스크립트 예외)와 빈 화면을 찾는다. 사용: node smoke-all.mjs [width=390]
import { chromium } from 'playwright';
import { devLogin, HIDE_HOWTO } from './lib.mjs';
import { readFileSync } from 'node:fs';
const width = Number(process.argv[2] || 390);
const BASE = 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const src = readFileSync('../routes.js', 'utf8');
const paths = [...src.matchAll(/path: '([^']+)'/g)].map((m) => m[1]).map((p) => p.replace(':id', 'LP-20261210-AAAAAA'));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width, height: 844 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(`PAGEERROR ${page.url().split('#')[1]} ${e.message.slice(0, 160)}`));
await page.addInitScript(HIDE_HOWTO);
await page.goto(`${BASE}?clean=1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
console.log('login', await devLogin(page, `wire-smoke-${Date.now().toString(36)}`));
for (const p of paths) {
  await page.evaluate((p) => { location.hash = `#${p}`; }, p);
  await page.waitForTimeout(1300);
  const len = await page.locator('#view').innerText().then((t) => t.trim().length).catch(() => -1);
  if (len < 20) errs.push(`EMPTY ${p} (${len})`);
}
console.log(`${paths.length} routes visited; problems: ${errs.length}`);
errs.forEach((e) => console.log(e));
await browser.close();
