// COACH: 코치에서 [적용]한 계획이 오늘 탭 '코치 추천'에 보이는지, 390·1440에서 문서 높이 = 화면 높이인지 본다.
// 사용: node web/_qa/coach-today.mjs [--base http://127.0.0.1:5199] [--out 폴더]
import fs from 'node:fs';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5199');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/coach/today');
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--mute-audio'] });
const out = [];
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', hasTouch: w < 1024 });
  await ctx.addInitScript(() => {
    try {
      const d = new Date(); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem('liplab.coach.v1', JSON.stringify({ day, t: Date.now(), plan: { minutes: 10, items: [{ cellId: 's3.distinguish', count: 4, reason: '' }, { cellId: 's3.lips', count: 2, reason: '' }, { cellId: 's1.speak', count: 6, reason: '' }, { cellId: 's5.speak', count: 4, reason: '' }] } }));
      localStorage.setItem('liplab.today.rot', '{"day":"x","n":1}');
    } catch { /* 계속 */ }
  });
  await ctx.route('**/api/**', (route) => {
    const u = route.request().url(); const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
    return route.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?nol=1#/today`, { waitUntil: 'load' }).catch(() => {});
  await page.waitForSelector('.nt2-plan', { timeout: 15000 });
  await page.waitForTimeout(1200);
  const m = await page.evaluate(() => ({ docH: document.documentElement.scrollHeight, winH: innerHeight, talk: document.querySelector('.nt2-plan .nt2-top a')?.textContent, swap: !!document.querySelector('[data-swap]'), tile: !!document.querySelector('.nt2-tiles'), why: document.querySelector('.nt2-why')?.textContent, rows: [...document.querySelectorAll('.nt2-row')].map((r) => r.textContent.trim()), rot: localStorage.getItem('liplab.today.rot') }));
  await page.screenshot({ path: `${OUT}/today-coach-${w}.png` });
  await page.click('.nt2-plan .nt2-top a'); await page.waitForTimeout(600);
  m.after = await page.evaluate(() => location.hash);
  out.push({ w, ...m });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${OUT}/coach-today.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
