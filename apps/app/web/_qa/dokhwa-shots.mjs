// QA(작업 DOKHWA, 12-15): '독화' 이름이 바뀐 화면과 문제 사이 전환 화면 순간을 폰 390·PC 1440 으로 찍고 콘솔 오류를 센다.
// 사용: node web/_qa/dokhwa-shots.mjs [--base http://127.0.0.1:4173] [--out 폴더]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:4173'); const OUT = arg('out', 'dokhwa-shots');
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
async function open(w, h, { reduce = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: w < 600 ? 2 : 1 });
  await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${w}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => errors.push(`[${w}] pageerror ${String(e).slice(0, 200)}`));
  return { ctx, page };
}
const go = async (page, route) => { await page.goto(`${BASE}/?nol=1&clean=1#${route}`, { waitUntil: 'load' }); await page.waitForTimeout(1600); };
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

for (const [w, h, tag] of [[390, 844, 'phone'], [1440, 900, 'pc']]) {
  const { ctx, page } = await open(w, h);
  // 이름이 바뀐 화면
  for (const [route, name] of [['/practice', 'practice'], ['/play', 'play'], ['/play/quiz', 'quiz-start'], ['/practice?t=lips', 'practice-lips-sheet'], ['/records', 'records'], ['/records/sound-map', 'soundmap']]) {
    await go(page, route); await shot(page, `${tag}-${name}`);
  }
  const title = await page.title();
  // 독화 낱말 문제: 정답 → 1.6초 뒤 전환(덮는 중·머묾·걷힘)
  await go(page, '/practice/lipread');
  await shot(page, `${tag}-lipread-q1`);
  const ans = await page.evaluate(() => [...document.querySelectorAll('#np-answers .n-answer')].map((x) => x.dataset.answer));
  // 정답이 무엇인지 화면에서 모르니 첫 칸을 누르고, 틀리면 '다음 문제'를 누른다
  await page.locator('#np-answers .n-answer').first().click();
  await page.waitForTimeout(300); await shot(page, `${tag}-lipread-judged`);
  const wrong = await page.locator('.n-next').count();
  if (wrong) await page.locator('.n-next').first().click(); else await page.waitForTimeout(1300);
  const t0 = Date.now();
  for (const [ms, n] of [[100, 'a'], [300, 'b'], [450, 'c'], [620, 'd'], [900, 'e']]) {
    const wait = ms - (Date.now() - t0); if (wait > 0) await page.waitForTimeout(wait);
    await shot(page, `${tag}-step-${n}-${ms}ms`);
  }
  // 전환 중 두 번 눌림: 덮는 동안 답을 눌러도 아무 일 없어야 한다
  // 듣기 문제 전환
  await go(page, '/practice/listen');
  await page.locator('#lq-answers .n-answer').first().click();
  await page.waitForTimeout(200);
  // 틀리면 새 흐름(LISTENHINT): ② 입 모양 힌트에서 흐리지 않은 보기(정답) → ③ 소리만 다시에서 같은 보기 → '다음 문제'를 눌러야 전환
  if (await page.locator('[data-lq-hint]').count()) {
    await page.locator('[data-lq-hint]').click(); await page.waitForTimeout(600);
    const right = await page.locator('#lq-answers .n-answer:not(.is-dim)').first().getAttribute('data-answer');
    await page.locator(`#lq-answers .n-answer[data-answer="${right}"]`).click(); await page.waitForTimeout(300);
    await page.locator('[data-lq-retest]').click(); await page.waitForTimeout(400);
    await page.locator(`#lq-answers .n-answer[data-answer="${right}"]`).click(); await page.waitForTimeout(300);
    await page.locator('.lq-go').click();
  } else if (await page.locator('.n-next').count()) await page.locator('.n-next').first().click(); else await page.waitForTimeout(1450);
  await page.waitForTimeout(330); await shot(page, `${tag}-listen-step`);
  const busyClick = await page.evaluate(() => { const s = document.querySelector('.nd-step'); if (!s) return 'no-step'; s.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 'ok'; });
  await page.waitForTimeout(800);
  const listenN = await page.evaluate(() => document.querySelector('#lq-progress')?.getAttribute('aria-valuenow'));
  // 마지막 '결과' 전환: 독화 문장 읽기를 끝까지 빨리 풀기
  await go(page, '/practice/lipread/sentence');
  const total = Number(await page.evaluate(() => document.querySelector('#nps-progress')?.getAttribute('aria-valuemax'))) || 0;
  for (let i = 0; i < total; i++) {
    await page.locator('#nps-answers .n-answer:not(:disabled)').first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(150);
    if (i === total - 1) { await page.keyboard.press('Enter'); await page.waitForTimeout(330); await shot(page, `${tag}-result-step`); await page.waitForTimeout(900); await shot(page, `${tag}-result-after`); break; }
    await page.keyboard.press('Enter'); await page.waitForTimeout(950);
  }
  console.log(tag, 'title:', title, '| answers:', ans.join(','), '| wrong-first:', !!wrong, '| listen after one step:', listenN, busyClick, '| sentence total:', total);
  await ctx.close();
}
// 움직임 줄이기
{
  const { ctx, page } = await open(390, 844, { reduce: true });
  await go(page, '/practice/listen');
  await page.locator('#lq-answers .n-answer').first().click(); await page.waitForTimeout(200);
  if (await page.locator('.n-next').count()) await page.locator('.n-next').first().click(); else await page.waitForTimeout(1450);
  await page.waitForTimeout(100); await shot(page, 'phone-reduce-step');
  await page.waitForTimeout(500); await shot(page, 'phone-reduce-after');
  await ctx.close();
}
await browser.close();
console.log('콘솔 오류', errors.length); errors.slice(0, 20).forEach((e) => console.log(' ', e));
