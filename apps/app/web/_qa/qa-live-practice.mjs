// 운영 시험 계정으로 듣기·입모양 문제를 몇 개 풀어 '기록 있는 계정'을 만든다. 사용: node qa-live-practice.mjs state.json 폴더
import { chromium } from 'playwright';
const [,, state, dir] = process.argv;
const STUB = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', hasTouch: true, storageState: state }); await ctx.addInitScript(STUB);
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push('pageerror ' + String(e).slice(0, 120)));
p.on('response', (r) => { if (r.status() >= 500) errs.push(`http${r.status()} ${r.url().slice(-60)}`); });
let answered = 0;
for (const route of ['/practice/listen', '/practice/lipread']) {
  await p.goto('https://liplab.app/#' + route, { waitUntil: 'load' }); await p.waitForTimeout(4000);
  for (let i = 0; i < 8; i++) {
    const ans = p.locator('.n-answer:not(:disabled)'); if (!(await ans.count())) { await p.waitForTimeout(800); if (!(await ans.count())) break; }
    await ans.first().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(900);
    const more = p.locator('.n-answer:not(:disabled)'); if (await more.count()) { await more.nth(1).click({ timeout: 2000 }).catch(() => {}); await p.waitForTimeout(900); }
    answered++;
    await p.locator('.n-btn.is-main:not(:disabled)').first().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(1800);
    if (!/practice\/(listen|lipread)/.test(await p.evaluate(() => location.hash))) break;
  }
  console.log(route, '→', await p.evaluate(() => location.hash));
}
await p.goto('https://liplab.app/#/records', { waitUntil: 'load' }); await p.waitForTimeout(5000);
await p.screenshot({ path: `${dir}/after-practice-records.png` });
console.log('눌러 본 문제', answered, '| 본문', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 70));
console.log([...new Set(errs)].slice(0, 5).join('\n'));
await ctx.storageState({ path: state }); await b.close();
