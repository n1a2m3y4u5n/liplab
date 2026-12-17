// QA(작업 SPEAKQ 12-17): 말하기 결과의 숫자(점수·dB·반음·자/초)를 가짜 채점 응답으로 띄워 찍는다.
// 사용: node web/_qa/speakq-shots.mjs [--base http://127.0.0.1:5511] [--out 폴더] [--w 390,1440]
// - 같은 문장 읽기 판을 두 번 한다(두 번째 판 끝에 '지난번보다 +N점'). 문장마다 다른 가짜 응답:
//   ① 좋은 예: high, display 91, 짚은 글자 없음 ② 짚은 예: mid, display 78, '다시'의 ㄷ → ㅌ(구간 있음) ③ 보류: abstain no_speech ④ low, display 62, '약'의 모음 ㅑ 짚음
//   BAND(product-band) 처럼 score(학습자 점수, 띠 구간 안)도 준다: 88·58·–·41. 두 번째 판은 +4. activeLevelDbfs 는 −29·−31·−45·−18(서버가 잰 값처럼)
// - 기록 탭은 두 장: 방금 두 판 뒤(오늘 점 하나) / 지난 6일 말하기 기록을 QA 용으로 심은 뒤(7일 추이 모양 확인용, 심은 값임을 사진 이름에 'seeded')
// 로그인·API 는 가짜(세션만), 비밀값 없음.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5511');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/SPEAKQ');
const WS = arg('w', '390,834,1440').split(',').map(Number);
fs.mkdirSync(OUT, { recursive: true });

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
    data[i] = Math.round(v * env * 3000);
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
const th = (display) => ({ raw: display - 3, display, scale: 'display-2026-09-25', mdc95: 20.9, calibratedValue: display, calibrated: false, calibration: 'none', phones: [] });
const wrap = (db, scorer) => ({ durationMs: 2200, peakDbfs: -6, activeLevelDbfs: db, activeRatio: 0.6, clipped: false, scorer, referenceOnly: true });
const SPEAK = (round) => [
  wrap(-29, { status: 'scored', band: 'high', score: 88 + 4 * round, therapist: th(91 + 4 * round), quality: { noisy: false }, recheck: [] }),
  wrap(-31, { status: 'scored', band: 'mid', score: 58 + 4 * round, therapist: th(78 + 4 * round), quality: { noisy: false }, recheck: [{ syllable: 0, token: 'o:ㄷ', alt: 'o:ㅌ', t0: 0.45, t1: 0.75 }] }), // '다시'의 ㄷ
  wrap(-45, { status: 'abstain', abstain: 'no_speech', quality: { noisy: false }, recheck: [] }),
  wrap(-18, { status: 'scored', band: 'low', score: 41 + 4 * round, therapist: th(62 + 4 * round), quality: { noisy: false }, recheck: [{ syllable: 1, token: 'n:ㅑ' }] }), // '약'의 ㅑ
];
const CASE = ['good', 'marked', 'hold', 'low'];

