// TODAY3: 오늘 탭 한 화면(스크롤 없음) 확인. 폭마다 문서 높이·화면 높이·넘침을 재서 표로 낸다(today2-shots 에서 갈라 옴).
// TODAY2: 오늘 탭을 여러 폭으로 찍는다(피그마 today-phone·today-pc 와 나란히 보는 용도). curr6-shots.mjs 에서 갈라 옴.
// demo 기록에 오늘 ㅅ·ㅈ 짝 연습 1번과 이번 주 화·수 연습을 더한다(코치 추천 1번 줄 체크·파란 둘째 줄이 보이게).
// 사용: node web/_qa/today2-shots.mjs [--base http://127.0.0.1:5196] [--out 폴더] [--w 390,834,1440] [--only practice,map] [--seed demo|empty] [--scale 100]
// demo 기록: 1·2단계 다 통과, 3단계 ①② 통과, 3단계 ③ 9문제 81%(하루), ㅅ→ㅈ 3번·ㅈ→ㅅ 1번 헷갈림 (피그마 '13 단계표·연습' 예시와 같은 상태)
import fs from 'node:fs';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5196');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/today2');
const WS = arg('w', '390,834,1440').split(','); // '1288x720' 처럼 높이도 줄 수 있음(POLISH1)
const ONLY = arg('only', '');
const SEED = arg('seed', 'demo');
const TAG = arg('tag', '');
const SCALE = arg('scale', '100');
fs.mkdirSync(OUT, { recursive: true });

const ROUTES = [
  ['today', '/today'], ['today-offline', '/today?state=offline'],
].filter(([k]) => !ONLY || ONLY.split(',').includes(k));
const H = { 1920: 1080, 1366: 768, 390: 844, 375: 667, 360: 640, 412: 915, 834: 1112, 1024: 768, 1280: 800, 1288: 720, 1440: 900 };
const rows = [];
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const STUB_SR = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };

