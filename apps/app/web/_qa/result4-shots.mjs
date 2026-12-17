// QA(작업 RESULT4 12-17): 분석이 없던 판들의 끝 화면을 실제로 끝까지 해서(아무 보기나 눌러) 찍는다.
// 사용: node web/_qa/result4-shots.mjs [--base http://127.0.0.1:5341] [--out 폴더] [--w 390,1440] [--only quiz,riddle] [--tag before]
// - 연습: 길이와 박자·모음 만들기는 ?show=done(기록 없이 보기용 판 끝), 상황 대화는 짧은 병원 대화를 끝까지(들을 차례 다시 듣기·글자, 말할 차례 글로 답하기)
// - 놀이: 독화 퀴즈·리그 한 판(8초), 소리 숨은그림, 수수께끼, 길 찾기, 스무고개, 손님 응대, 목소리 공(단추로, 안 눌러서 구름에 닿기)
// 로그인·API 는 가짜(세션만), 비밀값 없음. 사진은 저장소 밖(polish-shots/RESULT4)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5341');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/RESULT4');
const TAG = arg('tag', 'after');
const WS = arg('w', '390,1440').split(',').map(Number);
const ONLY = arg('only', '').split(',').filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };

/* 판마다: 주소, 시작 단추, 한 걸음(보기 하나 누르기 등) */
const nextBtn = 'button:has-text("다음 문제"), button:has-text("결과 보기")';
const GAMES = {
  rhythm: { url: '#/practice/speak/rhythm?show=done' },
  vowel: { url: '#/practice/speak/vowel?show=done' },
  // 들을 차례: 첫째 줄은 다시 듣기 두 번, 셋째 줄은 글자 보기. 말할 차례: 글로 답하기(첫 보기)
  talk: { url: '#/practice/situation?place=hospital&len=short', steps: ['#nk-ok', '[data-choice]', '#nk-write', '#nk-next'], max: 60, before: async (page, turn) => {
    if (!(await page.locator('#nk-next').count())) return;
    if (turn === 1) { await page.click('#nk-again').catch(() => {}); await page.waitForTimeout(300); await page.click('#nk-again').catch(() => {}); }
    if (turn === 3) { await page.click('#nk-text').catch(() => {}); await page.waitForTimeout(300); }
  } },
  quiz: { url: '#/play/quiz?sec=10&no3d=1', start: '#gq-start', steps: [nextBtn, '#npl-opts .n-answer:not([disabled])'], max: 80 },
  rank: { url: '#/rank/play?sec=10&no3d=1', steps: [nextBtn, '#npl-opts .n-answer:not([disabled])'], max: 80 },
  hidden: { url: '#/play/hidden', start: '#np2-start', steps: [nextBtn, '.np2-hit:not([disabled])'], max: 80, pick: 'any' },
  riddle: { url: '#/play/riddle', start: '#np2-start', steps: [nextBtn, '#np2-opts .n-answer:not([disabled])'], max: 60 },
  route: { url: '#/play/route', start: '#np2-start', steps: [nextBtn, '#np2-map .n-answer:not([disabled]), #np2-map .np2-bldg:not([disabled])'], max: 60 },
  twenty: { url: '#/play/twenty', start: '#np2-start', steps: ['[data-q]:not(.is-asked)', '[data-tab="guess"]', '#np2-ask .n-answer:not([disabled])'], max: 90 },
  order: { url: '#/play/situation', start: '#gs-start', steps: [nextBtn, '#gs-opts .n-answer:not([disabled])'], max: 60, pick: 'wrongish' },
  ball: { url: '#/play/ball?auto=play', steps: [], max: 40, wait: 1500 },
};

