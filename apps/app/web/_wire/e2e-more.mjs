// 추이(R2)·보고서(R4)·함께 카드 링크·마주 보고 글로·말하기 기록 반영 시험
// 사용: node e2e-more.mjs <wav> <outPrefix> [width=1440]
import { chromium } from 'playwright';
import { devLogin, HIDE_HOWTO } from './lib.mjs';
const [, , wav, outPrefix = 'mo', widthArg = '1440'] = process.argv;
const width = Number(widthArg);
const BASE = process.env.WIRE_BASE || 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const log = (k, v) => console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`.slice(0, 520));
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] });
const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await ctx.newPage();
page.on('pageerror', (e) => log('PAGEERROR', e.message.slice(0, 200)));
await page.addInitScript(HIDE_HOWTO);
await page.goto(`${BASE}?clean=1`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
log('login', await devLogin(page, `wire-more-${Date.now().toString(36)}`));
const go = async (h, ms = 1800) => { if (await page.evaluate((h) => location.hash === h, h)) { await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForTimeout(500); } await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(ms); };
const text = async (sel = '#view') => (await page.locator(sel).innerText().catch(() => '')).replace(/\s+/g, ' ');

// 1) 말하기 한 문장 → 기록(말하기 연습 지도·목소리 변화)
await go('#/practice/speak');
const mic = page.locator(width >= 1024 ? '#btn-speak-mic-pc' : '#btn-speak-mic-m');
await mic.click(); await page.waitForTimeout(3300); await mic.click();
await page.waitForSelector('#speak-result .wire-result:not(:has(.wire-spin))', { timeout: 90000 }).catch(() => log('speak', 'timeout'));
await page.waitForTimeout(600);
log('말하기 결과', (await text('#speak-result')).slice(0, 80));
await go('#/records/trends');
log('추이 본문', (await text()).slice(0, 600));
await page.screenshot({ path: `${outPrefix}-trends.png`, fullPage: true });
await go('#/records');
log('기록(말하기 연습 지도 탭)', (await text()).slice(0, 160));

// 2) 힘듦 평정 후 추이
await go('#/practice/complete?from=speak');
await page.locator('.p8-effort-btn[data-effort="4"]').click().catch(() => log('effort', '못 찾음'));
await page.waitForTimeout(500);
await go('#/records/trends');
log('추이(평정 뒤)', (await text()).slice(0, 220));

// 3) 보고서: 저장
await go('#/records/report');
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.click('#r4-pdf')]);
log('보고서 다운로드', dl ? dl.suggestedFilename() : '없음');
await page.screenshot({ path: `${outPrefix}-report.png`, fullPage: true });

// 4) 함께 카드 링크 → 새 탭에서 열기
await go('#/cards/together');
await page.click('#c4-link');
await page.waitForTimeout(800);
const link = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
log('복사된 링크 길이', link.length);
if (link) {
  const p2 = await ctx.newPage();
  await p2.addInitScript(HIDE_HOWTO);
  await p2.goto(link);
  await p2.waitForTimeout(2500);
  log('받는 사람 화면', (await p2.locator('#view').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 260));
  await p2.screenshot({ path: `${outPrefix}-card-view.png` });
  await p2.close();
}

// 5) 마주 보고 글로: 받아 적기 지원 여부
await go('#/cards/across');
log('받아 적기', await page.evaluate(() => { const d = document.getElementById('c3-dict'); return d ? { disabled: d.disabled, foot: document.getElementById('c3-foot')?.textContent } : 'none'; }));
await browser.close();
