// 상황 대화 전 조합 + 전 경로 자동 시험 (브라우저).  node apps/app/web/_qa/talk-all.mjs [--routes] [--talk]
//   BASE(기본 http://127.0.0.1:5333) 개발 서버가 떠 있고 로그인 가능한 API 가 있어야 해요. 계정은 ACCT_EMAIL(없으면 새로 가입).
//   --talk   : 장소 11곳 × 길이 2 를 처음부터 끝까지 걸어 본다. 화면 글자가 자료와 같은지, 말하기 확인이 뜨는지, 마침 화면까지 가는지.
//   --routes : routes.js 의 모든 경로를 열어 오류·빈 화면·가로 넘침을 본다.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { makeSituations } from '../screens/situation-core.js';

const require = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/apps/web/package.json');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5333';
const args = new Set(process.argv.slice(2));
const RAW = JSON.parse(readFileSync(new URL('../data/situations.json', import.meta.url), 'utf8'));
const { PLACES, placeTurns, variantCount } = makeSituations(RAW);
const KNOWN_NOISE = /exhibit-config|listen-shapes|dev-model|dev-tts|dev-sound|favicon|\/api\/v1\/auth\/session|status of 40[14]|status of 404/;
const FAKE_SR = `window.__sr = { text: '', conf: 0.9 };
class FakeSR { static async available(){ return 'available'; } get processLocally(){ return !!this._pl; } set processLocally(v){ this._pl = v; }
  start(){ this._t = setTimeout(() => this._f(), 20000); this.onstart && this.onstart(); }
  _f(){ clearTimeout(this._t); if (this.onresult && window.__sr.text) this.onresult({ results: [ Object.assign([{ transcript: window.__sr.text, confidence: window.__sr.conf }], { isFinal: true }) ] }); this.onend && this.onend(); }
  stop(){ setTimeout(() => this._f(), 30); } abort(){ clearTimeout(this._t); } }
window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;`;

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
await ctx.addInitScript(FAKE_SR);
const page = await ctx.newPage();
let log = [];
page.on('console', (m) => { if (m.type() === 'error' && !KNOWN_NOISE.test(m.text() + m.location().url)) log.push(`[console] ${m.text().slice(0, 160)} ${m.location().url.slice(-60)}`); });
page.on('pageerror', (e) => log.push(`[pageerror] ${String(e).slice(0, 200)}`));
const go = async (h, w = 1300) => { await page.goto(`${BASE}/#${h}`); await page.waitForTimeout(w); };

// 로그인(없으면 가입)
const email = process.env.ACCT_EMAIL || `qa-talk-${Date.now()}@example.test`;
if (process.env.ACCT_EMAIL) {
  await go('/auth/email'); await page.fill('input[name=email]', email); await page.fill('input[name=password]', 'Qa-pass-1234'); await page.click('#au-submit'); await page.waitForTimeout(2500);
} else {
  await go('/auth/email?mode=signup'); await page.fill('input[name=email]', email); await page.fill('input[name=displayName]', 'talk'); await page.fill('input[name=password]', 'Qa-pass-1234');
  await page.locator('#au-agree').check({ force: true }); await page.click('#au-submit'); await page.waitForTimeout(3000);
}
await go('/today', 1500);
if (/auth/.test(page.url())) { console.error('로그인 실패'); process.exit(2); }

const problems = [];
if (args.has('--routes')) {
  const src = readFileSync(new URL('../routes.js', import.meta.url), 'utf8');
  const paths = [...src.matchAll(/path: '([^']*)'/g)].map((m) => m[1]).filter((p) => !/^\/auth|^\/error|:id|^\/help\/inquiries\//.test(p)); // 실제 번호가 있어야 열리는 경로는 뺀다
  let ok = 0;
  for (const p of paths) {
    log = []; await go(p, 1500);
    const r = await page.evaluate(() => ({ h: document.documentElement.scrollWidth - document.documentElement.clientWidth, empty: document.body.innerText.trim().length < 10 }));
    const bad = r.h > 0 || r.empty || log.length;
    if (bad) problems.push(`경로 ${p}: ${r.h > 0 ? `가로넘침${r.h} ` : ''}${r.empty ? '빈화면 ' : ''}${log.slice(0, 2).join(' / ')}`); else ok += 1;
  }
  console.log(`경로 ${paths.length}개 중 이상 없음 ${ok}`);
}

