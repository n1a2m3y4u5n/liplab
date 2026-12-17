// QA(작업 FEEDAUD, 독화 피드백): 독화 문제·문장 읽기·퀴즈에서 일부러 틀려 문항 직후 화면과 끝 결과 화면을 찍는다.
// 사용: node web/_qa/feedaud-lips-shots.mjs [--base http://127.0.0.1:5295] [--out 폴더] [--pre after]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5295'); const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/feedaud/lips'); const PRE = arg('pre', 'after');
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = []; const overflow = [];
async function open(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1 });
  await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${w}] pageerror ${String(e).slice(0, 200)}`));
  return { ctx, page };
}
const go = async (page, route) => { await page.goto(`${BASE}/?nol=1&clean=1&qa=1#${route}`, { waitUntil: 'load' }); await page.waitForTimeout(1800); await page.waitForSelector(".loading-overlay--gate", { state: "detached", timeout: 90000 }).catch(() => {}); };
const shot = (page, name, w) => page.screenshot({ path: path.join(OUT, `${PRE}-${name}-${w}.png`) });
const dismiss = async (page) => { const b = page.getByRole('button', { name: '보내지 않기' }); if (await b.count()) { await b.first().click(); await page.waitForTimeout(500); } };
const over = async (page, tag) => { const o = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); if (o) overflow.push(tag); };

for (const w of [1440, 390]) {
  const h = w === 1440 ? 900 : 844;
  const { ctx, page } = await open(w, h);
  // 1) 낱말 독화: 매번 틀린 보기만 누른다
  await go(page, '/practice/lipread');
  const answers = await page.evaluate(async () => (await import('/screens/practice-extra.js')).LIP_QUESTIONS.map((q) => q.answer));
  for (let i = 0; i < 8; i++) {
    const ans = answers[i % answers.length];
    const wrong = page.locator('#np-answers .n-answer:not(:disabled)', { hasNotText: ans }).first();
    await wrong.click({ timeout: 5000 }); await page.waitForTimeout(500);
    if (i === 0) { await shot(page, 'lipread-wrong', w); await over(page, `lipread-wrong-${w}`); }
    await page.locator('.n-next').first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(1500); await dismiss(page); await shot(page, 'lipread-result', w); await over(page, `lipread-result-${w}`);
  // 2) 문장 읽기
  await go(page, '/practice/lipread/sentence');
  const total = Number(await page.evaluate(() => document.querySelector('#nps-progress')?.getAttribute('aria-valuemax'))) || 0;
  for (let i = 0; i < total; i++) {
    await page.waitForTimeout(1300);
    const word = await page.evaluate(() => document.querySelector('.nps')?.dataset.qaWord);
    await page.locator('#nps-answers .n-answer:not(:disabled)').filter({ hasNotText: word }).first().click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(500);
    if (i === 0) { await shot(page, 'sentence-wrong', w); await over(page, `sentence-wrong-${w}`); }
    await page.locator('.n-next').first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(2500); await dismiss(page); await shot(page, 'sentence-result', w); await over(page, `sentence-result-${w}`);
  // 3) 독화 퀴즈
  await go(page, '/play/quiz?sec=8');
  await page.locator('#gq-start').click();
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(1300);
    if (await page.locator('.npl-done').count()) break;
    const word = await page.evaluate(() => document.querySelector('.npl-play')?.dataset.qaWord);
    await page.locator('#npl-opts .n-answer:not(:disabled)').filter({ hasNotText: word || '@@' }).first().click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(500);
    if (i === 0) { await shot(page, 'quiz-wrong', w); await over(page, `quiz-wrong-${w}`); }
    await page.locator('.n-next').first().click({ timeout: 3000 }).catch(() => {});
  }
  await page.waitForSelector('.npl-done', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800); await dismiss(page); await shot(page, 'quiz-result', w); await over(page, `quiz-result-${w}`);
  await ctx.close();
}
await browser.close();
console.log('pageerror', errors.length, errors.slice(0, 5));
console.log('overflow', overflow.length, overflow);
