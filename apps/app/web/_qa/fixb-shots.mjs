// QA(작업 FIXB 12-17): 검수(QADESIGN·QAA11Y·SPEAKSHOT)에서 나온 배치·접근성 문제 화면을 고치기 전후로 같은 방법으로 찍고 잰다.
// 사용: node web/_qa/fixb-shots.mjs --base http://127.0.0.1:5421 --out 폴더 [--w 360x780,390x844,1024x768,1440x900] [--scale 100|200] [--only tabs,listen,result,speak]
// - tabs: 연습·내 길(칸 고름 3종)·듣기 단계·오늘(데모 기록)
// - listen: 듣기 ① 처음 → 틀림 → ② → 맞힘 → ③ → 맞힘(단추 위치·잘림 재기)
// - result: 듣기 한 판(앞 3문제 틀림) 끝 화면(만족도 카드·주 단추 위치)
// - speak: 문장 읽기 한 문장 직후(가짜 마이크·가짜 채점)와 말하기 끝
// 로그인·API 는 가짜(세션만), 비밀값 없음. 사진은 저장소 밖.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5421');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/FIXB/after');
const WS = arg('w', '360x780,390x844,1024x768,1440x900').split(',').map((s) => s.split('x').map(Number));
const SCALE = arg('scale', '100');
const ONLY = arg('only', 'tabs,listen,result,speak').split(',');
const GLB = 'D:/work/liplab-dev-assets/mh-glb';
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };

function makeWav(file) {
  const sr = 16000; const pre = 0.4; const dur = 2.2; const post = 2.6;
  const n = Math.round((pre + dur + post) * sr); const data = new Int16Array(n);
  let ph = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr - pre; if (t < 0 || t > dur) continue;
    const u = t / dur; const f0 = u < 0.4 ? 220 + 100 * u : 260 - 150 * (u - 0.4);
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
const WAV = path.join(OUT, '_voice.wav'); makeWav(WAV);
const wrap = (scorer) => ({ durationMs: 2200, peakDbfs: -6, activeLevelDbfs: -20, activeRatio: 0.6, clipped: false, scorer });
const SPEAK = [
  wrap({ status: 'scored', band: 'mid', quality: { noisy: false }, recheck: [{ syllable: 0, token: 'o:ㅊ', alt: 'o:ㅈ', t0: 0.45, t1: 0.75 }] }),
  wrap({ status: 'scored', band: 'high', quality: { noisy: false }, recheck: [] }),
  wrap({ status: 'abstain', abstain: 'low_snr', quality: { noisy: true }, recheck: [] }),
  wrap({ status: 'scored', band: 'low', quality: { noisy: false }, recheck: [{ syllable: 1, token: 'n:ㅏ' }] }),
];

function seed({ scale }) {
  try {
    const p = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); p.prefs = { ...(p.prefs || {}), size: scale }; p.startPoint = 1;
    localStorage.setItem('liplab.dc1.v1', JSON.stringify(p));
    if (localStorage.getItem('fixb.seeded')) return;
    const DAY = 86400000; const now = Date.now();
    const cells = {}; for (const id of ['s1.distinguish', 's1.listen-only', 's1.speak', 's2.distinguish', 's2.lips', 's2.listen-only', 's2.speak', 's3.distinguish', 's3.lips']) cells[id] = { t: now - 3 * DAY, by: 'rule' };
    localStorage.setItem('liplab.curr.v1', JSON.stringify({ m6: 1, cells, rounds: [] }));
    const events = [];
    for (let i = 0; i < 9; i++) events.push({ t: now - 3600000 + i * 1000, kind: 'listen', pid: 'L3-4', item: i % 2 ? '자과' : '사과', ok: i < 7 || i === 8, n: 2, mix: 1 });
    events[7] = { ...events[7], ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '자과' };
    events.push({ t: now - 2 * DAY, kind: 'listen', pid: 'L3-4', item: '소리', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '조리', n: 2 });
    events.push({ t: now - 2 * DAY + 1000, kind: 'listen', pid: 'L3-4', item: '수박', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '주박', n: 2 });
    events.push({ t: now - 2 * DAY + 2000, kind: 'listen', pid: 'L3-4', item: '자리', ok: false, pair: ['ㅈ', 'ㅅ'], chosen: '사리', n: 2 });
    localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ events, attempts: [] }));
    const items = {}; ['사과', '자리', '소리', '수박', '시계', '주스', '사진'].forEach((w, i) => { items[`listen:${w}`] = { type: 'listen', item: w, where: '소리 구별', options: [w, '자'], first: now - i * 1000, last: now - i * 1000, wrong: 1, right: 0, status: 'open', statusAt: now }; });
    localStorage.setItem('liplab.review.v1', JSON.stringify({ v: 1, items, auto: true, migrated: true }));
    localStorage.setItem('fixb.seeded', '1');
  } catch { /* 계속 */ }
}

