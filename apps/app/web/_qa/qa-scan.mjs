// QA 전 화면 눈 검수 + 자동 검사 (작업 QA)
// 사용: node web/_qa/qa-scan.mjs --mode real|exh --vp phone|land|tab|pc   (검수 기본 크기: 폰 390 · 태블릿 834 세로 · PC 1440. tab 을 빼먹지 말 것) --scale 100|200 [--out 폴더] [--only /경로,/경로] [--base 주소]
//   빌드본 미리보기가 떠 있어야 한다: npx vite build && npx vite preview --port 4173  (LIPLAB_API_UP=https://liplab.app 이면 /dev-model·/dev-tts 읽기 전용으로 받는다. /api 는 여기서 가로채 가짜 세션을 준다)
// 하는 일: routes.js 의 모든 경로를 (모드 × 크기 × 글자 배율)로 열어
//   1) 사진(위·아래) 2) 자동 검사: 글자 겹침·상자 겹침·대비 4.5:1·가로 넘침·잘림·화면 밖·깨진 그림·영어/개발용 글·이모지·빈 화면·콘솔 오류
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

// Playwright 헤드리스 Chromium(159.0.8154.6)은 SpeechRecognition.available({processLocally}) 를 부르면 탭이 죽는다(실제 Chrome 158·Edge 159 는 정상). 도구에서만 막는다.
const STUB_SR = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const MODE = arg('mode', 'real');
const VP = arg('vp', 'phone');
const SCALE = arg('scale', '100');
const BASE = arg('base', 'http://127.0.0.1:4173');
const OUT = arg('out', 'D:/work/liplab-qa/_qa-out');
const ONLY = arg('only', '');
const NOSHOT = process.argv.includes('--noshot');
const LIVE = process.argv.includes('--live'); // 운영: /api 를 가로채지 않고 실제 서버를 쓴다(--state 로 로그인한 쿠키 저장본을 넣는다)
const STATE = arg('state', '');
const VPS = {
  phone: { width: 390, height: 844, touch: true },
  land: { width: 844, height: 390, touch: true },
  tab: { width: 834, height: 1194, touch: true },
  pc: { width: 1440, height: 900, touch: false },
};
const vp = VPS[VP];
const tag = `${MODE}-${VP}-${SCALE}`;
const shotDir = path.join(OUT, 'shots', tag);
fs.mkdirSync(shotDir, { recursive: true });
fs.mkdirSync(path.join(OUT, 'json'), { recursive: true });

const src = fs.readFileSync(new URL('../routes.js', import.meta.url), 'utf8');
const ROUTES = [...src.matchAll(/id: '([^']+)', path: '([^']+)', title: '([^']+)'/g)].map((m) => ({ id: m[1], path: m[2], title: m[3] }));
const EXTRA = (process.env.QA_EXTRA ? JSON.parse(process.env.QA_EXTRA) : []);
let list = [...ROUTES.map((r) => ({ ...r, url: r.path.replace(':id', '1') })), ...EXTRA];
if (ONLY) { const s = new Set(ONLY.split(',')); list = list.filter((r) => s.has(r.path) || s.has(r.id)); }

