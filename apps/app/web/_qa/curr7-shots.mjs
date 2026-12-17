// CURR7: '소리 구별'+'소리만' → '듣기' 합친 뒤 연습 탭(타일 5개)·듣기 계단(섞어서·짝 선택)·옛 주소·지도(6×3)·오늘 탭을 찍고 숫자로 점검한다.
// (PRACT4 pract4-shots.mjs 를 바탕으로, 점검 항목에 '옛 이름 남음'·'바뀐 주소'·'칩 목록'을 더했다)
// 사용: node web/_qa/curr7-shots.mjs [--base http://127.0.0.1:5197] [--out 폴더] [--vp 390x844,1024x768,1440x900] [--only practice,c1]
// demo 기록은 CURR7 전 저장 모양(옛 칸 id, m7 없음)으로 넣는다 → 앱이 읽을 때 m7 이전이 돈다:
//   옛 1·2단계 다 통과 → 새 s1·s2 듣기 통과(옛 소리만 통과), 옛 3단계 ①② 통과 → s3.lips 만 통과(소리 구별만 통과는 통과 아님, 기록은 다시 셈)
//   3단계 섞어서 9문제(오늘) + 짝 판 틀림 3번(2일 전), ㅅ→ㅈ 헷갈림
import fs from 'node:fs';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5197');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/CURR7');
const VPS = arg('vp', '390x844,1024x768,1440x900').split(',').map((v) => v.split('x').map(Number));
const ONLY = arg('only', '');
const SEED = arg('seed', 'demo');
const SCALE = arg('scale', '100');
fs.mkdirSync(OUT, { recursive: true });

