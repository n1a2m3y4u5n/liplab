// 운영 시험 계정: 가입해서 로그인 상태 저장(storageState)을 만든다 / 끝나면 탈퇴한다. 비밀번호는 저장 파일 안에만 두고 출력하지 않는다.
// 사용: node qa-live-account.mjs create 폴더 | node qa-live-account.mjs delete 폴더   (폴더 안 state.json·cred.json)
import { chromium } from 'playwright';
import crypto from 'node:crypto';
import fs from 'node:fs';
const [,, cmd, dir, base = 'https://liplab.app'] = process.argv;
const STUB = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
const b = await chromium.launch({ args: ['--mute-audio'] });
if (cmd === 'create') {
  const rnd = crypto.randomBytes(5).toString('hex');
  const cred = { email: `qa-live-${rnd}@example.com`, pw: `Qa-${crypto.randomBytes(9).toString('base64url')}9!` };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' }); await ctx.addInitScript(STUB);
  const p = await ctx.newPage();
  await p.goto(`${base}/#/auth/email?mode=signup`, { waitUntil: 'load' }); await p.waitForTimeout(2500);
  await p.fill('#au-name', '검수'); await p.fill('#au-email', cred.email); await p.fill('#au-pw', cred.pw);
  await p.locator('.nf-agree__label').first().click(); await p.locator('#au-form button[type=submit]').first().click(); await p.waitForTimeout(4500);
  console.log('가입 뒤', await p.evaluate(() => location.hash));
  fs.writeFileSync(`${dir}/cred.json`, JSON.stringify(cred)); await ctx.storageState({ path: `${dir}/state.json` });
} else if (cmd === 'delete') {
  const cred = JSON.parse(fs.readFileSync(`${dir}/cred.json`, 'utf8'));
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR', storageState: `${dir}/state.json` }); await ctx.addInitScript(STUB);
  const p = await ctx.newPage();
  await p.goto(`${base}/#/settings/account`, { waitUntil: 'load' }); await p.waitForTimeout(2500);
  await p.locator('[data-do=leave]').click(); await p.waitForTimeout(600);
  await p.fill('#s6-re', cred.pw); await p.locator('.n-win button:has-text("탈퇴하기")').last().click(); await p.waitForTimeout(3000);
  console.log('탈퇴 뒤', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 60));
  fs.rmSync(`${dir}/state.json`, { force: true }); fs.rmSync(`${dir}/cred.json`, { force: true });
}
await b.close();