const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = []; const overflow = []; const notes = [];
async function open(w, { reduce = false } = {}) {
  const h = w >= 1024 ? 900 : 844;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${w}] pageerror ${String(e).slice(0, 200)}`));
  await page.goto(`${BASE}/?nol=1&clean=1&qa=1#/practice`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 90000 }).catch(() => {});
  return { ctx, page };
}
const visible = async (page, sel) => { const l = page.locator(sel); const n = await l.count(); const out = []; for (let i = 0; i < n; i += 1) if (await l.nth(i).isVisible().catch(() => false)) out.push(l.nth(i)); return out; };
async function playThrough(page, g, name) {
  await page.evaluate((u) => { location.hash = '#/practice'; setTimeout(() => { location.hash = u; }, 300); }, g.url);
  await page.waitForTimeout(g.wait || 2500);
  await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 90000 }).catch(() => {});
  if (g.start) { const s = await visible(page, g.start); if (s[0]) await s[0].click(); await page.waitForTimeout(1500); await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 90000 }).catch(() => {}); }
  let k = 0;
  for (let i = 0; i < (g.max || 0); i += 1) {
    if (await page.locator('.n-done').count()) break;
    let clicked = false;
    if (g.before) { const turn = await page.evaluate(() => Number(document.querySelector('#nk-progress')?.getAttribute('aria-valuenow') || 0)); if (turn !== g.seen) { g.seen = turn; await g.before(page, turn); } }
    for (const sel of g.steps) {
      const els = await visible(page, sel); if (!els.length) continue;
      // 보기: 번갈아 다른 것을 눌러 맞음·틀림이 섞이게
      const el = els.length > 1 ? els[(k += 1) % els.length] : els[0];
      await el.click({ timeout: 2000 }).catch(() => {}); clicked = true; break;
    }
    await page.waitForTimeout(clicked ? 1100 : 700);
    await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 60000 }).catch(() => {});
  }
  await page.waitForSelector('.n-done', { timeout: 30000 }).catch(() => notes.push(`${name}: 끝 화면이 안 나옴`));
  await page.waitForTimeout(1200);
  const b = page.getByRole('button', { name: '보내지 않기' }); if (await b.count()) { await b.first().click().catch(() => {}); await page.waitForTimeout(1500); } // 사용 기록 묻기 창
}
const shot = async (page, name, w) => {
  await page.screenshot({ path: path.join(OUT, `${TAG}-${name}-${w}.png`) });
  if (w < 600) await page.screenshot({ path: path.join(OUT, `${TAG}-${name}-${w}-full.png`), fullPage: true });
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) overflow.push(`${name}-${w}`);
};
const summary = (page) => page.evaluate(() => {
  const el = [...document.querySelectorAll('.nr-cls')].find((x) => x.offsetParent);
  const acts = [...document.querySelectorAll('.n-done__acts .n-btn')].map((b) => b.textContent.trim());
  return { title: document.querySelector('.n-done h1')?.textContent.trim(), big: document.querySelector('.n-done__big')?.textContent.trim(), rows: el ? [...el.querySelectorAll('.nr-cls__row')].map((r) => `${r.querySelector('.nr-cls__name')?.textContent.trim()} ${r.querySelector('.nr-cls__n')?.textContent.trim()}${r.classList.contains('is-weak') ? ' (약)' : ''}`) : null, tip: el?.querySelector('.nr-cls__tip')?.textContent, misses: el ? [...el.querySelectorAll('.rr-miss__t')].map((x) => x.textContent.trim()) : null, acts };
});

const list = Object.keys(GAMES).filter((k) => !ONLY.length || ONLY.includes(k));
for (const w of WS) {
  const { ctx, page } = await open(w);
  for (const name of list) {
    try {
      await playThrough(page, GAMES[name], name);
      await shot(page, name, w);
      notes.push(`[${w}] ${name}: ${JSON.stringify(await summary(page))}`);
    } catch (e) { notes.push(`[${w}] ${name}: 실패 ${String(e).slice(0, 160)}`); }
  }
  await ctx.close();
}
await browser.close();
const report = [`오류 ${errors.length}`, ...errors, `가로 넘침 ${overflow.length} ${overflow.join(' ')}`, ...notes].join('\n');
fs.writeFileSync(path.join(OUT, `${TAG}-notes.txt`), report);
console.log(report);
