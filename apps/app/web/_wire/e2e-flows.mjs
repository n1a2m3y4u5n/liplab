// 연습 → 기록 반영 · 카드 저장 · 문의 · 설정 흐름 시험 (로그인한 상태)
// 사용: node e2e-flows.mjs <outPrefix> [width=1440]
import { chromium } from 'playwright';
import { devLogin } from './lib.mjs';
const [, , outPrefix = 'fl', widthArg = '1440'] = process.argv;
const width = Number(widthArg);
const BASE = process.env.WIRE_BASE || 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
const page = await ctx.newPage();
const out = [];
const log = (k, v) => out.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
page.on('pageerror', (e) => log('PAGEERROR', e.message.slice(0, 200)));
await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#howto-root,.howto-scrim,.hwc-root{display:none !important}'; document.head.appendChild(st); }); });
await page.goto(`${BASE}?clean=1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
log('login', await devLogin(page, `wire-flow-${Date.now().toString(36)}`));
const go = async (h, ms = 1800) => { await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(ms); };
const text = async (sel = '#view') => (await page.locator(sel).innerText().catch(() => '')).replace(/\s+/g, ' ');

// 0) 연습 전 기록
await go('#/records');
const before = await text();
log('기록(전)', before.slice(0, 420));
await page.screenshot({ path: `${outPrefix}-rec-before.png`, fullPage: true });
await go('#/today');
log('오늘(전)', (await text()).slice(0, 300));

// 1) 듣기 5문제 — 첫 문제는 일부러 틀림
await go('#/practice/listen');
const picks = [];
for (let i = 0; i < 14; i++) {
  if ((await page.evaluate(() => location.hash)).includes('complete')) break;
  const tiles = page.locator('.opt');
  await tiles.first().waitFor({ timeout: 8000 });
  const opts = await tiles.evaluateAll((els) => els.map((e) => e.dataset.opt));
  const idx = i === 0 ? 1 : 0; // 첫 문제는 두 번째 보기(틀림 가능성), 이후 첫 보기
  picks.push(opts[idx]);
  await tiles.nth(idx).click();
  await page.waitForTimeout(1800);
}
log('고른 보기', picks);
await page.waitForTimeout(1200);
log('완료화면', location_hash(await page.evaluate(() => location.hash)));
function location_hash(h) { return h; }
log('완료 본문', (await text()).slice(0, 360));
await page.screenshot({ path: `${outPrefix}-complete.png`, fullPage: true });

// 2) 기록 반영
await go('#/records');
const after = await text();
log('기록(후)', after.slice(0, 420));
await page.screenshot({ path: `${outPrefix}-rec-after.png`, fullPage: true });
await go('#/today');
log('오늘(후)', (await text()).slice(0, 300));
await go('#/records/hard-words');
log('어려운 말', (await text()).slice(0, 200));
await go('#/records/sound-map?type=listen');
await page.screenshot({ path: `${outPrefix}-soundmap.png`, fullPage: true });

// 3) 저장된 기록 + 서버
log('LS learn', await page.evaluate(() => { const r = JSON.parse(localStorage.getItem('liplab.r5.learn.v1') || 'null'); return r ? { events: r.events.length, sessions: r.sessions.map((s) => ({ k: s.kind, c: s.count, w: s.wrong, synced: s.synced })) } : null; }));
log('서버 연습기록', await page.evaluate(async () => {
  const L = await (await fetch('/api/v1/learners', { credentials: 'same-origin' })).json();
  const id = L[0]?.id; if (!id) return 'no learner';
  const r = await fetch(`/api/v1/learners/${id}/practice-log`, { credentials: 'same-origin' });
  const j = await r.json();
  return { status: r.status, n: (j.items || j.sessions || []).length, keys: Object.keys(j) };
}));

// 4) 새로고침 뒤에도 남는지
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await go('#/records');
log('새로고침 뒤 기록', (await text()).slice(0, 300) === before.slice(0, 300) ? '처음과 같음(반영 안 됨)' : '연습이 남아 있음');

console.log(out.join('\n'));
await browser.close();
