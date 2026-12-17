// QA(작업 RESULT2 12-17): 말하기 한 문장 직후 화면과 듣기 판 끝 분석 화면을 가짜 응답으로 띄워 찍는다.
// 사용: node web/_qa/result2-shots.mjs [--base http://127.0.0.1:5311] [--out 폴더] [--w 390,1440] [--only speak|listen]
// - 말하기: 가짜 마이크(만든 WAV, 되풀이)로 4문장을 말한다. /speaking/check 는 문장마다 다른 가짜 응답
//   ① 띠 mid + 짚은 글자(천의 ㅊ → ㅈ, 구간 t0·t1 있음) ② 띠 high, 짚은 글자 없음 ③ 보류(주변 소리) ④ 띠 low + 모음 글자(구간 없음, 대신 들린 소리 없음)
// - 듣기: ㅅ·ㅈ 짝(L3-4)을 두 판(지난번 비교) + 3단계 섞기 한 판. 로그인·API 는 가짜(세션만), 비밀값 없음.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5311');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/result2');
const WS = arg('w', '390,1440').split(',').map(Number);
const ONLY = arg('only', '');
fs.mkdirSync(OUT, { recursive: true });

/* 말하는 듯한 WAV: 0.4초 조용 → 2.2초 소리(높낮이 220→260→170Hz, 초당 5번 크기 출렁임) → 2.6초 조용 */
function makeWav(file) {
  const sr = 16000; const pre = 0.4; const dur = 2.2; const post = 2.6;
  const n = Math.round((pre + dur + post) * sr); const data = new Int16Array(n);
  let ph = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr - pre;
    if (t < 0 || t > dur) continue;
    const u = t / dur;
    const f0 = u < 0.4 ? 220 + 100 * u : 260 - 150 * (u - 0.4);
    ph += (2 * Math.PI * f0) / sr;
    const env = Math.min(1, t / 0.05, (dur - t) / 0.05) * (0.55 + 0.45 * Math.sin(2 * Math.PI * 5 * t) ** 2);
    let v = 0; for (let h = 1; h <= 6; h += 1) v += Math.sin(ph * h) / h;
    data[i] = Math.round(v * env * 9000);
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  Buffer.from(data.buffer).copy(buf, 44);
  fs.writeFileSync(file, buf);
}
const WAV = path.join(OUT, '_voice.wav');
makeWav(WAV);

const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const wrap = (scorer) => ({ durationMs: 2200, peakDbfs: -6, activeLevelDbfs: -20, activeRatio: 0.6, clipped: false, scorer });
const SPEAK = [
  wrap({ status: 'scored', band: 'mid', quality: { noisy: false }, recheck: [{ syllable: 0, token: 'o:ㅊ', alt: 'o:ㅈ', t0: 0.45, t1: 0.75 }] }),
  wrap({ status: 'scored', band: 'high', quality: { noisy: false }, recheck: [] }),
  wrap({ status: 'abstain', abstain: 'low_snr', quality: { noisy: true }, recheck: [] }),
  wrap({ status: 'scored', band: 'low', quality: { noisy: false }, recheck: [{ syllable: 1, token: 'n:ㅏ' }] }),
];

const browser = await chromium.launch({
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`,
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = []; const overflow = []; const notes = [];
async function open(w) {
  const h = w >= 1024 ? 900 : 844;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1, permissions: ['microphone'] });
  await ctx.addInitScript(() => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; });
  let k = 0;
  await ctx.route('**/api/**', (r) => {
    const u = r.request().url();
    if (/\/auth\/(session|demo)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) });
    if (/\/speaking\/check/.test(u)) { const body = SPEAK[k % SPEAK.length]; k += 1; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }); }
    if (/\/learners(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'L1', kind: 'self', displayName: '나' }]) });
    return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${w}] ${String(e).slice(0, 200)}`));
  return { ctx, page };
}
const go = async (page, route) => {
  await page.goto(`${BASE}/?nol=1&qa=1#${route}`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 90000 }).catch(() => {});
};
const shot = async (page, name, w, full = false) => {
  await page.screenshot({ path: path.join(OUT, `${name}-${w}.png`), fullPage: full });
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) overflow.push(`${name}-${w}`);
};
const dismiss = async (page) => { const b = page.getByRole('button', { name: '보내지 않기' }); if (await b.count()) { await b.first().click(); await page.waitForTimeout(400); } };

