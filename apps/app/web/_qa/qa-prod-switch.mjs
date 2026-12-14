// 운영에서 시험 계정(가입→측정→탈퇴)으로 소리와 진동 스위치 크기를 재고 사진을 찍는다. 비밀번호는 출력하지 않는다.
// 사용: node web/_qa/qa-prod-switch.mjs 사진폴더 [주소=https://liplab.app]
import { chromium } from 'playwright';
import crypto from 'node:crypto';
const out = process.argv[2]; const BASE = process.argv[3] || 'https://liplab.app';
const rnd = crypto.randomBytes(5).toString('hex');
const email = `qa-switch-${rnd}@example.com`; const pw = `Qa-${crypto.randomBytes(9).toString('base64url')}9!`;
const browser = await chromium.launch({ args: ['--mute-audio'] });
const result = { steps: [] }; const log = (s) => { result.steps.push(s); console.log(s); };
for (const vp of [{ n: 'phone', w: 390, h: 844, t: true }, { n: 'pc', w: 1440, h: 900, t: false }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, hasTouch: vp.t, locale: 'ko-KR' });
  const page = await ctx.newPage();
  const snap = () => page.evaluate(() => [...document.querySelectorAll('[role=switch]')].map((e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); let w = r.width, h = r.height; if (c.backgroundClip === 'content-box') { w -= parseFloat(c.paddingLeft) + parseFloat(c.paddingRight); h -= parseFloat(c.paddingTop) + parseFloat(c.paddingBottom); } return { name: e.getAttribute('aria-label'), on: e.getAttribute('aria-checked'), box: `${r.width}x${r.height}`, paint: `${w}x${h}` }; }));
  // 가입(폰에서만 한 번), 그 뒤엔 같은 계정으로 로그인
  await page.goto(`${BASE}/#/auth/email${vp.n === 'phone' ? '?mode=signup' : ''}`, { waitUntil: 'load' }); await page.waitForTimeout(2500);
  if (vp.n === 'phone') {
    await page.fill('#au-name', '검수'); await page.fill('#au-email', email); await page.fill('#au-pw', pw);
    await page.locator('.nf-agree__label').first().click();
    await page.locator('#au-form button[type=submit]').first().click(); await page.waitForTimeout(4000);
    log(`${vp.n}: 가입 뒤 ${await page.evaluate(() => location.hash)}`);
  } else {
    await page.fill('#au-email', email); await page.fill('#au-pw', pw); await page.locator('#au-form button[type=submit]').first().click(); await page.waitForTimeout(4000);
    log(`${vp.n}: 로그인 뒤 ${await page.evaluate(() => location.hash)}`);
  }
  await page.goto(`${BASE}/#/settings/accessibility`, { waitUntil: 'load' }); await page.waitForTimeout(2500);
  const n = await page.locator('[role=switch]').count(); log(`${vp.n}: 스위치 ${n}개 (${await page.evaluate(() => location.hash)})`);
  const before = await snap(); await page.screenshot({ path: `${out}/${vp.n}-1-before.png` });
  let bad = 0;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 2; k++) { // 꺼짐→켜짐→꺼짐
      const sw = page.locator('[role=switch]').nth(i); const bx = await sw.boundingBox(); if (!bx) break;
      await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await page.mouse.down(); await page.waitForTimeout(250);
      const during = await snap(); if (i === 2 && k === 0) await page.screenshot({ path: `${out}/${vp.n}-2-during.png` });
      await page.mouse.up(); await page.waitForTimeout(700);
      const after = await snap(); if (i === 2 && k === 0) await page.screenshot({ path: `${out}/${vp.n}-3-after.png` });
      for (const [lab, s] of [['누르는 중', during], ['누른 뒤', after]]) s.forEach((x, j) => { if (x.box !== before[j].box || x.paint !== before[j].paint) { bad++; log(`  변함 ${vp.n} [${x.name}] ${lab}: 박스 ${before[j].box}→${x.box} 트랙 ${before[j].paint}→${x.paint}`); } });
    }
  }
  log(`${vp.n}: 크기가 달라진 것 ${bad}건 / 스위치 ${n}개 x 2번 / 처음 크기 ${[...new Set(before.map((x) => x.paint))].join(',')}`);
  if (vp.n === 'pc') {
    // 탈퇴
    await page.goto(`${BASE}/#/settings/account`, { waitUntil: 'load' }); await page.waitForTimeout(2500);
    await page.locator('[data-do=leave]').click(); await page.waitForTimeout(600);
    await page.fill('#s6-re', pw); await page.locator('.n-win button:has-text("탈퇴하기")').last().click(); await page.waitForTimeout(3000);
    log(`pc: 탈퇴 뒤 화면 글: ${(await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 90)}`);
  }
  await ctx.close();
}
await browser.close();