const browser = await chromium.launch({
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`,
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const report = [];
const tagOf = (w) => `${w}${SCALE !== '100' ? `-x${SCALE}` : ''}`;
async function open(w, h, { seeded = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1, hasTouch: w < 1024, permissions: ['microphone'] });
  await ctx.addInitScript(() => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; });
  if (seeded) await ctx.addInitScript(seed, { scale: SCALE });
  else await ctx.addInitScript((sc) => { try { const p = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); p.prefs = { ...(p.prefs || {}), size: sc }; localStorage.setItem('liplab.dc1.v1', JSON.stringify(p)); } catch {} }, SCALE);
  let k = 0;
  await ctx.route('**/api/**', (r) => {
    const u = r.request().url(); const j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
    if (/\/speaking\/check/.test(u)) { const body = SPEAK[k % SPEAK.length]; k += 1; return j(body); }
    if (/\/learners(\?|$)/.test(u)) return j([{ id: 'L1', kind: 'self', displayName: '나' }]);
    return r.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
  });
  await ctx.route('**/dev-model/**', (r) => { const f = path.join(GLB, path.basename(new URL(r.request().url()).pathname)); return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'model/gltf-binary', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => report.push({ w, err: String(e).slice(0, 200) }));
  return { ctx, page };
}
const shot = async (page, name, w, full = false) => {
  await page.screenshot({ path: path.join(OUT, `${name}-${tagOf(w)}.png`), fullPage: full });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 1) report.push({ w, name, over });
};
/** 화면에 보이는 단추들의 위치(첫 화면 안인가) */
const btnPos = (page, re) => page.evaluate((src) => {
  const re = new RegExp(src);
  return { vh: innerHeight, sy: Math.round(scrollY), btn: [...document.querySelectorAll('button, a.n-btn, a[class*="btn"]')].filter((b) => b.offsetParent && re.test((b.innerText || '').trim())).map((b) => { const r = b.getBoundingClientRect(); return `${b.innerText.trim().replace(/\s+/g, ' ').slice(0, 16)} ${Math.round(r.top + scrollY)}~${Math.round(r.bottom + scrollY)}`; }) };
}, re.source);

async function tabs(w, h) {
  const { ctx, page } = await open(w, h);
  const ROUTES = [['practice', '/practice'], ['map', '/practice/map'], ['cell-soon', '/practice/map?c=s3.speak'], ['cell-open', '/practice/map?c=s4.distinguish'], ['cell-na', '/practice/map?c=s1.lips'],
    ['st-listen3', '/practice/stages?c=3&n=3'], ['st-c1', '/practice/stages?c=1'], ['today', '/today']];
  for (const [k, r] of ROUTES) {
    if (k.startsWith('cell-') && w < 1024) continue;
    const [p, q = ''] = r.split('?');
    await page.goto(`${BASE}/?nol=1${q ? `&${q}` : ''}#${p}${q ? `?${q}` : ''}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(1500);
    await shot(page, k, w);
    if (w < 600) await shot(page, `${k}-full`, w, true);
    if (k.startsWith('st-')) report.push({ w, name: k, ...(await btnPos(page, /시작|자동 섞기/)) });
  }
  await ctx.close();
}

async function listen(w, h) {
  const { ctx, page } = await open(w, h, { seeded: false });
  const STAGES = JSON.parse(fs.readFileSync(new URL('../data/listen-stages.json', import.meta.url), 'utf8'));
  const PAIR = STAGES.pairs.find((p) => p.id === 'L3-1');
  const measure = async (n) => {
    const m = await page.evaluate(() => {
      const vh = innerHeight; const out = { vh, sy: Math.round(scrollY) };
      out.btn = [...document.querySelectorAll('button,a.n-btn')].filter((b) => b.offsetParent && /입 모양 힌트 보기|소리만으로 다시|다음 문제|결과 보기/.test(b.innerText || '')).map((b) => { const r = b.getBoundingClientRect(); return `${b.innerText.trim().slice(0, 12)} ${Math.round(r.top)}~${Math.round(r.bottom)}`; });
      out.ans = [...document.querySelectorAll('#lq-answers .n-answer')].map((b) => { const r = b.getBoundingClientRect(); return `${Math.round(r.top)}~${Math.round(r.bottom)}${b.scrollHeight > b.clientHeight + 1 ? ' 넘침' : ''}`; });
      out.focus = document.activeElement?.id || document.activeElement?.tagName;
      return out;
    });
    report.push({ w, name: `listen-${n}`, ...m });
  };
  await page.goto(`${BASE}/?nol=1&clean=1#/practice/listen?pair=L3-1`, { waitUntil: 'load' });
  await page.waitForTimeout(1800);
  const ansOf = async () => { const k = Number(await page.evaluate(() => document.querySelector('#lq-progress')?.getAttribute('aria-valuenow'))) || 1; return PAIR.items[(k - 1) % PAIR.items.length].answer; };
  const tile = (val, not) => page.locator(`#lq-answers .n-answer${not ? `:not([data-answer="${val}"])` : `[data-answer="${val}"]`}`).first();
  const s = async (n) => { await page.waitForTimeout(350); await shot(page, `listen-${n}`, w); await measure(n); };
  try {
    await s('a0');
    const ans = await ansOf();
    await tile(ans, true).click(); await s('a-wrong');
    await page.locator('[data-lq-hint]').click(); await page.waitForTimeout(600); await measure('b-loading');
    await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(800); await s('b0');
    await tile(ans).click(); await s('b-right');
    await page.locator('[data-lq-retest]').click(); await page.waitForTimeout(600); await s('c0');
    await tile(ans).click(); await s('c-right');
  } catch (e) { report.push({ w, name: 'listen', error: String(e).slice(0, 160) }); }
  await ctx.close();
}

