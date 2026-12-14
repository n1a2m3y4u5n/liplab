import { chromium } from 'playwright';
import { HIDE_HOWTO } from '../_wire/lib.mjs';
const BASE = 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1512, height: 900 } })).newPage();
const w = []; page.on('request', (r) => { if (/\/api\/v1\/(consents|learners\/[^/]+\/(hearing|sound))/.test(r.url())) w.push(r.method() + ' ' + r.url().split('/api/v1')[1]); });
await page.addInitScript(HIDE_HOWTO);
await page.goto(`${BASE}?clean=1&exhibit=1`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(3500);
await page.evaluate(() => { location.hash = '#/settings/account'; }); await page.waitForTimeout(2500);
console.log('hash', await page.evaluate(() => location.hash));
console.log('label', await page.locator('input[name="hc"]').count());
await page.locator('label:has(input[name="hc"])').click(); await page.waitForTimeout(800);

await page.waitForTimeout(2000);
await page.screenshot({ path: '_hear/e1-1512-exhibit.png' });
console.log('서버삭제버튼', await page.locator('#s6-hear-del').count(), 'hc', await page.locator('input[name="hc"]').isChecked());
console.log('API 요청(전체)', JSON.stringify(w));
await b.close();