async function speak(w) {
  const { ctx, page } = await open(w);
  await go(page, '/practice/speak');
  await page.waitForSelector('#nspk-start', { timeout: 30000 });
  for (let i = 0; i < 4; i += 1) {
    await page.waitForTimeout(1200);
    await page.click('#nspk-start');
    await page.waitForSelector('.nspk.is-after', { timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector('#nspk-score .nspk-wait'), null, { timeout: 30000 }).catch(() => notes.push('점수 기다리다 시간 초과'));
    await page.waitForTimeout(900);
    await shot(page, `speak-after-s${i + 1}`, w);
    if (w < 600) await shot(page, `speak-after-s${i + 1}-full`, w, true);
    notes.push(`[${w}] 문장${i + 1} ${JSON.stringify(await page.evaluate(() => ({
      big: document.querySelector('#nspk-score')?.innerText.replace(/\s+/g, ' '),
      re: document.querySelector('.nspk-glyph.is-re')?.textContent || null,
      fb: document.querySelector('#nspk-fb:not([hidden])')?.innerText.replace(/\s+/g, ' ') || null,
      voice: document.querySelector('#nspk-voice')?.innerText.replace(/\s+/g, ' '),
      sents: [...document.querySelectorAll('.nspk-sent')].map((x) => x.getAttribute('aria-label')).join(' / '),
      mine: !!document.querySelector('#nspk-fb-mine'), lips: !!document.querySelector('#nspk-fb a.nspk-chip'),
      next: Math.round(document.querySelector('#nspk-next')?.getBoundingClientRect().bottom ?? -1), vh: innerHeight,
    })))}`);
    if (i === 0 && await page.locator('#nspk-fb-mine').count()) {
      await page.click('#nspk-fb-mine'); await page.waitForTimeout(200);
      notes.push(`[${w}] 내 글자 재생 중: ${await page.evaluate(() => document.querySelector('#nspk-fb-mine')?.classList.contains('is-playing'))}`);
      await page.click('#nspk-fb-mine');
    }
    await page.click('#nspk-next');
    await page.waitForTimeout(1800);
  }
  await page.waitForTimeout(1500); await dismiss(page);
  await shot(page, 'speak-complete', w, true);
  await ctx.close();
}

async function listenRound(page, route, pick) {
  await go(page, route);
  await page.waitForSelector('#lq-answers', { timeout: 30000 });
  const total = Number(await page.evaluate(() => document.querySelector('#lq-progress')?.getAttribute('aria-valuemax'))) || 8;
  for (let i = 0; i < total; i += 1) {
    await page.waitForTimeout(500);
    const tiles = page.locator('#lq-answers .n-answer:not(:disabled)');
    const c = await tiles.count(); if (!c) break;
    await tiles.nth(pick(i, c)).click({ timeout: 5000 });
    await page.waitForTimeout(400);
    await page.locator('.n-next').first().click({ timeout: 2500 }).catch(() => {});
    await page.waitForTimeout(1900);
  }
  await page.waitForURL(/practice\/complete/, { timeout: 15000 }).catch(() => notes.push(`끝 화면으로 안 감: ${route}`));
  await page.waitForTimeout(1500); await dismiss(page);
}
async function listen(w) {
  const { ctx, page } = await open(w);
  await listenRound(page, '/practice/listen?unit=L3&pair=L3-4', () => 0);
  await shot(page, 'listen-result-first', w);
  await listenRound(page, '/practice/listen?unit=L3&pair=L3-4', (i, c) => (i < 6 ? c - 1 : 0));
  await shot(page, 'listen-result', w);
  if (w < 600) await shot(page, 'listen-result-full', w, true);
  notes.push(`[${w}] 듣기 ${(await page.evaluate(() => document.querySelector('.n-focus')?.innerText || '')).replace(/\s+/g, ' ').slice(0, 300)}`);
  await listenRound(page, '/practice/listen?mix=3', (i) => (i % 3 === 0 ? 1 : 0));
  await shot(page, 'listen-mix-result', w);
  if (w < 600) await shot(page, 'listen-mix-result-full', w, true);
  notes.push(`[${w}] 섞기 ${(await page.evaluate(() => document.querySelector('.n-focus')?.innerText || '')).replace(/\s+/g, ' ').slice(0, 300)}`);
  await ctx.close();
}

for (const w of WS) {
  if (ONLY !== 'listen') await speak(w);
  if (ONLY !== 'speak') await listen(w);
}
console.log(notes.join('\n'));
console.log('가로 넘침', overflow.length ? overflow : 0);
console.log('오류', errors.length ? errors : 0);
await browser.close();