const dismiss = async (page) => { const b = page.getByRole('button', { name: '보내지 않기' }); if (await b.count()) { await b.first().click(); await page.waitForTimeout(5200); } }; // 알림이 사라질 때까지
async function result(w, h) {
  const { ctx, page } = await open(w, h, { seeded: false });
  try {
    await page.goto(`${BASE}/?nol=1&qa=1#/practice/listen?unit=L3&pair=L3-4`, { waitUntil: 'load' });
    await page.waitForSelector('#lq-answers', { timeout: 30000 });
    const total = Number(await page.evaluate(() => document.querySelector('#lq-progress')?.getAttribute('aria-valuemax'))) || 8;
    const clickAny = async () => { for (const t of await page.locator('#lq-answers .n-answer:not(:disabled)').all()) { await t.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(700); if (await page.locator('[data-lq-retest]:visible, .lq-go:visible').count()) return; } };
    for (let i = 0; i < total; i += 1) {
      await page.waitForTimeout(500);
      const tiles = page.locator('#lq-answers .n-answer:not(:disabled)'); if (!(await tiles.count())) break;
      if (i < 3) { await tiles.nth(0).click({ timeout: 5000 }); await page.waitForTimeout(400); if (!(await page.locator('.lq-go:visible').count())) { await tiles.nth(1).click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(400); } }
      else await clickAny();
      await page.locator('.lq-go:visible').first().click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(1500);
    }
    await page.waitForURL(/practice\/complete/, { timeout: 15000 }).catch(() => report.push({ w, name: 'result', error: '끝 화면 안 감' }));
    await page.waitForTimeout(1500); await dismiss(page); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
    await shot(page, 'result', w);
    if (w < 600) await shot(page, 'result-full', w, true);
    report.push({ w, name: 'result', ...(await btnPos(page, /나가기|한 번 더|연습|힌트/)) });
  } catch (e) { report.push({ w, name: 'result', error: String(e).slice(0, 160) }); }
  await ctx.close();
}

async function speak(w, h) {
  const { ctx, page } = await open(w, h, { seeded: false });
  try {
    await page.goto(`${BASE}/?nol=1&qa=1#/practice/speak`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await page.waitForSelector('.loading-overlay--gate', { state: 'detached', timeout: 90000 }).catch(() => {});
    await page.waitForSelector('#nspk-start', { timeout: 30000 });
    await shot(page, 'speak-before', w);
    for (let i = 0; i < 4; i += 1) {
      await page.waitForTimeout(1200);
      await page.click('#nspk-start');
      await page.waitForSelector('.nspk.is-after', { timeout: 30000 });
      await page.waitForFunction(() => !document.querySelector('#nspk-score .nspk-wait'), null, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(900);
      if (i === 0) {
        await shot(page, 'speak-after', w); if (w < 600) await shot(page, 'speak-after-full', w, true);
        report.push({ w, name: 'speak-after', ...(await btnPos(page, /듣기|본보기|입 모양|다음/)), h1: await page.evaluate(() => document.querySelectorAll('h1').length) });
      }
      await page.click('#nspk-next');
      await page.waitForTimeout(1800);
    }
    await page.waitForTimeout(1500); await dismiss(page);
    await shot(page, 'speak-complete', w); if (w < 600) await shot(page, 'speak-complete-full', w, true);
  } catch (e) { report.push({ w, name: 'speak', error: String(e).slice(0, 160) }); }
  await ctx.close();
}

for (const [w, h] of WS) {
  if (ONLY.includes('tabs')) await tabs(w, h);
  if (ONLY.includes('listen')) await listen(w, h);
  if (ONLY.includes('result')) await result(w, h);
  if (ONLY.includes('speak')) await speak(w, h);
}
await browser.close();
fs.writeFileSync(path.join(OUT, `report-${SCALE}-${ONLY.join('_')}.json`), JSON.stringify(report, null, 1));
for (const r of report) console.log(JSON.stringify(r));
