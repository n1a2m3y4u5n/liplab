// 마이크 거절·마이크 없음 안내, 입 거울(카메라) 시험, 알림 권한 시험
// 사용: node e2e-deny.mjs <outPrefix> [width=1440]
import { chromium } from 'playwright';
import { devLogin, HIDE_HOWTO } from './lib.mjs';
const [, , outPrefix = 'dn', widthArg = '1440'] = process.argv;
const width = Number(widthArg);
const BASE = process.env.WIRE_BASE || 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const log = (k, v) => console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`.slice(0, 420));
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const DENY = () => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); };
const NODEV = () => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Requested device not found', 'NotFoundError')); };
async function open(perms, init) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, permissions: perms });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log('PAGEERROR', e.message.slice(0, 200)));
  await page.addInitScript(HIDE_HOWTO);
  if (init) await page.addInitScript(init);
  await page.goto(`${BASE}?clean=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await devLogin(page, `wire-deny-${Date.now().toString(36)}`);
  return { ctx, page };
}
// 1) 마이크 거절: 장치는 있으나 허용 안 됨
{
  const { ctx, page } = await open([], DENY);
  await page.evaluate(() => { location.hash = '#/practice/speak'; });
  await page.waitForTimeout(2000);
  await page.locator(width >= 1024 ? '#btn-speak-mic-pc' : '#btn-speak-mic-m').click();
  await page.waitForTimeout(1500);
  log('마이크 거절 화면', (await page.locator('#view').innerText()).replace(/\s+/g, ' ').slice(0, 260));
  await page.screenshot({ path: `${outPrefix}-mic-denied.png` });
  await ctx.close();
}
// 1b) 마이크 없음
{
  const { ctx, page } = await open([], NODEV);
  await page.evaluate(() => { location.hash = '#/practice/speak'; });
  await page.waitForTimeout(2000);
  await page.locator(width >= 1024 ? '#btn-speak-mic-pc' : '#btn-speak-mic-m').click();
  await page.waitForTimeout(1500);
  log('마이크 없음 화면', (await page.locator('#view').innerText()).replace(/\s+/g, ' ').slice(0, 200));
  await page.screenshot({ path: `${outPrefix}-mic-none.png` });
  await ctx.close();
}
// 2) 입 거울: 카메라 허용(가짜 카메라)
{
  const { ctx, page } = await open(['camera']);
  await page.evaluate(() => { location.hash = '#/practice/speak?mirror=1'; });
  await page.waitForTimeout(2500);
  await page.click('#btn-vset-mirror').catch(() => log('거울 단추', '못 찾음'));
  await page.waitForTimeout(2500);
  log('입 거울(허용)', (await page.locator('#wire-mirror-msg').innerText().catch(() => '없음')));
  log('영상 크기', await page.evaluate(() => { const v = document.getElementById('wire-mirror-video'); return v ? [v.videoWidth, v.videoHeight] : null; }));
  await page.screenshot({ path: `${outPrefix}-mirror-ok.png` });
  await ctx.close();
}
// 3) 입 거울: 카메라 거절
{
  const { ctx, page } = await open([], DENY);
  await page.evaluate(() => { location.hash = '#/practice/speak?mirror=1'; });
  await page.waitForTimeout(2500);
  await page.click('#btn-vset-mirror').catch(() => {});
  await page.waitForTimeout(2000);
  log('입 거울(거절)', (await page.locator('#wire-mirror-msg').innerText().catch(() => '없음')));
  await page.screenshot({ path: `${outPrefix}-mirror-denied.png` });
  await ctx.close();
}
// 4) 알림: 권한 허용 후 시간 켜기 → 하루 한 번 알림이 실제로 뜨는지
{
  const { ctx, page } = await open(['notifications']);
  await page.addInitScript(() => { window.__notes = []; const N = window.Notification; window.Notification = function (t, o) { window.__notes.push([t, o?.body]); return { close() {}, onclick: null }; }; window.Notification.permission = 'granted'; window.Notification.requestPermission = async () => 'granted'; });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { localStorage.setItem('liplab.notify.time', '오전 9시'); localStorage.removeItem('liplab.notify.shown'); location.hash = '#/settings'; });
  await page.waitForTimeout(6000);
  log('알림 표시 기록', await page.evaluate(() => window.__notes));
  await ctx.close();
}
await browser.close();
