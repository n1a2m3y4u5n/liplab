// QA: 스위치(켜고 끄는 슬라이드)를 누르기 전·누르는 중·누른 뒤에 크기가 1px도 안 변하는지 잰다(모든 경로, 모든 스위치, 폰·PC).
// 사용: node web/_qa/qa-switch.mjs [--base 주소] [--vp phone|pc|both] [--scale 100|200] [--only id,..]   (실패하면 종료 코드 1)
// 재는 것: 스위치 자신 + 같은 화면의 모든 스위치·단추·줄(.ns-switchrow) 의 getBoundingClientRect (너비·높이). 위치가 아니라 크기만 본다.
import fs from 'node:fs';
import { chromium } from 'playwright';
// Playwright 헤드리스 Chromium(159.0.8154.6)은 SpeechRecognition.available({processLocally}) 를 부르면 탭이 죽는다(실제 Chrome 158·Edge 159 는 정상). 도구에서만 막는다.
const STUB_SR = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:4173');
const VPS = arg('vp', 'both') === 'both' ? ['phone', 'tab', 'pc'] : [arg('vp', 'both')];
const SCALE = arg('scale', '100');
const ONLY = arg('only', '');
const SIZE = { phone: { width: 390, height: 844, touch: true }, tab: { width: 834, height: 1194, touch: true }, pc: { width: 1440, height: 900, touch: false } };
const src = fs.readFileSync(new URL('../routes.js', import.meta.url), 'utf8');
let routes = [...src.matchAll(/id: '([^']+)', path: '([^']+)'/g)].map((m) => ({ id: m[1], url: m[2].replace(':id', '1') }));
routes.push({ id: 'S6-terms', url: '/settings/account?view=terms' });
if (ONLY) { const s = new Set(ONLY.split(',')); routes = routes.filter((r) => s.has(r.id)); }

const SW = '[role="switch"], .n-switch, .switch, input[type="checkbox"].switch__input';
// 화면 안의 크기 목록: 스위치·단추·스위치 줄
const snap = () => {
  const out = [];
  const pick = (el, tag) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); out.push({ tag, key: `${tag}:${(el.id || el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 14)}`, w: +r.width.toFixed(2), h: +r.height.toFixed(2), pad: cs.padding, bw: cs.borderWidth, fs: cs.fontSize }); };
  document.querySelectorAll('[role="switch"], .n-switch, .switch').forEach((e) => pick(e, 'switch'));
  document.querySelectorAll('.ns-switchrow, .n-switchrow, .switch-row, .ns-tile').forEach((e) => pick(e, 'row'));
  document.querySelectorAll('button:not([role="switch"]), a.n-btn').forEach((e) => { if (e.getBoundingClientRect().width) pick(e, 'btn'); });
  // 눈에 보이는 트랙 크기: background-clip 이 content-box 면 안쪽 여백을 뺀다(shorthand 가 clip 을 되돌려 켜짐 때만 커지던 버그를 잡는다)
  document.querySelectorAll('[role="switch"], .n-switch').forEach((e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); let w = r.width; let h = r.height; const pad = (k) => parseFloat(c[k]) || 0; const bd = (k) => parseFloat(c[k]) || 0;
    if (c.backgroundClip === 'content-box') { w -= pad('paddingLeft') + pad('paddingRight') + bd('borderLeftWidth') + bd('borderRightWidth'); h -= pad('paddingTop') + pad('paddingBottom') + bd('borderTopWidth') + bd('borderBottomWidth'); } else if (c.backgroundClip === 'padding-box') { w -= bd('borderLeftWidth') + bd('borderRightWidth'); h -= bd('borderTopWidth') + bd('borderBottomWidth'); }
    out.push({ tag: 'paint', key: `paint:${(e.id || e.getAttribute('aria-label') || '').slice(0, 14)}`, w: +w.toFixed(2), h: +h.toFixed(2), pad: '', bw: '', fs: '' }); });
  // 켜진 칸의 점(::after) 크기·모양
  document.querySelectorAll('[role="switch"], .n-switch').forEach((e) => { const a = getComputedStyle(e, '::after'); out.push({ tag: 'knob', key: `knob:${(e.id || e.getAttribute('aria-label') || '').slice(0, 14)}`, w: parseFloat(a.width), h: parseFloat(a.height), pad: a.transform, bw: a.borderRadius, fs: '' }); });
  return out;
};
const diff = (a, b, label) => {
  // 같은 이름(key)끼리 짝지어 비교한다. 창이 열리거나 목록이 바뀌어 요소 수가 달라지는 것은 크기 변화가 아니다.
  const bad = [];
  const seen = new Map(); const keyOf = (x) => { const k = `${x.tag}|${x.key}`; const n = (seen.get(k) || 0) + 1; seen.set(k, n); return `${k}#${n}`; };
  const map = new Map(); seen.clear(); for (const x of b) map.set(keyOf(x), x);
  seen.clear();
  for (const x of a) {
    const y = map.get(keyOf(x)); if (!y) continue;
    if (Math.abs(x.w - y.w) > 0.5 || Math.abs(x.h - y.h) > 0.5 || (x.tag === 'knob' && x.bw !== y.bw)) bad.push(`${label}: ${x.tag} ${x.key} ${x.w}x${x.h}→${y.w}x${y.h}`);
  }
  return bad;
};

