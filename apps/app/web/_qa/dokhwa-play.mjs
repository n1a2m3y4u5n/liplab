// QA(작업 DOKHWA): 놀이 문제 사이 전환 화면 순간 사진 + 404 말고 다른 콘솔 오류 수. 사용: node web/_qa/dokhwa-play.mjs --out 폴더
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:4173'); const OUT = arg('out', 'dokhwa-play'); fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
for (const [w, h, tag] of [[390, 844, 'phone'], [1440, 900, 'pc']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1 });
  await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(`[${tag}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror ${String(e).slice(0, 200)}`));
  for (const [route, start, opts, name] of [['/play/quiz', '#gq-start', '#npl-opts .n-answer', 'quiz'], ['/play/riddle', null, '#np2-opts .n-answer', 'riddle'], ['/play/route', null, '#np2-map .np2-bldg', 'route']]) {
    await page.goto(`${BASE}/?nol=1&clean=1#${route}`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
    if (start) await page.locator(start).click({ timeout: 4000 }).catch(() => {});
    else await page.locator('.n-btn.is-main, button.is-main').first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const n0 = await page.locator(`${opts}:not(:disabled)`).count();
    await page.locator(`${opts}:not(:disabled)`).first().click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(250);
    if (await page.locator('.n-next').count()) await page.locator('.n-next').first().click(); else await page.waitForTimeout(1400);
    await page.waitForTimeout(300);
    const on = await page.locator('.nd-step').count();
    await page.screenshot({ path: path.join(OUT, `${tag}-${name}-step.png`) });
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT, `${tag}-${name}-after.png`) });
    console.log(tag, name, '보기', n0, '전환 보임', on, '걷힘', await page.locator('.nd-step').count() === 0);
  }
  await ctx.close();
}
await browser.close();
console.log('콘솔 오류(404 빼고)', errors.length); errors.slice(0, 15).forEach((e) => console.log(' ', e));