// ── 페이지 안에서 도는 검사 ──
function inPage() {
  const vw = document.documentElement.clientWidth; const vh = window.innerHeight;
  const out = { pixelJobs: [], overlaps: [], textOverlaps: [], contrast: [], clipped: [], offscreen: [], smallTargets: [], english: [], devText: [], emoji: [], brokenImg: [], notes: [] };
  const sel = (el) => {
    if (!el || !el.tagName) return '';
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const c = (typeof el.className === 'string' ? el.className : el.className?.baseVal || '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.');
    if (c) s += `.${c}`;
    return s;
  };
  const txt = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none') return false; o *= parseFloat(c.opacity); if (c.visibility === 'hidden') return false; }
    if (o < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const inertAncestor = (el) => !!el.closest('[hidden],[inert],[aria-hidden="true"] .sr-only,.sr-only,.visually-hidden');
  const all = [...document.body.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'META', 'PATH', 'CIRCLE', 'RECT', 'G', 'DEFS', 'USE', 'LINE', 'POLYGON', 'ELLIPSE', 'LINEARGRADIENT', 'STOP', 'CLIPPATH', 'MASK', 'FILTER', 'TITLE', 'DESC'].includes(e.tagName.toUpperCase()) && !e.closest('svg') || e.tagName.toLowerCase() === 'svg');
  const vis = new Map(); const isVis = (e) => { if (!vis.has(e)) vis.set(e, visible(e) && !inertAncestor(e)); return vis.get(e); };
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const mix = (top, bot) => { const a = top.a + bot.a * (1 - top.a); if (a === 0) return { r: 0, g: 0, b: 0, a: 0 }; return { r: (top.r * top.a + bot.r * bot.a * (1 - top.a)) / a, g: (top.g * top.a + bot.g * bot.a * (1 - top.a)) / a, b: (top.b * top.a + bot.b * bot.a * (1 - top.a)) / a, a }; };
  const ratio = (a, b) => { const l1 = lum(a); const l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const hex = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

  // 글자 있는 요소
  const textEls = all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && isVis(e));
  // 1) 대비
  const seenC = new Set();
  for (const e of textEls) {
    if (e.closest('button:disabled,[aria-disabled="true"],[disabled]')) continue;
    const cs = getComputedStyle(e);
    let fg = parse(cs.color); if (!fg) continue;
    let op = 1; let unknown = false;
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) op *= parseFloat(getComputedStyle(a).opacity);
    // 배경 쌓기
    const layers = [];
    for (let a = e; a; a = a.parentElement) {
      const c = getComputedStyle(a);
      if (c.backgroundImage && c.backgroundImage !== 'none') { unknown = true; if (/gradient/.test(c.backgroundImage)) { /* 그라데이션은 아래 색으로 대충 */ } }
      const bg = parse(c.backgroundColor); if (bg && bg.a > 0) { layers.push(bg); if (bg.a >= 1) break; }
      if (a === document.documentElement) break;
    }
    { const q = e.getBoundingClientRect(); const cx = q.left + q.width / 2; const cy = q.top + q.height / 2;
      if (cx >= 0 && cy >= 0 && cx <= vw && cy <= vh) { for (const u of document.elementsFromPoint(cx, cy)) { if (u === e || e.contains(u) || u.contains(e)) continue; if (/^(img|svg|canvas|video|picture)$/i.test(u.tagName) || u.closest('svg')) { unknown = true; break; } } if (e.closest('svg')) unknown = true; } }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) bg = mix(layers[i], bg);
    if (op < 1) fg = { ...fg, a: fg.a * op };
    const eff = mix(fg, bg); const fgc = { ...eff, a: 1 };
    const r = ratio(fgc, { ...bg, a: 1 });
    const px = parseFloat(cs.fontSize); const bold = parseInt(cs.fontWeight, 10) >= 700;
    const need = px >= 24 || (px >= 18.66 && bold) ? 3 : 4.5;
    if (r < need) {
      const key = `${sel(e)}|${hex(fgc)}|${hex(bg)}`;
      if (seenC.has(key)) continue; seenC.add(key);
      if (!unknown) out.contrast.push({ el: sel(e), text: txt(e), ratio: +r.toFixed(2), need, fg: hex(fgc), bg: hex(bg), px, unknownBg: false });
    }
    if (unknown) { // 배경이 그림·그라데이션이면 아래에서 픽셀로 다시 잰다
      const r0 = e.getBoundingClientRect();
      const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
      const rr = []; for (const n of own) { const g = document.createRange(); g.selectNodeContents(n); rr.push(...[...g.getClientRects()].filter((q) => q.width > 1 && q.height > 1)); }
      if (!rr.length) continue;
      const L = Math.min(...rr.map((q) => q.left)); const T = Math.min(...rr.map((q) => q.top)); const R = Math.max(...rr.map((q) => q.right)); const B = Math.max(...rr.map((q) => q.bottom));
      if (L < 0 || T < 0 || R > vw || B > vh) continue;
      e.setAttribute('data-qa-px', String(out.pixelJobs.length));
      out.pixelJobs.push({ el: sel(e), text: txt(e), fg: hex(fgc), fgA: fg.a, need, px, rect: [L, T, R - L, B - T] });
    }
  }
  // 2) 글자 상자 겹침 (서로 조상·자손이 아닌 두 요소의 글자 영역)
  const trects = [];
  for (const e of textEls) {
    if (e.closest('svg')) continue;
    const rg = document.createRange(); rg.selectNodeContents(e);
    const rs = [...rg.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    if (!rs.length) continue;
    // 자기 글자 노드만
    const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    const ownRects = [];
    for (const n of own) { const r2 = document.createRange(); r2.selectNodeContents(n); ownRects.push(...[...r2.getClientRects()].filter((r) => r.width > 1 && r.height > 1)); }
    if (ownRects.length) trects.push({ e, rs: ownRects });
  }
  const fixedAnc = (el) => { for (let a = el; a && a !== document.documentElement; a = a.parentElement) { const p = getComputedStyle(a).position; if (p === 'fixed' || p === 'sticky') return a; } return null; };
  const seenT = new Set();
  const inter = (a, b) => { const w = Math.min(a.right, b.right) - Math.max(a.left, b.left); const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return w > 0 && h > 0 ? w * h : 0; };
  for (let i = 0; i < trects.length; i++) for (let j = i + 1; j < trects.length; j++) {
    const A = trects[i]; const B = trects[j];
    if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
    const fixA = fixedAnc(A.e); const fixB = fixedAnc(B.e);
    if (fixA !== fixB) continue; // 붙박이 막대(탭·머리글)와 스크롤 내용은 겹쳐 보이는 게 정상
    let hit = null;
    for (const ra of A.rs) { for (const rb of B.rs) { const ar = inter(ra, rb); if (ar > 0) { const m = Math.min(ra.width * ra.height, rb.width * rb.height); if (ar / m > 0.2 && ar > 12) { hit = ar; break; } } } if (hit) break; }
    if (hit) {
      const key = `${sel(A.e)}|${sel(B.e)}`; if (seenT.has(key)) continue; seenT.add(key);
      // 같은 점에서 위에 뭐가 덮는지 보고(z-index 로 다른 층이면 의도일 수 있음) 표시
      out.textOverlaps.push({ a: sel(A.e), at: txt(A.e), b: sel(B.e), bt: txt(B.e), area: Math.round(hit) });
    }
  }
  // 3) 형제 상자 겹침 (흐름 안 상자끼리)
  const seenO = new Set();
  const flowKids = (p) => [...p.children].filter((k) => isVis(k) && !['SCRIPT', 'STYLE'].includes(k.tagName) && !(k.closest('svg') && k.tagName.toLowerCase() !== 'svg'));
  for (const p of [document.body, ...all]) {
    const kids = flowKids(p);
    if (kids.length < 2 || kids.length > 60) continue;
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i]; const b = kids[j];
      const ca = getComputedStyle(a); const cb = getComputedStyle(b);
      const absA = /absolute|fixed|sticky/.test(ca.position); const absB = /absolute|fixed|sticky/.test(cb.position);
      if (absA || absB) continue;
      if (a.closest('nav,[class*=tabbar],[class*=n-tabs]') !== b.closest('nav,[class*=tabbar],[class*=n-tabs]')) continue;
      if (ca.pointerEvents === 'none' && cb.pointerEvents === 'none') continue;
      const ra = a.getBoundingClientRect(); const rb = b.getBoundingClientRect();
      const ar = inter(ra, rb); if (ar <= 0) continue;
      const m = Math.min(ra.width * ra.height, rb.width * rb.height);
      if (ar / m < 0.12 || ar < 24) continue;
      // 안에 글자·그림·단추가 있는 것만
      const has = (el) => el.matches('img,svg,button,a,input,canvas') || el.querySelector('img,svg,button,a,input,canvas') || (el.innerText || '').trim();
      if (!has(a) || !has(b)) continue;
      const key = `${sel(p)}>${sel(a)}|${sel(b)}`; if (seenO.has(key)) continue; seenO.add(key);
      out.overlaps.push({ parent: sel(p), a: sel(a), at: txt(a), b: sel(b), bt: txt(b), pct: Math.round((ar / m) * 100), area: Math.round(ar), neg: [ca.marginTop, ca.marginLeft, cb.marginTop, cb.marginLeft].some((v) => parseFloat(v) < 0) });
    }
  }
  // 4) 잘림·화면 밖
  const inHScroll = (el) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const c = getComputedStyle(a); if (/(auto|scroll)/.test(c.overflowX) && a.scrollWidth > a.clientWidth + 2) return true; } return false; };
  const seenK = new Set();
  for (const e of textEls) {
    if (e.closest('svg')) continue;
    const cs = getComputedStyle(e);
    const clipX = /(hidden|clip)/.test(cs.overflowX); const clipY = /(hidden|clip)/.test(cs.overflowY);
    if ((clipX && e.scrollWidth > e.clientWidth + 2 && cs.textOverflow !== 'ellipsis') || (clipY && e.scrollHeight > e.clientHeight + 3 && !/-webkit-box/.test(cs.display))) {
      const key = sel(e); if (!seenK.has(key)) { seenK.add(key); out.clipped.push({ el: sel(e), text: txt(e), sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight }); }
    }
    const r = e.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !inHScroll(e)) { const key = `off|${sel(e)}`; if (!seenK.has(key)) { seenK.add(key); out.offscreen.push({ el: sel(e), text: txt(e), left: Math.round(r.left), right: Math.round(r.right), vw }); } }
  }
  // ellipsis 로 잘린 글(정보 손실 후보)
  out.ellipsis = textEls.filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 2).slice(0, 8).map((e) => ({ el: sel(e), text: txt(e) }));
  // 5) 작은 터치 목표
  for (const e of all) {
    if (!e.matches('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=switch]') || !isVis(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.height < 40 || r.width < 40) { const key = `t|${sel(e)}`; if (!seenK.has(key)) { seenK.add(key); out.smallTargets.push({ el: sel(e), text: txt(e) || e.getAttribute('aria-label') || '', w: Math.round(r.width), h: Math.round(r.height) }); } }
  }
  // 6) 글: 영어·개발용·이모지
  const text = document.body.innerText;
  const words = text.match(/[A-Za-z][A-Za-z0-9'._-]{2,}/g) || [];
  out.english = [...new Set(words)].slice(0, 30);
  const dev = text.match(/undefined|\bNaN\b|\bnull\b|\[object|\{\{|\}\}|TODO|lorem|\bdebug\b|\bdev\b|시안|예시 |샘플|테스트 계정|%s|\$\{/gi) || [];
  out.devText = [...new Set(dev)];
  const attrs = [...document.querySelectorAll('[aria-label],[title],[alt],[placeholder]')].filter(isVis).map((e) => e.getAttribute('aria-label') || e.title || e.getAttribute('alt') || e.placeholder || '');
  const attrWords = [...new Set(attrs.join(' ').match(/[A-Za-z][A-Za-z0-9'._-]{2,}/g) || [])].slice(0, 20);
  out.englishAttr = attrWords;
  const emo = (text + attrs.join(' ')).match(/\p{Extended_Pictographic}/gu) || [];
  out.emoji = [...new Set(emo.filter((c) => !/[©®™]/.test(c)))];
  // 7) 깨진 그림
  for (const im of document.images) if (isVis(im) && im.complete && im.naturalWidth === 0) out.brokenImg.push(im.getAttribute('src')?.slice(0, 80) || '');
  // 8) 가로 넘침·빈 화면
  out.docOverflow = document.documentElement.scrollWidth - vw;
  out.textLen = text.trim().length;
  out.hash = location.hash;
  // 내부 스크롤 영역(맨 아래 사진용)
  let best = null; let bestH = 0;
  for (const e of all) { const c = getComputedStyle(e); if (/(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 30 && e.clientHeight > vh * 0.4) { if (e.scrollHeight > bestH) { bestH = e.scrollHeight; best = e; } } }
  out.scroller = best ? { el: sel(best), sh: best.scrollHeight, ch: best.clientHeight } : null;
  out.docScroll = document.documentElement.scrollHeight - vh;
  out.vw = vw;
  return out;
}

const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, hasPassword: false, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const ctx = await browser.newContext({ ...(STATE ? { storageState: STATE } : {}), viewport: { width: vp.width, height: vp.height }, locale: 'ko-KR', hasTouch: vp.touch, isMobile: vp.touch && vp.width < 900 && VP !== 'tab', deviceScaleFactor: 1 });
await ctx.addInitScript(STUB_SR);
await ctx.addInitScript(({ scale, mode }) => {
  try {
    if (!sessionStorage.getItem('qa.init')) { sessionStorage.setItem('qa.init', '1'); }
    const cur = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}');
    cur.prefs = { ...(cur.prefs || {}), size: scale };
    if (mode === 'real') { cur.onboarded = true; cur.onboard = true; }
    localStorage.setItem('liplab.dc1.v1', JSON.stringify(cur));
  } catch { /* */ }
}, { scale: SCALE, mode: MODE });
if (!LIVE) await ctx.route('**/api/**', (route) => {
  const u = route.request().url(); const m = route.request().method();
  const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
  if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
  if (/\/auth\/providers/.test(u)) return j({ devProviderEnabled: false, providers: [{ id: 'kakao', enabled: true }, { id: 'naver', enabled: true }, { id: 'google', enabled: true }] });
  if (m === 'GET') return j({ detail: 'none' }, 404);
  return j({ ok: true });
});
const page = await ctx.newPage();
let logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => logs.push(`pageerror ${String(e).slice(0, 220)}`));
page.on('requestfailed', (r) => { const u = r.url(); if (!/\/api\/|favicon/.test(u)) logs.push(`requestfailed ${u.slice(-80)}`); });
page.on('response', (r) => { const s = r.status(); const u = r.url(); if (s >= 400 && !/\/api\/|favicon/.test(u)) logs.push(`http${s} ${u.slice(-80)}`); if (LIVE && s >= 500 && /\/api\//.test(u)) logs.push(`API ${s} ${u.slice(-70)}`); });

const results = [];
for (let i = 0; i < list.length; i++) {
  const r = list[i];
  logs = [];
  const [p, q = ''] = r.url.split('?');
  const qs = `${MODE === 'exh' ? 'exhibit=1&' : ''}nol=1&clean=1&k=${i}${q ? `&${q}` : ''}`;
  await page.goto(r.direct ? `${BASE}${r.direct}` : `${BASE}/?${qs}#${p}`, { waitUntil: 'load' }).catch(() => {});
  await page.waitForTimeout(r.wait || (LIVE ? 5000 : 1800));
  let info;
  try { info = await page.evaluate(inPage); } catch (e) { info = { error: String(e).slice(0, 200) }; }
  const safe = `${String(i).padStart(2, '0')}-${(r.id || 'X')}${(q ? `-${q}` : '').replace(/[^\w=-]/g, '_')}`;
  if (!NOSHOT) {
    await page.screenshot({ path: path.join(shotDir, `${safe}.png`) }).catch(() => {});
    if (info.scroller || info.docScroll > 30) {
      await page.evaluate(() => { const els = [...document.querySelectorAll('*')].filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 30); els.forEach((e) => { e.scrollTop = e.scrollHeight; }); window.scrollTo(0, document.documentElement.scrollHeight); }).catch(() => {});
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(shotDir, `${safe}-bottom.png`) }).catch(() => {});
      await page.evaluate(() => { document.querySelectorAll('*').forEach((e) => { if (e.scrollTop) e.scrollTop = 0; }); window.scrollTo(0, 0); }).catch(() => {});
      await page.waitForTimeout(150);
    }
  }
  if (info.pixelJobs?.length) {
    try {
      const styleH = await page.addStyleTag({ content: '[data-qa-px]{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}' });
      const buf = (await page.screenshot()).toString('base64');
      const res = await page.evaluate(async ({ b64, jobs }) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
        const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
        return jobs.map((j) => {
          const [x, y, w, h] = j.rect.map(Math.round); if (w < 1 || h < 1) return null;
          const d = cx.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, w), Math.max(1, h)).data;
          const fgc = hx(j.fg); const ls = [];
          for (let k = 0; k < d.length; k += 4) ls.push([d[k], d[k + 1], d[k + 2]]);
          // 글자 색과 배경 색을 일정 비율(알파)로 섞은 실제 글자색
          const rs = ls.map(([r, g, b]) => { const a = j.fgA; const fr = fgc[0] * a + r * (1 - a); const fg = fgc[1] * a + g * (1 - a); const fb = fgc[2] * a + b * (1 - a); const L1 = lum(fr, fg, fb); const L2 = lum(r, g, b); return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); }).sort((p, q) => p - q);
          const p10 = rs[Math.floor(rs.length * 0.1)]; const med = rs[Math.floor(rs.length * 0.5)];
          const m = ls[Math.floor(ls.length / 2)];
          return { ...j, ratio: +p10.toFixed(2), median: +med.toFixed(2), bg: `rgb(${m.join(',')})` };
        }).filter(Boolean);
      }, { b64: buf, jobs: info.pixelJobs });
      await styleH.evaluate((el) => el.remove()).catch(() => {});
      for (const q of res) if (q.median < q.need) info.contrast.push({ el: q.el, text: q.text, ratio: q.median, ratioWorst: q.ratio, need: q.need, fg: q.fg, bg: q.bg, px: q.px, unknownBg: true });
    } catch (e) { info.pixelErr = String(e).slice(0, 120); }
    await page.evaluate(() => document.querySelectorAll('[data-qa-px]').forEach((e) => e.removeAttribute('data-qa-px'))).catch(() => {});
    delete info.pixelJobs;
  }
  const errs = logs.filter((l) => !/navigator.vibrate|net::ERR_ABORTED|Failed to load resource: the server responded with a status of 40[34]|^(?!API )[\s\S]*\/api\//.test(l));
  results.push({ idx: i, id: r.id, path: r.url, title: r.title, file: safe, logs: errs.slice(0, 5), ...info });
  process.stdout.write(`${tag} ${i + 1}/${list.length} ${r.url}\n`);
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'json', `${tag}.json`), JSON.stringify(results, null, 1));
console.log('done', tag, results.length);