const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--mute-audio'] });
let total = 0; let fails = 0; const report = [];
for (const vpName of VPS) {
  const vp = SIZE[vpName];
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: 'ko-KR', hasTouch: vp.touch });
  await ctx.addInitScript(STUB_SR);
await ctx.addInitScript((scale) => { try { const c = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); c.prefs = { ...(c.prefs || {}), size: scale }; localStorage.setItem('liplab.dc1.v1', JSON.stringify(c)); } catch { /* */ } }, SCALE);
  await ctx.route('**/api/**', (r) => { const u = r.request().url(); const j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) }); if (/\/auth\/(session|demo)/.test(u)) return j(SESSION); return r.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true }); });
  const page = await ctx.newPage();
  for (const r of routes) {
    const [p, q = ''] = r.url.split('?');
    await page.goto(`${BASE}/?nol=1&clean=1&k=${Math.random().toString(36).slice(2, 6)}${q ? `&${q}` : ''}#${p}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(1300);
    const count = await page.locator(SW).count();
    for (let i = 0; i < count; i++) {
      const sw = page.locator(SW).nth(i);
      if (!(await sw.isVisible().catch(() => false))) continue;
      await sw.scrollIntoViewIfNeeded().catch(() => {});
      const box = await sw.boundingBox(); if (!box) continue;
      const name = await sw.evaluate((e) => (e.id || e.getAttribute('aria-label') || e.closest('label')?.textContent || e.className || '').toString().trim().slice(0, 18));
      // 눌러도 되는지: 스위치 말고 다른 곳으로 이동시키는 것이면 건너뜀
      const before = await page.evaluate(snap);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(80);
      const hover = await page.evaluate(snap);
      await page.mouse.down();
      await page.waitForTimeout(260);
      const during = await page.evaluate(snap);
      await page.mouse.up();
      await page.waitForTimeout(700);
      const after = await page.evaluate(snap);
      // 한 번 더(꺼짐↔켜짐 양쪽)
      const box2 = await page.locator(SW).nth(i).boundingBox().catch(() => null);
      let after2 = after; let during2 = during;
      if (box2) { await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2); await page.mouse.down(); await page.waitForTimeout(260); during2 = await page.evaluate(snap); await page.mouse.up(); await page.waitForTimeout(700); after2 = await page.evaluate(snap); }
      const bad = [...diff(before, hover, '마우스 올림'), ...diff(before, during, '누르는 중'), ...diff(before, after, '누른 뒤'), ...diff(before, during2, '다시 누르는 중'), ...diff(before, after2, '다시 누른 뒤')];
      total++;
      if (bad.length) { fails++; report.push(`${vpName} ${SCALE}% ${r.id} [${name}] ${[...new Set(bad)].slice(0, 6).join(' | ')}`); }
      if (!(page.url().includes(`#${p}`))) { await page.goto(`${BASE}/?nol=1&clean=1&k=${Math.random().toString(36).slice(2, 6)}${q ? `&${q}` : ''}#${p}`, { waitUntil: 'load' }).catch(() => {}); await page.waitForTimeout(900); }
    }
  }
  await ctx.close();
}
await browser.close();
console.log(`스위치 ${total}번 검사 · 크기가 달라진 것 ${fails}`);
for (const l of report) console.log(l);
process.exit(fails ? 1 : 0);
