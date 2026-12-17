// SPEAK34: 3·4단계 ④ 말해 보기(낱말 판) 화면 확인. 연습 탭(④ 열림)·내 길 지도·지도에서 3단계 ④ 고름·자음 말하기 한 낱말 직후를 찍는다.
// 사용: node web/_qa/speak34-shots.mjs [--base http://127.0.0.1:5341] [--out 폴더] [--w 390,1440] [--wav 낱말.wav] [--mock 채점응답.json] [--word 사자]
//   --wav: 가짜 마이크로 넣을 녹음(16kHz 모노 wav). --mock: /speaking/check 답(같은 녹음을 채점기 코드로 낸 값을 넣는다). 둘 다 없으면 말하기 직후 화면은 건너뛴다.
// 기록은 curr6-shots 의 demo 와 같은 상태(1·2단계 통과, 3단계 ①② 통과, ③ 하는 중, ㅅ→ㅈ 헷갈림).
import fs from 'node:fs';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5341');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/SPEAK34');
const WS = arg('w', '390,1440').split(',').map(Number);
const WAV = arg('wav', ''); const MOCK = arg('mock', '');
fs.mkdirSync(OUT, { recursive: true });
const H = { 390: 844, 834: 1194, 1440: 900 };
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };

function seed() {
  try {
    const p = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); p.startPoint = 1; localStorage.setItem('liplab.dc1.v1', JSON.stringify(p));
    if (localStorage.getItem('sp34.seeded')) return;
    const DAY = 86400000; const now = Date.now();
    const cells = {}; for (const id of ['s1.distinguish', 's1.listen-only', 's1.speak', 's2.distinguish', 's2.lips', 's2.listen-only', 's2.speak', 's3.distinguish', 's3.lips']) cells[id] = { t: now - 3 * DAY, by: 'rule' };
    localStorage.setItem('liplab.curr.v1', JSON.stringify({ m6: 1, cells, rounds: [{ t: now - DAY, k: 'speak', s: 6, n: 6, ok: 5, x: 'L3-0' }] }));
    const events = [];
    for (let i = 0; i < 9; i++) events.push({ t: now - 3600000 + i * 1000, kind: 'listen', pid: 'L3-4', item: i % 2 ? '자' : '사', ok: i < 7 || i === 8, n: 2, mix: 1 });
    events.push({ t: now - 2 * DAY, kind: 'listen', pid: 'L3-4', item: '사', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '자', n: 2 });
    events.push({ t: now - 2 * DAY + 1000, kind: 'listen', pid: 'L3-4', item: '사', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '자', n: 2 });
    localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ events, attempts: [] }));
    localStorage.setItem('sp34.seeded', '1');
  } catch { /* 계속 */ }
}

const b = await chromium.launch({
  args: ['--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(WAV ? [`--use-file-for-fake-audio-capture=${WAV}%noloop`] : []),
    '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errs = [];
for (const w of WS) {
  const ctx = await b.newContext({ viewport: { width: w, height: H[w] || 900 }, locale: 'ko-KR', deviceScaleFactor: 1, hasTouch: w < 1024, permissions: ['microphone'] });
  await ctx.addInitScript(() => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; });
  await ctx.addInitScript(seed);
  await ctx.route('**/api/**', (route) => {
    const u = route.request().url(); const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
    if (/\/speaking\/check/.test(u) && MOCK) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(MOCK, 'utf8') });
    if (/\/learners(\?|$)/.test(u)) return j([{ id: 'L1', kind: 'self', displayName: '윤수' }]);
    return route.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${w} ${String(e).slice(0, 200)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/vibrate|Failed to load resource/.test(m.text())) errs.push(`${w} ${m.text().slice(0, 160)}`); });
  const shot = async (name) => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.screenshot({ path: `${OUT}/${name}-${w}.png`, fullPage: true });
    console.log(name, w, over > 0 ? `가로 넘침 ${over}px` : '넘침 없음');
  };
  for (const [name, r] of [['practice', '/practice'], ['map', '/practice/map'], ['map-s3speak', '/practice/map?c=s3.speak'], ['today', '/today']]) {
    await page.goto(`${BASE}/#${r}`, { waitUntil: 'load' }); await page.waitForTimeout(1800); await shot(name);
  }
  const txt = await page.goto(`${BASE}/#/practice`, { waitUntil: 'load' }).then(() => page.waitForTimeout(1500)).then(() => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')));
  console.log('연습 탭 "곧 열려요" 남음:', /곧 열려요/.test(txt));
  // 낱말 판 처음 화면(4단계도)
  await page.goto(`${BASE}/#/practice/speak?w=4`, { waitUntil: 'load' }); await page.waitForTimeout(2500); await shot('speak-w4-ready');
  await page.goto(`${BASE}/#/practice/speak?w=3`, { waitUntil: 'load' }); await page.waitForSelector('#nspk-start', { timeout: 30000 }); await page.waitForTimeout(2500);
  console.log('3단계 판 첫 낱말:', await page.evaluate(() => document.querySelector('#nspk-line')?.innerText));
  await shot('speak-w3-ready');
  if (WAV && MOCK) {
    await page.click('#nspk-start');
    await page.waitForSelector('#nspk-score', { timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector('#nspk-score .nspk-wait'), null, { timeout: 60000 }).catch(() => console.log('점수 기다리다 시간 초과'));
    await page.waitForTimeout(900);
    console.log('직후', JSON.stringify(await page.evaluate(() => ({ score: document.querySelector('#nspk-score')?.innerText.replace(/\s+/g, ' '), fb: document.querySelector('#nspk-fb:not([hidden])')?.innerText.replace(/\s+/g, ' ') || null }))));
    await shot('speak-w3-after');
  }
  await ctx.close();
}
console.log('오류', errs.length ? errs : 0);
await b.close();
