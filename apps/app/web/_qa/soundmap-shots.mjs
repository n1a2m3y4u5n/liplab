// QA(작업 SOUNDMAP 12-18): 기록 탭 '소리 지도'를 예전 LipLab-New 그림과 나란히 볼 사진.
// 사용: node web/_qa/soundmap-shots.mjs [--base http://127.0.0.1:5531] [--out 폴더] [--pre after] [--w 390,834,1440]
// - 연습 기록을 QA 용으로 심는다(듣기·독화·말하기). 심은 값이라 사진 이름에 'seeded' 를 붙이지 않고 이 주석에 적는다.
// - 찍는 것: 듣기·입 모양·말하기 지도, 기록 없음, 폰에서 ㅅ 누름, 기록 첫 화면 타일, 글자 200%.
// - 재는 것: 가로 넘침, 소리 지도 안에서 잘린 글자(칸보다 큰 내용), 페이지 오류.
// 로그인·API 는 가짜(세션만), 비밀값 없음.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5531');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/SOUNDMAP');
const PRE = arg('pre', 'after');
const WS = arg('w', '390,834,1440').split(',').map(Number);
fs.mkdirSync(OUT, { recursive: true });

const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };

/** 심는 기록: 그림(pc-listen)과 비슷한 상태가 나오게. 듣기 익숙 7·연습 4, 독화·말하기 일부 */
const SEED = () => {
  const now = Date.now(); const raw = { v: 1, events: [], sessions: [], efforts: [], attempts: [] };
  let t = now - 3 * 86400000;
  const put = (kind, j, n, ok, pair = null, extra = () => ({})) => {
    for (let i = 0; i < n; i += 1) {
      t += 30000; const good = i < ok;
      raw.events.push({ t, kind, item: `${j}${i}`, ok: kind === 'speak' ? true : good, jamo: [j], ...(good || !pair ? {} : { pair: [j, pair], chosen: 'x' }), ...extra(i) });
    }
  };
  for (const j of ['ㅜ', 'ㅁ', 'ㄴ', 'ㅇ', 'ㅏ', 'ㄹ', 'ㅣ']) put('listen', j, 10, 9);
  put('listen', 'ㅅ', 10, 6, 'ㅈ'); put('listen', 'ㅈ', 8, 4, 'ㅅ'); put('listen', 'ㅊ', 6, 3, 'ㅈ'); put('listen', 'ㅍ', 5, 2, 'ㅂ');
  for (const j of ['ㅁ', 'ㅂ', 'ㅍ', 'ㅗ', 'ㅜ', 'ㅏ']) put('lips', j, 5, 5);
  put('lips', 'ㅅ', 10, 7, 'ㅈ'); put('lips', 'ㅈ', 5, 3, 'ㅅ'); put('lips', 'ㅊ', 4, 2, 'ㅈ'); put('lips', 'ㅣ', 4, 2, 'ㅡ');
  for (const j of ['ㅜ', 'ㅁ', 'ㄴ', 'ㅇ', 'ㅗ', 'ㅏ', 'ㅣ', 'ㅈ']) put('speak', j, 3, 3, null, (i) => ({ score: 70 + i * 4 }));
  put('speak', 'ㅅ', 6, 6, null, (i) => ({ score: 76 + i, ...(i === 1 || i === 4 ? { tok: 'o:ㅅ' } : {}) }));
  raw.sessions.push({ t, kind: 'listen', count: 10, wrong: 1, minutes: 4, id: 'qa-s' });
  localStorage.setItem('liplab.r5.learn.v1', JSON.stringify(raw));
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = []; const overflow = []; const clipped = [];
async function open(w) {
  const h = w >= 1024 ? 900 : w >= 600 ? 1194 : 844;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; });
  await ctx.route('**/api/**', (r) => {
    const u = r.request().url();
    if (/\/auth\/(session|demo)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) });
    if (/\/learners(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'L1', kind: 'self', displayName: '나' }]) });
    return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${w}] ${String(e).slice(0, 200)}`));
  return { ctx, page };
}
const go = async (page, route) => {
  await page.goto(`${BASE}/?nol=1&qa=1#${route}`, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' }); // 해시만 바뀌면 새로 읽히지 않아 심은 기록이 앱 기억(learn-store)에 안 들어간다
  await page.waitForTimeout(1400);
  await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(300);
};
const check = async (page, name) => {
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) overflow.push(name);
  const c = await page.evaluate(() => [...document.querySelectorAll('.sm-cell, .sm-key > span, .sm-detail *, .sm-modes button, .n-win *')]
    .filter((e) => e.clientWidth && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && getComputedStyle(e).overflow !== 'visible')
    .map((e) => e.className || e.tagName).slice(0, 5));
  if (c.length) clipped.push(`${name}: ${c.join(', ')}`);
};
const shot = async (page, name, w, full = false) => {
  await page.screenshot({ path: path.join(OUT, `${PRE}-${name}-${w}.png`), fullPage: full });
  await check(page, `${name}-${w}`);
};

for (const w of WS) {
  const { ctx, page } = await open(w);
  await go(page, '/today');
  await page.evaluate(SEED);
  for (const type of ['listen', 'lips', 'speak']) {
    await go(page, `/records/sound-map?type=${type}`);
    await shot(page, type, w, w < 600);
  }
  if (w < 600) {
    await go(page, '/records/sound-map?type=listen');
    const cell = page.locator('[data-j="ㅅ"]').first();
    if (await cell.count()) { await cell.click(); await page.waitForTimeout(500); await shot(page, 'listen-selected-s', w); }
  }
  await go(page, '/records');
  await shot(page, 'records', w, w < 600);
  // 글자 200%
  await go(page, '/records/sound-map?type=listen');
  await page.evaluate(() => { document.documentElement.dataset.textScale = '200'; });
  await page.waitForTimeout(300);
  await shot(page, 'listen-text200', w, true);
  await ctx.close();
  // 기록 없음
  const e = await open(w);
  await go(e.page, '/records/sound-map?state=empty');
  await shot(e.page, 'empty', w, w < 600);
  await e.ctx.close();
}
await browser.close();
console.log('오류', errors.length ? errors : 0);
console.log('가로 넘침', overflow.length ? overflow : 0);
console.log('잘림', clipped.length ? clipped : 0);
