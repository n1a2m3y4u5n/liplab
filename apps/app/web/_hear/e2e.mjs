import { chromium } from 'playwright';
import { devLogin, HIDE_HOWTO } from '../_wire/lib.mjs';
const BASE = process.env.WIRE_BASE || 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const who = `hear-${Date.now().toString(36)}`;
const out = []; const log = (k, v) => { out.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); console.log(out.at(-1)); };
const browser = await chromium.launch();
async function mk(width, url = `${BASE}?clean=1`) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  const page = await ctx.newPage();
  const writes = [];
  page.on('request', (r) => { if (/\/api\/v1\/(consents|learners\/[^/]+\/(hearing-profile|sound-checks))/.test(r.url()) && r.method() !== 'GET') writes.push(r.method() + ' ' + r.url().split('/api/v1')[1]); });
  page.on('pageerror', (e) => log('PAGEERROR', e.message.slice(0, 200)));
  await page.addInitScript(HIDE_HOWTO);
  await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2500);
  return { ctx, page, writes };
}
const go = async (p, h, ms = 1800) => { await p.evaluate((h) => { location.hash = h; }, h); await p.waitForTimeout(ms); };
const profile = (p) => p.evaluate(async () => { const l = await (await fetch('/api/v1/learners', { credentials: 'same-origin' })).json(); const id = (l.find((x) => x.kind === 'self') || l[0]).id; return (await fetch(`/api/v1/learners/${id}/hearing-profile`, { credentials: 'same-origin' })).json(); });

// A) 동의 → 입력 → 서버 확인 (1512)
const A = await mk(1512);
log('login', await devLogin(A.page, who));
await go(A.page, '#/onboarding/audiogram');
await A.page.screenshot({ path: '_hear/a1-1512-before.png' });
// 동의 전에는 서버에 아무것도 안 감
await A.page.locator('[data-hz="1000"] [data-d="1"]').first().click({ force: true }).catch(() => {});
log('동의 전 쓰기', A.writes);
await A.page.locator('label:has(input[name="consent"])').click();
await A.page.waitForTimeout(1500);
for (let i = 0; i < 3; i++) { await A.page.locator('[data-hz="1000"] [data-d="1"]').click(); await A.page.waitForTimeout(150); }
await A.page.locator('[data-hz="2000"] [data-d="1"]').click();
await A.page.waitForTimeout(2500);
await A.page.screenshot({ path: '_hear/a2-1512-input.png' });
const pr = await profile(A.page);
log('서버 healthConsent', pr.healthConsent); log('서버 audiogram', pr.audiogram);
log('동의 후 쓰기', A.writes);
// B) 새 문맥 로그인 → 불러옴
const B = await mk(390);
log('login2', await devLogin(B.page, who));
await go(B.page, '#/onboarding/audiogram', 2500);
await B.page.screenshot({ path: '_hear/b1-390-pulled.png' });
log('새 기기 1000Hz', await B.page.locator('[data-hz="1000"] .dc1-hz__val').innerText().catch(() => 'none'));
log('새 기기 체크박스', await B.page.locator('input[name="consent"]').isChecked().catch(() => 'none'));
// C) 지우기
await go(B.page, '#/settings/account', 2500);
await B.page.screenshot({ path: '_hear/c1-390-account.png', fullPage: true });
await B.page.locator('#s6-hear-del').click();
await B.page.waitForTimeout(500);
await B.page.screenshot({ path: '_hear/c2-390-delmodal.png' });
await B.page.locator('.modal button:has-text("서버에서 지우기"), [role=dialog] button:has-text("서버에서 지우기")').last().click();
await B.page.waitForTimeout(2000);
const pr2 = await profile(B.page);
log('지운 뒤 서버', { consent: pr2.healthConsent, audiogram: pr2.audiogram, device: pr2.device });
// D) 동의 안 함 → 서버로 안 감
const D = await mk(390);
log('login3', await devLogin(D.page, who + 'd'));
await go(D.page, '#/onboarding/audiogram');
await D.page.locator('[data-hz="1000"] [data-d="1"]').click({ force: true }).catch(() => {});
await D.page.waitForTimeout(1500);
log('동의 안 함 쓰기', D.writes);
// E) 전시 모드
const E = await mk(1512, `${BASE}?clean=1&exhibit=1`);
await go(E.page, '#/onboarding/audiogram', 2500);
await E.page.screenshot({ path: '_hear/e1-1512-exhibit.png' });
const lab = await E.page.locator('input[name="consent"]').evaluate((el) => el.closest('label')?.innerText || '').catch(() => '?');
log('전시 동의 문구', lab);
await E.page.locator('label:has(input[name="consent"])').click().catch(() => {});
await E.page.waitForTimeout(800);
for (let i = 0; i < 2; i++) await E.page.locator('[data-hz="1000"] [data-d="1"]').click().catch(() => {});
await E.page.waitForTimeout(2000);
log('전시 쓰기', E.writes);
await browser.close();
import('node:fs').then((fs) => fs.writeFileSync('_hear/e2e.log', out.join('\n')));