const ROUTES = [
  ['practice', '/practice'],
  ['listen-pair', '/practice/stages?c=1'], // 기본: 헷갈린 짝(ㅅ·ㅈ)이 있어 그 짝
  ['listen-mix', '/practice/stages?c=1&p=mix'], // 섞어서 고름
  ['listen-s2', '/practice/stages?c=1', 2], // 헷갈린 짝이 없는 단계 → 섞어서
  ['old-c3', '/practice/stages?c=3&n=3'], // 옛 ③ 소리만 주소 → 듣기 섞어서
  ['old-listen', '/practice/stages?t=listen&n=4&mix=1'], // 옛 듣기 화면·알림 주소 → 듣기 섞어서
  ['old-c4', '/practice/stages?c=4'], // 말해 보기(옛 ④ 주소 그대로)
  ['c2', '/practice/stages?c=2'],
  ['map', '/practice/map'], ['today', '/today'],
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
    // CURR7 전 저장 모양(옛 id·m7 없음): 앱이 읽을 때 m7 이전으로 옮긴다
    const cells = {}; for (const id of ['s1.distinguish', 's1.listen-only', 's1.speak', 's2.distinguish', 's2.lips', 's2.listen-only', 's2.speak', 's3.distinguish', 's3.lips']) cells[id] = { t: now - 3 * DAY, by: 'rule' };
    localStorage.setItem('liplab.curr.v1', JSON.stringify({ m6: 1, cells, rounds: [] }));
    const events = [];
    for (let i = 0; i < 9; i++) events.push({ t: now - 3600000 + i * 1000, kind: 'listen', pid: 'L3-4', item: i % 2 ? '자과' : '사과', ok: i < 7 || i === 8, n: 2, mix: 1 });
    events[7] = { ...events[7], ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '자과' };
    events.push({ t: now - 2 * DAY, kind: 'listen', pid: 'L3-4', item: '소리', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '조리', n: 2 });
    events.push({ t: now - 2 * DAY + 1000, kind: 'listen', pid: 'L3-4', item: '수박', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '주박', n: 2 });
    events.push({ t: now - 2 * DAY + 2000, kind: 'listen', pid: 'L3-4', item: '자리', ok: false, pair: ['ㅈ', 'ㅅ'], chosen: '사리', n: 2 });
    // PRACT4: '틀린 것만 다시' 줄이 보이게 실제 짝 문항으로 틀린 기록(3단계 L3-0 '마', 4단계 L4-0 '손'·L4-1 '밥')
    events.push({ t: now - 7200000, kind: 'listen', pid: 'L3-0', item: '마', ok: false, chosen: '사', n: 2 });
    events.push({ t: now - 7100000, kind: 'listen', pid: 'L4-0', item: '손', ok: false, chosen: '산', n: 3 });
    events.push({ t: now - 7000000, kind: 'listen', pid: 'L4-1', item: '밥', ok: false, chosen: '방', n: 3 });
    localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ events, attempts: [] }));
    const items = {}; ['사과', '자리', '소리', '수박', '시계', '주스', '사진'].forEach((w, i) => { items[`listen:${w}`] = { type: 'listen', item: w, where: '소리 구별', options: [w, '자'], first: now - i * 1000, last: now - i * 1000, wrong: 1, right: 0, status: 'open', statusAt: now }; });
    localStorage.setItem('liplab.review.v1', JSON.stringify({ v: 1, items, auto: true, migrated: true }));
    localStorage.setItem('curr6.seeded', '1');
  } catch { /* 계속 */ }
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
for (const [w, h] of VPS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1, hasTouch: w < 1024 });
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
  for (const [k, r, stair] of ROUTES) {
    const [p, q = ''] = r.split('?');
    await page.goto(`${BASE}/?nol=1${q ? `&${q}` : ''}#${p}${q ? `?${q}` : ''}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(1300);
    if (stair) { await page.click(`.nst-stairs [data-stage="${stair}"]`); await page.waitForTimeout(450); }
    const CIRC = /[①②③④]/;
    const res = await page.evaluate((circ) => {
      const re = new RegExp(circ);
      const out = [];
      const all = document.querySelector('#app') || document.body;
      const txt = all.innerText;
      if (re.test(txt)) out.push('보이는 글에 원 숫자');
      if (/소리 구별|소리만 듣기|자동 섞기/.test(txt)) out.push(`옛 이름 남음: ${(txt.match(/[^\n]*(소리 구별|소리만 듣기|자동 섞기)[^\n]*/) || [''])[0].slice(0, 60)}`);
      out.push(`주소 ${location.hash}`);
      const chipTxt = [...document.querySelectorAll('.nst-lessons .nst-lesson')].map((c) => `${c.getAttribute('aria-pressed') === 'true' ? '*' : ''}${c.textContent.trim()}`);
      if (chipTxt.length) out.push(`칩 ${chipTxt.slice(0, 6).join(',')}${chipTxt.length > 6 ? `…(${chipTxt.length})` : ''}`);
      const colh = [...document.querySelectorAll('.npm-colh')].map((e) => e.textContent); if (colh.length) out.push(`지도 열 ${colh.join('·')} · 칸 ${document.querySelectorAll('.npm-cell').length}`);
      const st = (() => { try { return JSON.parse(localStorage.getItem('liplab.curr.v1') || '{}'); } catch { return {}; } })();
      out.push(`저장 m7=${st.m7 || 0} 통과=${Object.keys(st.cells || {}).sort().join(',')}`);
      if ([...all.querySelectorAll('[aria-label]')].some((e) => re.test(e.getAttribute('aria-label')))) out.push('aria-label 에 원 숫자');
      const scroll = document.documentElement.scrollHeight - window.innerHeight;
      if (scroll > 1) out.push(`세로 스크롤 ${scroll}px`);
      const grid = document.querySelector('.npa-grid');
      if (grid) {
        if (document.querySelector('.npa-sub')) out.push('소제목 있음');
        const g = grid.getBoundingClientRect();
        const bar = document.querySelector('.tabbar, .n-tabs, nav[class*="tab"]');
        const barTop = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : window.innerHeight;
        out.push(`아래 빈자리 ${Math.round(barTop - g.bottom)}px`);
        const view = document.querySelector('.view')?.getBoundingClientRect() || { right: window.innerWidth };
        out.push(`오른쪽 빈자리 ${Math.round(view.right - g.right)}px`);
        const tiles = [...grid.querySelectorAll('.npa-tile')];
        out.push(`타일 ${tiles.map((t) => { const b = t.getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}`; }).join(' ')}`);
        for (const t of tiles) {
          const nm = t.querySelector('.npl-cell__name'); const pill = t.querySelector('.npa-pill, .npa-ok');
          const lh = parseFloat(getComputedStyle(nm).lineHeight); const lines = Math.round(nm.getBoundingClientRect().height / lh);
          if (lines > 1) out.push(`라벨 ${lines}줄: ${nm.textContent}`);
          // 한 낱말이 두 줄로 쪼개졌는지: 글자 낱낱 위치로
          const rg = document.createRange(); const tn = nm.firstChild; const words = nm.textContent.split(' '); let i = 0;
          for (const wd of words) { rg.setStart(tn, i); rg.setEnd(tn, i + wd.length); if (rg.getClientRects().length > 1) out.push(`낱말 쪼개짐: ${wd}`); i += wd.length + 1; }
          if (pill) { const a = nm.getBoundingClientRect(); const b2 = pill.getBoundingClientRect(); if (a.right > b2.left && a.left < b2.right && a.bottom > b2.top && a.top < b2.bottom) out.push(`배지 겹침: ${nm.textContent}`); }
        }
      }
      const chips = [...document.querySelectorAll('.nst-lessons .nst-lesson')];
      if (chips.length) {
        if (chips.some((c) => /\d-\d/.test(c.textContent))) out.push('칩에 과 번호');
        if (/어느 단계든/.test(txt)) out.push("'어느 단계든' 줄 남음");
        const hs = new Set(chips.map((c) => Math.round(c.getBoundingClientRect().height))); if (hs.size > 1) out.push(`칩 높이 다름 ${[...hs]}`);
        const al = getComputedStyle(chips[0]).justifyContent; out.push(`칩 정렬 ${al} · 열 ${getComputedStyle(chips[0].parentElement).gridTemplateColumns.split(' ').length}`);
        const wr = document.querySelector('.nst-wrong'); out.push(wr ? `틀린 것만: ${wr.innerText.replace(/\s+/g, ' ')}` : '틀린 것만 줄 없음');
      }
      const go = document.querySelector('.npl-acts .n-btn'); if (go) out.push(`단추 '${go.textContent.trim()}'`);
      const pass = document.querySelector('.npl-go')?.innerText; if (pass) out.push(`규칙 '${pass.split(String.fromCharCode(10))[0]}'`);
      return out;
    }, CIRC.source);
    logs.push(`${k}: ${res.join(' / ')}`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 0) logs.push(`${k} 가로 넘침 ${over}px`);
    await page.screenshot({ path: `${OUT}/${k}-${w}x${h}${SCALE !== '100' ? `-x${SCALE}` : ''}.png`, fullPage: true });
  }
  console.log(`== ${w}x${h} 글자 ${SCALE}%`);
  for (const l of logs) console.log(`  ${l}`);
  await ctx.close();
}
await browser.close();
console.log('찍음:', OUT);