const browser = await chromium.launch({
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`,
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = []; const overflow = []; const notes = [];
async function open(w, extra = {}) {
  const h = w >= 1024 ? 900 : w >= 600 ? 1194 : 844; // 834 = 태블릿 세로
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1, permissions: ['microphone'], ...extra });
  await ctx.addInitScript(() => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; });
  let k = 0;
  await ctx.route('**/api/**', (r) => {
    const u = r.request().url();
    if (/\/auth\/(session|demo)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) });
    if (/\/speaking\/check/.test(u)) { const body = SPEAK(Math.floor(k / 4))[k % 4]; k += 1; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }); }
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
const text = (page, sel) => page.evaluate((s) => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim(), sel);

async function round(page, w, r) {
  await go(page, '/practice/speak');
  await page.waitForSelector('#nspk-start', { timeout: 30000 });
  for (let i = 0; i < 4; i += 1) {
    await page.waitForTimeout(1200);
    await page.click('#nspk-start');
    await page.waitForTimeout(2900); // 가짜 마이크 파일(2.2초 말소리)이 되풀이되므로 한 번 말한 만큼만 녹음
    await page.locator('#nspk-stop').click({ timeout: 3000 }).catch(() => {});
    await page.waitForSelector('.nspk.is-after', { timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector('#nspk-score .nspk-wait'), null, { timeout: 30000 }).catch(() => notes.push('점수 기다리다 시간 초과'));
    await page.waitForTimeout(1100);
    if (r === 0) {
      await shot(page, `after-${i + 1}-${CASE[i]}`, w);
      if (w < 1024) await shot(page, `after-${i + 1}-${CASE[i]}-full`, w, true);
      notes.push(`[${w}] 문장${i + 1}(${CASE[i]}) 큰 자리: ${await text(page, '#nspk-score')} | 목소리: ${await text(page, '#nspk-voice')} | 칸: ${await page.evaluate(() => [...document.querySelectorAll('.nspk-sent')].map((x) => x.getAttribute('aria-label')).join(' / '))}`);
    }
    await page.click('#nspk-next');
    await page.waitForTimeout(1800);
  }
  await page.waitForURL(/practice\/complete/, { timeout: 15000 }).catch(() => notes.push('판 끝으로 안 감'));
  await page.waitForTimeout(1500); await dismiss(page);
}

const DAY = 86400000;
for (const w of WS) {
  const { ctx, page } = await open(w);
  await round(page, w, 0);
  await shot(page, 'complete-first', w); if (w < 1024) await shot(page, 'complete-first-full', w, true);
  notes.push(`[${w}] 판 끝(첫 판): ${(await text(page, '.n-focus')).slice(0, 400)}`);
  await round(page, w, 1);
  await shot(page, 'complete', w); if (w < 1024) await shot(page, 'complete-full', w, true);
  notes.push(`[${w}] 판 끝(두 번째): ${(await text(page, '.n-focus')).slice(0, 400)}`);
  await go(page, '/records');
  await page.waitForTimeout(800);
  await shot(page, 'records-today', w); if (w < 1024) await shot(page, 'records-today-full', w, true);
  notes.push(`[${w}] 기록 탭 타일: ${await page.evaluate(() => document.querySelector('.nr-t--speak')?.getAttribute('aria-label'))}`);
  // QA 용으로 지난 6일 말하기 기록을 심는다(추이 모양 확인). 값은 심은 값
  await page.evaluate((DAY) => {
    const k = 'liplab.r5.learn.v1'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.events ||= [];
    const t0 = Date.now(); const items = [['천천히 말씀해 주세요', 'o:ㅊ'], ['다시 한번 말해 주시겠어요?', 'n:ㅓ'], ['이 약은 언제 먹어요?', 'c:ㄴ']];
    [[6, 64], [5, 70], [3, 73], [2, 71], [1, 79]].forEach(([d, v]) => items.forEach(([item, tok], j) => s.events.push({ t: t0 - d * DAY + j * 60000, kind: 'speak', item, ok: true, band: 'mid', score: v + j * 2, tok: j === d % 3 ? tok : '', jamo: [] })));
    localStorage.setItem(k, JSON.stringify(s));
  }, DAY);
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1500);
  await page.waitForTimeout(800);
  await shot(page, 'records-seeded', w); if (w < 1024) await shot(page, 'records-seeded-full', w, true);
  notes.push(`[${w}] 기록 탭(심은 뒤): ${await page.evaluate(() => document.querySelector('.nr-t--speak')?.getAttribute('aria-label'))}`);
  await ctx.close();
}
// 모션 확인: 보통 설정과 움직임 줄이기에서 판 끝 점수 막대·카드 막대의 animation, 큰 숫자 세기 시작 직후 값
const motion = (page) => page.evaluate(() => {
  const an = (sel) => { const el = document.querySelector(sel); if (!el) return null; const c = getComputedStyle(el); return `${c.animationName} ${c.animationDuration}`; };
  return { bar: an('.nq-bar__col > i'), cls: an('.nq .nr-cls__bar > i') };
});
for (const reduce of [false, true]) {
  const { ctx, page } = await open(390, reduce ? { reducedMotion: 'reduce' } : {});
  await round(page, 390, 1);
  const big = await page.evaluate(() => document.querySelector('.nq .n-done__big strong')?.textContent);
  notes.push(`[모션${reduce ? ' 줄이기' : ''}] ${JSON.stringify({ ...(await motion(page)), big })}`);
  await ctx.close();
}
console.log(notes.join('\n'));
console.log('가로 넘침', overflow.length ? overflow : 0);
console.log('오류', errors.length ? errors : 0);
await browser.close();