if (args.has('--talk')) {
  let walked = 0; let turnsSeen = 0;
  for (const place of PLACES) {
    for (const [len, v] of ['short', 'long'].flatMap((l) => Array.from({ length: variantCount(place.id, l) }, (_, k) => [l, k]))) {
      const want = placeTurns(place.id, len, v); log = [];
      const tag = `${place.title}/${len}#${v + 1}`;
      await go(`/practice/situation?place=${place.id}&len=${len}&v=${v}`, 1400);
      for (let i = 0; i < want.length; i += 1) {
        const t = want[i];
        try {
          if (t.speaker === 'other') {
            await page.waitForSelector('#nk-next', { timeout: 4000 });
            const who = await page.locator('.nk-who__name').innerText();
            if (who.trim() !== t.speakerName) problems.push(`${tag} #${i + 1}: 말하는 사람 '${who}' ≠ '${t.speakerName}'`);
            await page.click('#nk-text'); await page.waitForTimeout(150);
            const shown = (await page.locator('.nk-show').innerText()).trim();
            if (shown !== t.text) problems.push(`${tag} #${i + 1}: 글자 '${shown}' ≠ '${t.text}'`);
            await page.click('#nk-text'); // 다음 차례에 이어지지 않게 끈다
            await page.click('#nk-next');
          } else {
            await page.waitForSelector('#nk-say', { timeout: 4000 });
            const line = (await page.locator('#nk-line').innerText()).trim();
            if (line !== t.text) problems.push(`${tag} #${i + 1}: 내 말 '${line}' ≠ '${t.text}'`);
            // 다른 답이 있으면 한 번 바꿔 보고 바뀐 글이 alt 인지 확인한 뒤 되돌림
            if (await page.locator('#nk-other').count()) {
              await page.click('#nk-other'); await page.waitForTimeout(120);
              const alt = (await page.locator('#nk-line').innerText()).trim();
              if (alt !== t.altText) problems.push(`${tag} #${i + 1}: 다른 답 '${alt}' ≠ '${t.altText}'`);
              await page.click('#nk-other'); await page.waitForTimeout(80);
            }
            await page.evaluate((s) => { window.__sr.text = s; }, t.text);
            await page.click('#nk-say'); await page.waitForTimeout(250); await page.click('#nk-say');
            await page.waitForSelector('[data-heardbox] #nk-ok', { timeout: 4000 });
            const box = await page.locator('[data-heardbox]').innerText();
            if (!/이렇게 들렸어요/.test(box) || !/같게 들렸어요/.test(box)) problems.push(`${tag} #${i + 1}: 말한 뒤 확인이 이상해요: ${box.replace(/\n+/g, ' | ').slice(0, 80)}`);
            if (!/\/situation\?place/.test(page.url())) problems.push(`${tag} #${i + 1}: 말하자마자 화면이 넘어갔어요`);
            await page.click('#nk-ok');
          }
          turnsSeen += 1; await page.waitForTimeout(150);
        } catch (e) { problems.push(`${tag} #${i + 1}: ${String(e.message).split('\n')[0].slice(0, 100)}`); break; }
      }
      await page.waitForTimeout(600);
      if (!/\/done/.test(page.url())) problems.push(`${tag}: 마침 화면까지 못 갔어요(${page.url().split('#')[1]})`);
      else walked += 1;
      const text = await page.evaluate(() => document.body.innerText);
      if (/치과|스케일링/.test(text)) problems.push(`${tag}: 마침 화면에 치과 낱말`);
      if (log.length) problems.push(`${tag}: ${log.slice(0, 2).join(' / ')}`);
    }
  }
  console.log(`대화 ${walked}/${PLACES.reduce((a, p) => a + variantCount(p.id, 'short') + variantCount(p.id, 'long'), 0)}개를 끝까지 걸었어요(턴 ${turnsSeen}개)`);
}

await browser.close();
if (problems.length) { console.error(`\n문제 ${problems.length}건\n` + problems.join('\n')); process.exit(1); }
console.log('오류 0');
