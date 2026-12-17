// QA(작업 RESULT3 12-17): 판 끝 '어떤 소리가 어려웠나'(소리 계열별) 카드를 문항 기록을 직접 넣어 띄우고 찍는다.
// 사용: node web/_qa/result3-shots.mjs [--base http://127.0.0.1:5321] [--out 폴더] [--w 390,1440]
// - lips: 사장님 화면 재현(독화 낱말 4/8 — 우유→오이·우유→여우·바다→아기·사자→바다). 그 앞에 같은 판 3/8 한 판(지난번 3개, 지난 7일 둥근 입 모음)
// - listen-sj: ㅅ·ㅈ 짝(L3-4) 5/8, listen-bdg: ㅂ·ㄷ·ㄱ 짝(L3-3, 소리 내는 자리 축), listen-retest: ③ 다시(retest) 문항이 섞인 판
// - speak: 4문장, 채점기가 짚은 소리(ㅊ→ㅈ 두 번, 모음 ㅏ 한 번)
// - motion: 막대가 차오르는 중간(120ms) 한 장, 움직임 줄이기에서 막대 animation 이 none 인지
// 로그인·API 는 가짜(세션만), 비밀값 없음. 사진은 저장소 밖(polish-shots/RESULT3)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5321');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/RESULT3');
const WS = arg('w', '390,1440').split(',').map(Number);
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };

const T = (a, p, o, extra) => ({ a, p, o: o || [a, p], ...(extra || {}) });
const LIPS_PREV = [T('우유', '오이'), T('우유', '오이'), T('우유', '오이'), T('오이', '우유'), T('오이', '우유'), T('오이', '오이', ['오이', '우유']), T('우유', '우유', ['우유', '오이']), T('우유', '우유', ['우유', '여우'])];
const LIPS_NOW = [T('우유', '오이'), T('우유', '여우'), T('바다', '아기'), T('사자', '바다'), T('오이', '오이', ['오이', '우유']), T('아기', '아기', ['아기', '바다']), T('바다', '바다', ['바다', '사자']), T('사자', '사자', ['사자', '바다'])];
const SJ = ['사', '자'];
const LISTEN_SJ = [T('사', '자', SJ), T('사', '자', SJ), T('자', '자', SJ), T('사', '사', SJ), T('자', '자', SJ), T('자', '사', SJ), T('사', '사', SJ), T('자', '자', SJ)].map((t) => ({ ...t, pid: 'L3-4' }));
const BDG = ['바', '다', '가'];
const LISTEN_BDG = [T('바', '다', BDG), T('다', '다', BDG), T('가', '가', BDG), T('바', '바', BDG), T('다', '가', BDG), T('가', '가', BDG), T('바', '가', BDG), T('다', '다', BDG)].map((t) => ({ ...t, pid: 'L3-3' }));
const SAYS = [
  { text: '천천히 말씀해 주세요', band: 'mid', tok: 'o:ㅊ', alt: 'o:ㅈ', re: '앱에는 ‘천천히’ 첫째 글자 ‘천’의 첫소리 ㅊ이 ㅈ처럼 들렸어요.' },
  { text: '다시 한번 말해 주시겠어요?', band: 'high' },
  { text: '조금 크게 말해 주세요', band: 'mid', tok: 'o:ㅈ', alt: 'o:ㅊ', re: '앱에는 ‘조금’의 첫소리 ㅈ이 ㅊ처럼 들렸어요.' },
  { text: '지금 몇 시예요?', band: 'low', tok: 'n:ㅖ', re: '앱에는 ‘예’의 모음 ㅖ를 한 번 더 들어 볼까요?' },
];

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
/** 문항을 기록에 넣고 판 끝 화면으로. retest 는 LISTENHINT 처럼 회차 문항에 retest:true 로 덧붙인다 */
async function play(page, kind, from, trials, { says = null, wait = 1600 } = {}) {
  await page.evaluate(() => { location.hash = '#/practice'; }); await page.waitForTimeout(500); // 같은 주소로는 다시 그리지 않으니 한 번 비켰다가
  await page.evaluate(async ({ kind, trials, says }) => {
    // 앱이 실제로 쓰는 모듈 주소(vite 가 고친 파일에 ?t= 를 붙이면 다른 사본이 되므로 앱이 받은 주소 그대로)
    const urlOf = (p) => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => new URL(n).pathname === p).pop() || p;
    const ls = await import(urlOf('/learn-store.js'));
    ls.beginSession(kind);
    if (says) {
      const p8 = await import(urlOf('/screens/p8-complete.js'));
      p8.speakLog.length = 0;
      says.forEach((s) => { p8.speakLog.push({ ...s, url: '' }); ls.logAttempt({ kind: 'speak', item: s.text, ok: s.band !== 'low', extra: { band: s.band } }); });
      return;
    }
    for (const t of trials) {
      if (t.retest) { ls.currentSession().trials.push({ answer: t.a, picked: t.p, options: t.o, correct: t.a === t.p, retest: true }); continue; }
      ls.logAttempt({ kind, item: t.a, chosen: t.p, ok: t.a === t.p, options: t.o, extra: t.pid ? { pid: t.pid } : {} });
    }
  }, { kind, trials, says });
  await page.evaluate((f) => { location.hash = `#/practice/complete?from=${f}`; }, from);
  await page.waitForTimeout(wait);
  const b = page.getByRole('button', { name: '보내지 않기' }); if (await b.count()) { await b.first().click().catch(() => {}); await page.waitForTimeout(5000); } // 알림이 사라질 때까지
}
const shot = async (page, name, w) => {
  await page.screenshot({ path: path.join(OUT, `${name}-${w}.png`) });
  if (w < 600) await page.screenshot({ path: path.join(OUT, `${name}-${w}-full.png`), fullPage: true });
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) overflow.push(`${name}-${w}`);
};
const card = (page) => page.evaluate(() => {
  const el = [...document.querySelectorAll('.nr-cls')].find((x) => x.offsetParent);
  if (!el) return null;
  return { rows: [...el.querySelectorAll('.nr-cls__row')].map((r) => `${r.querySelector('.nr-cls__name').textContent.trim()} ${r.querySelector('.nr-cls__n').textContent.trim()}${r.classList.contains('is-weak') ? ' (약)' : ''}`), tip: el.querySelector('.nr-cls__tip')?.textContent, main: document.querySelector('.n-done__acts .n-btn')?.textContent.trim(), mainHref: document.querySelector('.n-done__acts a')?.getAttribute('href'), big: document.querySelector('.n-done__big')?.textContent.trim() };
});

