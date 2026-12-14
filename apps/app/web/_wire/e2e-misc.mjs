// 숙제 연결(2계정) · 문의 · 카드 저장 · 접근성 설정 · 독화 · 복습 시험
// 사용: node e2e-misc.mjs <outPrefix> [width=1440]
import { chromium } from 'playwright';
import { devLogin, HIDE_HOWTO } from './lib.mjs';
import { writeFileSync } from 'node:fs';
const [, , outPrefix = 'ms', widthArg = '1440'] = process.argv;
const width = Number(widthArg);
const BASE = process.env.WIRE_BASE || 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';

const browser = await chromium.launch();
const out = [];
const log = (k, v) => { const line = `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`; out.push(line); console.log(line.slice(0, 400)); };

async function mk(name) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log(`PAGEERROR(${name})`, e.message.slice(0, 200)));
  await page.addInitScript(HIDE_HOWTO);
  await page.goto(`${BASE}?clean=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2200);
  log(`login ${name}`, await devLogin(page, `wire-${name}-${Date.now().toString(36)}`));
  const go = async (h, ms = 1800) => { if (await page.evaluate((h) => location.hash === h, h)) { await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForTimeout(500); } await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(ms); };
  const text = async (sel = '#view') => (await page.locator(sel).innerText().catch(() => '')).replace(/\s+/g, ' ');
  return { ctx, page, go, text };
}

/* ── 1) 선생님 연결과 숙제 ── */
const L = await mk('learner');
const T = await mk('teacher');
await L.go('#/settings/homework');
log('S4 처음', (await L.text()).slice(0, 200));
await L.page.click('#s4-make');
await L.page.waitForTimeout(1500);
const code = (await L.page.locator('#s4-code-val').innerText().catch(() => '')).trim();
log('코드 길이', code.length);
await L.page.screenshot({ path: `${outPrefix}-s4-code.png`, fullPage: true });
const redeem = await T.page.evaluate(async (code) => {
  const s = window.liplabAuth.getCachedSession();
  const r = await fetch('/api/v1/shared/redeem', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'X-CSRF-Token': s.csrfToken }, body: JSON.stringify({ code, name: '김선생' }) });
  return { status: r.status, body: (await r.text()).slice(0, 120) };
}, code);
log('선생님 코드 입력', redeem);
await L.go('#/settings/homework');
log('승인 대기 표시', (await L.text()).includes('김선생'));
await L.page.screenshot({ path: `${outPrefix}-s4-pending.png`, fullPage: true });
await L.page.click('[data-lk="approve"]');
await L.page.waitForTimeout(1500);
log('승인 뒤', (await L.text()).includes('연결된 사람'));
const hw = await T.page.evaluate(async () => {
  const s = window.liplabAuth.getCachedSession();
  const h = { 'content-type': 'application/json', 'X-CSRF-Token': s.csrfToken };
  const links = await (await fetch('/api/v1/shared', { credentials: 'same-origin' })).json();
  const lid = links[0]?.learnerId;
  if (!lid) return { err: 'no learner id', links };
  const due = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
  const r = await fetch(`/api/v1/shared/${lid}/homework`, { method: 'POST', credentials: 'same-origin', headers: h, body: JSON.stringify({ target: 'L3', focus: 'ㅅ·ㅈ', perWeek: 3, dueOn: due, note: '천천히 들어 보세요' }) });
  return { status: r.status };
});
log('선생님 숙제 내기', hw);
await L.go('#/settings/homework');
log('숙제 표시', (await L.text()).slice(0, 260));
await L.page.screenshot({ path: `${outPrefix}-s4-homework.png`, fullPage: true });
await L.page.click('[data-act="no"]');
await L.page.waitForTimeout(1200);
log('하지 않기로 함 표시', (await L.text()).includes('하지 않기로 함'));
await T.ctx.close();

/* ── 2) 독화 · 복습 ── */
async function runQuiz(hash, maxQ, kind) {
  await L.go(hash);
  const picks = [];
  for (let i = 0; i < maxQ; i++) {
    if ((await L.page.evaluate(() => location.hash)).includes('complete')) break;
    const tiles = L.page.locator('.opt');
    await L.page.waitForFunction(() => location.hash.includes('complete') || document.querySelector('.opt:not([disabled])'), null, { timeout: 8000 }).catch(() => {});
    if ((await L.page.evaluate(() => location.hash)).includes('complete')) break;
    const n = await tiles.count();
    if (!n) break;
    const idx = i % 3 === 0 ? 1 : 0;
    picks.push(await tiles.nth(Math.min(idx, n - 1)).getAttribute('data-opt'));
    await tiles.nth(Math.min(idx, n - 1)).click({ timeout: 8000 }).catch(() => {});
    await L.page.waitForTimeout(1900);
  }
  await L.page.waitForTimeout(800);
  log(`${kind} 풀이`, { solved: picks.length, endHash: await L.page.evaluate(() => location.hash) });
  log(`${kind} 완료 본문`, (await L.text()).slice(0, 220));
}
await runQuiz('#/practice/lipread', 10, '독화');
await L.page.screenshot({ path: `${outPrefix}-lip-complete.png`, fullPage: true });
await runQuiz('#/practice/review', 8, '복습');
await L.go('#/records');
log('기록 지난 연습', (await L.text()).match(/지난 연습.*?헷갈린/)?.[0]?.slice(0, 220));

/* ── 3) 문의 ── */
await L.go('#/help/contact');
await L.page.fill('input[name="email"]', 'wire-ticket@example.com');
await L.page.fill('input[name="title"]', '소리가 작게 들려요');
await L.page.fill('textarea[name="body"]', '말하기 연습에서 본보기 소리가 작아요. 확인 부탁드려요.');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
writeFileSync(`${outPrefix}-tiny.png`, png);
await L.page.setInputFiles('#cs-file-input', `${outPrefix}-tiny.png`);
await L.page.waitForTimeout(1500);
log('첨부 표시', (await L.page.locator('#cs-att-count').innerText()));
await L.page.click('#cs-submit');
await L.page.waitForTimeout(3000);
log('문의 뒤 화면', { hash: await L.page.evaluate(() => location.hash), text: (await L.text()).slice(0, 160) });
await L.page.screenshot({ path: `${outPrefix}-ticket-done.png`, fullPage: true });
await L.go('#/help/inquiries');
log('내 문의 목록', (await L.text()).slice(0, 200));

/* ── 4) 카드 추가 → 새로고침 뒤에도 ── */
await L.go('#/cards/edit');
await L.page.click('#c2-add');
await L.page.waitForTimeout(600);
await L.page.locator('.sheet textarea, [role="dialog"] textarea, textarea').last().fill('왼쪽 귀로 말씀해 주세요');
await L.page.getByRole('button', { name: /저장|추가|확인/ }).last().click().catch(() => log('저장 단추', '못 찾음'));
await L.page.waitForTimeout(800);
await L.go('#/cards'); // 화면 이동 때 저장됨
await L.page.reload({ waitUntil: 'domcontentloaded' });
await L.page.waitForTimeout(2200);
await L.go('#/cards/edit');
log('카드 새로고침 뒤', (await L.text()).includes('왼쪽 귀로 말씀해 주세요'));

/* ── 5) 접근성 설정 → 새로고침 뒤에도 ── */
await L.go('#/settings/accessibility');
const before = await L.page.evaluate(() => JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'));
const sw = L.page.locator('input[type="checkbox"]').first();
await sw.evaluate((el) => el.click());
await L.page.waitForTimeout(600);
const after = await L.page.evaluate(() => JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'));
log('설정 저장', { before, after });

console.log(out.join('\n'));
await browser.close();
