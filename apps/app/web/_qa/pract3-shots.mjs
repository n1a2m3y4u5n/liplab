// PRACT3: 연습 탭(단계 고르기 없음)과 ①②③④ 단계 화면(지금 단계·계단에서 다른 단계 고른 뒤)을 여러 폭으로 찍고,
// 연습 탭에 단계 바꾸는 것(6칸 줄·'단계 바꾸기'·지도 고르기 링크)이 하나도 없는지 글자·링크로도 확인한다.
// 사용: node web/_qa/pract3-shots.mjs [--base http://127.0.0.1:5196] [--out 폴더] [--w 390,834,1440] [--only practice,map] [--seed demo|empty] [--scale 100]
// demo 기록: 1·2단계 다 통과, 3단계 ①② 통과, 3단계 ③ 9문제 81%(하루), ㅅ→ㅈ 3번·ㅈ→ㅅ 1번 헷갈림 (피그마 '13 단계표·연습' 예시와 같은 상태)
import fs from 'node:fs';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5196');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/PRACT3');
const WS = arg('w', '390,834,1440').split(',').map(Number);
const ONLY = arg('only', '');
const SEED = arg('seed', 'demo');
const SCALE = arg('scale', '100');
fs.mkdirSync(OUT, { recursive: true });

const ROUTES = [
  ['practice', '/practice'],
  ['c1', '/practice/stages?c=1'], ['c1-s5', '/practice/stages?c=1', 5],
  ['c2', '/practice/stages?c=2'], ['c2-s6', '/practice/stages?c=2', 6], ['c2-s4', '/practice/stages?c=2', 4],
  ['c3', '/practice/stages?c=3'], ['c3-s6', '/practice/stages?c=3', 6],
  ['c4', '/practice/stages?c=4'], ['c4-s1', '/practice/stages?c=4', 1], ['c4-s4', '/practice/stages?c=4', 4],
  ['old-lips', '/practice/stages?t=lips&n=3'],
].filter(([k]) => !ONLY || ONLY.split(',').includes(k));
const H = { 390: 844, 375: 667, 360: 780, 834: 1194, 1024: 768, 1280: 800, 1440: 900 };
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const STUB_SR = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };

function seed({ kind, scale }) {
  try {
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
    localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ events, attempts: [] }));
    const items = {}; ['사과', '자리', '소리', '수박', '시계', '주스', '사진'].forEach((w, i) => { items[`listen:${w}`] = { type: 'listen', item: w, where: '소리 구별', options: [w, '자'], first: now - i * 1000, last: now - i * 1000, wrong: 1, right: 0, status: 'open', statusAt: now }; });
    localStorage.setItem('liplab.review.v1', JSON.stringify({ v: 1, items, auto: true, migrated: true }));
    localStorage.setItem('curr6.seeded', '1');
  } catch { /* 계속 */ }
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
for (const w of WS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: H[w] || 900 }, locale: 'ko-KR', deviceScaleFactor: 1, hasTouch: w < 1024 });
  await ctx.addInitScript(STUB_SR);
  await ctx.addInitScript(seed, { kind: SEED, scale: SCALE });
  await ctx.route('**/api/**', (route) => {
    const u = route.request().url(); const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
    return route.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
  });
  const page = await ctx.newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push(`오류 ${String(e).slice(0, 200)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/vibrate|Failed to load resource/.test(m.text())) logs.push(m.text().slice(0, 160)); });
  for (const [k, r, stair] of ROUTES) {
    const [p, q = ''] = r.split('?');
    await page.goto(`${BASE}/?nol=1${q ? `&${q}` : ''}#${p}${q ? `?${q}` : ''}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(1300);
    if (k === 'practice') {
      const bad = await page.evaluate(() => {
        const t = document.querySelector('.npa-page')?.innerText || '';
        const out = [];
        if (/단계 바꾸기/.test(t)) out.push('단계 바꾸기 글자');
        if (document.querySelector('.npa-page .npa-chips, .npa-page .npa-stage, .npa-page a[href*="pick=1"], .npa-page a[href*="practice/map"], .npa-page a[href*="?s="]')) out.push('단계 고르기 요소');
        const tiles = [...document.querySelectorAll('.npa-tile[data-col]')].map((a) => a.getAttribute('href'));
        return { out, tiles, sub: [...document.querySelectorAll('.npa-sub')].map((x) => x.textContent) };
      });
      logs.push(`연습 탭 점검: 단계 고르기 ${bad.out.length ? bad.out.join(',') : '없음'} / 타일 ${bad.tiles.join(' ')} / 소제목 ${bad.sub.join('·')}`);
    }
    if (stair) {
      await page.click(`.nst-stairs [data-stage="${stair}"]`);
      await page.waitForTimeout(450);
      const info = await page.evaluate(() => ({ on: document.querySelector('.nst-stairs .is-on')?.dataset.stage, h: document.querySelector('.nst-title')?.textContent, go: document.querySelector('.npl-acts .n-btn')?.textContent?.trim(), url: location.hash }));
      logs.push(`${k}: 고른 ${info.on} · ${info.h} · ${info.go} · ${info.url}`);
    }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 0) logs.push(`${k} 가로 넘침 ${over}px`);
    await page.screenshot({ path: `${OUT}/${k}-${w}${SCALE !== '100' ? `-x${SCALE}` : ''}.png`, fullPage: true });
  }
  if (logs.length) console.log(w, logs.join(' | '));
  await ctx.close();
}
await browser.close();
console.log('찍음:', OUT);
