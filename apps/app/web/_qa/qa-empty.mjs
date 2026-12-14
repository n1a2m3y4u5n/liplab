// QA: 빈 상태(공용 nEmpty) 검사. 폰 390 · 태블릿 834(세로) · PC 1440 에서
//  1) 내용 묶음(.n-empty__in) 중심이 화면 중심에서 ±10% 안(가로·세로). data-empty-panel 이 붙은 것은 그 칸(부모) 중심 기준
//  2) 단추 폭 320~400 (좁은 화면은 칸 폭까지)  3) 도카 그림이 있음  4) 옛 빈 상태 클래스가 남아 있지 않음
// 사용: node web/_qa/qa-empty.mjs [--base 주소] [--scale 100|200] [--out 폴더]   (실패하면 종료 코드 1)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const STUB_SR = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:4173'); const LIVE = process.argv.includes('--live'); const STATE = arg('state', ''); const SCALE = arg('scale', '100'); const OUT = arg('out', '');
// --live --state 파일: 운영 서버를 가로채지 않고 로그인 저장본으로 본다
const SIZES = { phone: [390, 844], tab: [834, 1194], pc: [1440, 900] };
// 빈 상태가 나오는 화면. mock: 이 주소 조각이 오면 이 답을 준다(서버 없이 '비어 있음'을 만든다)
const ROUTES = [
  { id: 'P7 복습', url: '/practice/review' },
  { id: 'R3 어려웠던 말', url: '/records/hard-words' },
  { id: 'CS3 내 문의', url: '/help/contact?tab=mine', mock: { '/support/tickets': [] }, xPanel: true },
  { id: 'P8 마친 연습 없음', url: '/practice/complete' },
  { id: 'RK4 순위표', url: '/rank/board', xPanel: true, yPanel: true }, // 순위표 위쪽 칸 안에서 가운데
  { id: 'T3 카드', url: '/cards', yPanel: true, xPanel: true },
];
const LEGACY = ['.nrev-none', '.nr-blank', '.ns-mine__empty', '.npl-board__alone'];
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--mute-audio'] });
const fails = []; let n = 0;
if (OUT) fs.mkdirSync(OUT, { recursive: true });
for (const [vn, [W, H]] of Object.entries(SIZES)) {
  const ctx = await browser.newContext({ ...(STATE ? { storageState: STATE } : {}), viewport: { width: W, height: H }, locale: 'ko-KR', hasTouch: vn !== 'pc' }); await ctx.addInitScript(STUB_SR);
  await ctx.addInitScript((scale) => { try { const c = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); c.prefs = { ...(c.prefs || {}), size: scale }; localStorage.setItem('liplab.dc1.v1', JSON.stringify(c)); } catch { /* */ } }, SCALE);
  const page = await ctx.newPage();
  for (const r of ROUTES) {
    await page.unroute('**/api/**').catch(() => {});
    if (!LIVE) await page.route('**/api/**', (rt) => { const u = rt.request().url(); const j = (o, s = 200) => rt.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
      for (const [k, v] of Object.entries(r.mock || {})) if (u.includes(k)) return j(v);
      return rt.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true }); });
    await page.goto(`${BASE}/?nol=1&clean=1&k=${Math.random().toString(36).slice(2, 6)}#${r.url}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(LIVE ? 5000 : 2200);
    const res = await page.evaluate(({ legacy }) => {
      const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
      const els = [...document.querySelectorAll('.n-empty')].filter(vis);
      const old = legacy.filter((s) => document.querySelector(s));
      return { old, items: els.map((el) => { const inn = el.querySelector('.n-empty__in'); const b = inn.getBoundingClientRect(); const pr = (el.parentElement.getBoundingClientRect());
        const btn = el.querySelector('.n-empty__act .n-btn, .n-empty__act button, .n-empty__act a'); const bb = btn?.getBoundingClientRect();
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, panel: { cx: pr.x + pr.width / 2, cy: pr.y + pr.height / 2, w: pr.width, h: pr.height }, doka: !!el.querySelector('svg.doka'), btnW: bb ? Math.round(bb.width) : null, avail: Math.round(inn.getBoundingClientRect().width), title: el.querySelector('.n-empty__t')?.textContent?.trim() }; }) };
    }, { legacy: LEGACY });
    n++;
    const tag = `${vn} ${r.id}`;
    if (res.old.length) fails.push(`${tag}: 옛 빈 상태 클래스가 남음 ${res.old.join(' ')}`);
    if (!res.items.length) { fails.push(`${tag}: 공용 빈 상태(.n-empty)가 안 보임`); }
    for (const it of res.items) {
      const rx = r.xPanel && W >= 1024 ? { c: it.panel.cx, s: it.panel.w } : { c: W / 2, s: W }; const ry = (r.yPanel || (r.xPanel && W >= 1024)) ? { c: it.panel.cy, s: it.panel.h } : { c: H / 2, s: H };
      const dx = Math.abs(it.cx - rx.c) / rx.s; const dy = Math.abs(it.cy - ry.c) / ry.s;
      if (dx > 0.10 || dy > 0.10) fails.push(`${tag}: 내용 중심이 가운데에서 가로 ${(dx * 100).toFixed(1)}% 세로 ${(dy * 100).toFixed(1)}% 벗어남 ("${it.title}")`);
      if (!it.doka) fails.push(`${tag}: 도카 그림 없음 ("${it.title}")`);
      if (it.btnW !== null) { const lo = Math.min(320, it.avail); if (it.btnW < lo - 1 || it.btnW > 401) fails.push(`${tag}: 단추 폭 ${it.btnW}px (320~400 아님) ("${it.title}")`); }
    }
    if (OUT) await page.screenshot({ path: path.join(OUT, `${vn}-${r.id.split(' ')[0]}.png`) });
  }
  await ctx.close();
}
await browser.close();
console.log(`빈 상태 ${n}곳 검사 · 어긋난 것 ${fails.length}`);
for (const f of fails) console.log(f);
process.exit(fails.length ? 1 : 0);