function seed({ kind, scale, today: TODAY, coach }) {
  try {
    if (coach) localStorage.setItem('liplab.qa.coachTile', '1');
    const p = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); p.prefs = { ...(p.prefs || {}), size: scale };
    if (kind === 'demo') p.startPoint = 1;
    localStorage.setItem('liplab.dc1.v1', JSON.stringify(p));
    if (kind !== 'demo' || localStorage.getItem('curr6.seeded')) return;
    const DAY = 86400000; const now = Date.now();
    const cells = {}; for (const id of ['s1.distinguish', 's1.listen-only', 's1.speak', 's2.distinguish', 's2.lips', 's2.listen-only', 's2.speak', 's3.distinguish', 's3.lips']) cells[id] = { t: now - 3 * DAY, by: 'rule' };
    localStorage.setItem('liplab.curr.v1', JSON.stringify({ m6: 1, cells, rounds: [] }));
    const events = [];
    for (let i = 0; i < 9; i++) events.push({ t: now - 3600000 + i * 1000, kind: 'listen', pid: 'L3-4', item: i % 2 ? '자과' : '사과', ok: i < 7 || i === 8, n: 2, mix: 1 });
    events[7] = { ...events[7], ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '자과' };
    events.push({ t: now - 2 * DAY, kind: 'listen', pid: 'L3-4', item: '소리', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '조리', n: 2 });
    events.push({ t: now - 2 * DAY + 1000, kind: 'listen', pid: 'L3-4', item: '수박', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '주박', n: 2 });
    events.push({ t: now - 2 * DAY + 2000, kind: 'listen', pid: 'L3-4', item: '자리', ok: false, pair: ['ㅈ', 'ㅅ'], chosen: '사리', n: 2 });
    if (TODAY) events.push({ t: now - 60000, kind: 'listen', pid: 'L3-4', item: '사과', ok: true, n: 2 });
    if (TODAY) events.push({ t: now - DAY, kind: 'listen', pid: 'L3-4', item: '사과', ok: true, n: 2 }); // 어제도 연습(이번 주 칸)
    localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ v: 1, events, sessions: [], attempts: [] }));
    const items = {}; ['사과', '자리', '소리', '수박', '시계', '주스', '사진'].forEach((w, i) => { items[`listen:${w}`] = { type: 'listen', item: w, where: '소리 구별', options: [w, '자'], first: now - i * 1000, last: now - i * 1000, wrong: 1, right: 0, status: 'open', statusAt: now }; });
    localStorage.setItem('liplab.review.v1', JSON.stringify({ v: 1, items, auto: true, migrated: true }));
    localStorage.setItem('curr6.seeded', '1');
  } catch { /* 계속 */ }
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
for (const ws of WS) {
  const [w, hh] = ws.split('x').map(Number); const tagH = hh ? `x${hh}` : '';
  const ctx = await browser.newContext({ viewport: { width: w, height: hh || H[w] || 900 }, locale: 'ko-KR', deviceScaleFactor: 1, hasTouch: w < 1024 });
  await ctx.addInitScript(STUB_SR);
  await ctx.addInitScript(seed, { kind: SEED, scale: SCALE, today: arg('today', '1') === '1', coach: arg('coach', '') === '1' });
  await ctx.route('**/api/**', (route) => {
    const u = route.request().url(); const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
    if (/\/notices/.test(u) && arg('notices', '1') === '1') return j({ items: [{ id: 'n1', number: 2, title: '새 단계 지도가 생겼어요', body: '내 길 지도에서 단계를 볼 수 있어요.', publishedAt: new Date(Date.now() - 3600e3).toISOString() }, { id: 'n2', number: 1, title: '립랩 베타를 시작해요', body: '고마워요.', publishedAt: new Date(Date.now() - 3 * 864e5).toISOString() }] });
    return route.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
  });
  const page = await ctx.newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push(`오류 ${String(e).slice(0, 200)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/vibrate|Failed to load resource/.test(m.text())) logs.push(m.text().slice(0, 160)); });
  for (const [k, r] of ROUTES) {
    const [p, q = ''] = r.split('?');
    await page.goto(`${BASE}/?nol=1${q ? `&${q}` : ''}#${p}${q ? `?${q}` : ''}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(1300);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 0) logs.push(`${k} 가로 넘침 ${over}px`);
    // 세로: 문서 높이와 화면 높이, 그리고 안쪽에서 스크롤되는 칸(있으면)의 넘침
    const m = await page.evaluate(() => {
      const de = document.documentElement;
      const inner = [...document.querySelectorAll('#view, #app, .app, main, .n-main, .view')].map((el) => ({ el: el.id || el.className.split(' ')[0], over: el.scrollHeight - el.clientHeight, oy: getComputedStyle(el).overflowY })).filter((x) => x.over > 1 && /auto|scroll/.test(x.oy));
      const tab = document.querySelector('.n-tabbar, .tabbar, nav.n-tabs'); const tb = tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect() : null;
      const last = [...document.querySelectorAll('.nt2 > *, .nt2-col > *, .nt2-cols > *')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().bottom);
      return { docH: de.scrollHeight, winH: innerHeight, inner, tabTop: tb ? Math.round(tb.top) : null, contentBottom: Math.round(Math.max(0, ...last)) };
    });
    rows.push({ w, h: hh || H[w] || 900, scale: SCALE, k, ...m });
    await page.screenshot({ path: `${OUT}/${k}${TAG}-${w}${tagH}${SCALE !== '100' ? `-x${SCALE}` : ''}.png`, fullPage: true });
  }
  if (logs.length) console.log(w, logs.join('\n'));
  await ctx.close();
}
await browser.close();
console.log('찍음:', OUT);
for (const r of rows) console.log(JSON.stringify(r));
fs.writeFileSync(`${OUT}/heights${TAG}${SCALE !== '100' ? `-x${SCALE}` : ''}.json`, JSON.stringify(rows, null, 1));