for (const w of WS) {
  const { ctx, page } = await open(w);
  await play(page, 'lips', 'lipread', LIPS_PREV);
  await play(page, 'lips', 'lipread', LIPS_NOW);
  await shot(page, 'lips', w); notes.push([`lips-${w}`, await card(page)]);
  // 왼쪽 판 빈자리(PC): 카드 아래 남은 높이
  if (w >= 1024) notes.push([`lips-left-gap-${w}`, await page.evaluate(() => { const st = document.querySelector('.n-done .n-stage'); const c = document.querySelector('.nr-cls--stage'); if (!st || !c) return null; const a = st.getBoundingClientRect(); const b = c.getBoundingClientRect(); return { stageBottom: Math.round(a.bottom), cardBottom: Math.round(b.bottom), gap: Math.round(a.bottom - b.bottom), barsH: Math.round(document.querySelector('.n-bars').getBoundingClientRect().height) }; })]);
  await play(page, 'listen', 'listen', LISTEN_SJ); await shot(page, 'listen-sj', w); notes.push([`listen-sj-${w}`, await card(page)]);
  await play(page, 'listen', 'listen', LISTEN_BDG); await shot(page, 'listen-bdg', w); notes.push([`listen-bdg-${w}`, await card(page)]);
  await play(page, 'listen', 'listen', [...LISTEN_SJ.slice(0, 4), { ...T('사', '사', SJ), retest: true }, { ...T('사', '사', SJ), retest: true }, ...LISTEN_SJ.slice(4)]);
  notes.push([`listen-retest-${w}`, await card(page)]);
  await play(page, 'speak', 'speak', [], { says: SAYS }); await shot(page, 'speak', w); notes.push([`speak-${w}`, await card(page)]);
  // 모션: 차오르는 중간 프레임
  await play(page, 'lips', 'lipread', LIPS_NOW, { wait: 0 });
  await page.waitForSelector('.nr-cls', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(OUT, `motion-fill-120ms-${w}.png`) });
  notes.push([`motion-${w}`, await page.evaluate(() => { const i = [...document.querySelectorAll('.nr-cls__bar > i')].find((x) => x.offsetParent); const b = [...document.querySelectorAll('.nr-cls__row.is-weak .nr-cls__n > b')].find((x) => x.offsetParent); return { bar: i && getComputedStyle(i).animationName, pop: b && getComputedStyle(b).animationName }; })]);
  await ctx.close();
}
{ // 움직임 줄이기
  const { ctx, page } = await open(390, { reduce: true });
  await play(page, 'lips', 'lipread', LIPS_NOW);
  notes.push(['reduce', await page.evaluate(() => { const i = [...document.querySelectorAll('.nr-cls__bar > i')].find((x) => x.offsetParent); return { bar: getComputedStyle(i).animationName, transform: getComputedStyle(i).transform }; })]);
  await ctx.close();
}
await browser.close();
for (const [k, v] of notes) console.log(k, JSON.stringify(v));
console.log('pageerror', errors.length, errors.slice(0, 5));
console.log('overflow', overflow.length, overflow);
