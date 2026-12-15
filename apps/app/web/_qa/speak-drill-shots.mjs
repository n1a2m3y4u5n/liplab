// QA: 말하기 3단계 길이와 박자(#/practice/speak/rhythm)·4단계 모음 만들기(#/practice/speak/vowel) 상태별 사진과 자동 검사
// 사용: node web/_qa/speak-drill-shots.mjs [--base http://127.0.0.1:5191] [--out 폴더] [--only 이름,..]
// 검사: 가로 넘침 0, 콘솔 오류 0, 화면 길이(스크롤 높이 / 창 높이) 2 이하
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const STUB_SR = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5191');
const OUT = arg('out', 'D:/work/liplab-data/shots/builda'); const ONLY = arg('only', '');
const RUNS = [
  ['phone', { width: 390, height: 844, touch: true }, '100'],
  ['tab', { width: 834, height: 1194, touch: true }, '100'],
  ['pc', { width: 1440, height: 900, touch: false }, '100'],
  ['phone200', { width: 390, height: 844, touch: true }, '200'],
];
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const K = { k1: 0.72, k2: 0.82, t: 1 };
// [이름, 길, 행동들, 목소리 맞춤 있음]
const SCENES = [
  ['rhy-ready', '/practice/speak/rhythm', [['wait', 900], ['shot']]],
  ['rhy-demo', '/practice/speak/rhythm', [['wait', 700], ['click', '#nrhy-demo'], ['wait', 1000], ['shot']]],
  ['rhy-listen', '/practice/speak/rhythm?show=listen', [['wait', 900], ['shot']]],
  ['rhy-after', '/practice/speak/rhythm?show=after', [['wait', 900], ['shot']]],
  ['rhy-after4', '/practice/speak/rhythm?show=after&at=4', [['wait', 900], ['shot']]],
  ['rhy-listen3', '/practice/speak/rhythm?show=listen&at=2', [['wait', 900], ['shot']]],
  ['rhy-SS-ready', '/practice/speak/rhythm?show=ready&pat=SS', [['wait', 900], ['shot']]],
  ['rhy-SS-after', '/practice/speak/rhythm?show=after&pat=SS', [['wait', 900], ['shot']]],
  ['rhy-SLS-listen', '/practice/speak/rhythm?show=listen&pat=SLS', [['wait', 900], ['shot']]],
  ['rhy-SLS-after', '/practice/speak/rhythm?show=after&pat=SLS', [['wait', 900], ['shot']]],
  ['rhy-done', '/practice/speak/rhythm?show=done', [['wait', 900], ['shot']]],
  ['rhy-nomic', '/practice/speak/rhythm?nomic=1', [['wait', 900], ['shot']]],
  ['rhy-hand', '/practice/speak/rhythm', [['wait', 700], ['click', '#nrhy-hand'], ['wait', 300], ['hold', '#nrhy-hold', 1250], ['wait', 1200], ['shot']]],
  ['rhy-mic', '/practice/speak/rhythm', [['wait', 700], ['click', '#nrhy-start'], ['wait', 2500], ['shot']]],
  ['vow-cal', '/practice/speak/vowel', [['wait', 1500], ['shot']], false],
  ['vow-ready', '/practice/speak/vowel', [['wait', 1500], ['shot']], true],
  ['vow-listen', '/practice/speak/vowel?show=listen', [['wait', 1500], ['shot']], true],
  ['vow-after', '/practice/speak/vowel?show=after', [['wait', 1500], ['shot']], true],
  ['vow-done', '/practice/speak/vowel?show=done', [['wait', 900], ['shot']], true],
  ['vow-nomic', '/practice/speak/vowel?nomic=1', [['wait', 1500], ['shot']], true],
  ['vow-mic', '/practice/speak/vowel', [['wait', 1200], ['click', '#nvow-start'], ['wait', 2500], ['shot']], true],
  ['practice-speak', '/practice?t=speak', [['wait', 1500], ['shot']]],
];
let scenes = SCENES;
if (ONLY) { const s = new Set(ONLY.split(',')); scenes = SCENES.filter((x) => s.has(x[0])); }
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const notes = [];
for (const [vpName, vp, scale] of RUNS) {
  for (const [name, route, acts, cal = true] of scenes) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: 'ko-KR', hasTouch: vp.touch, permissions: ['microphone'] });
    await ctx.addInitScript(STUB_SR);
    await ctx.addInitScript(({ scale, k, cal }) => {
      try {
        const cur = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); cur.prefs = { ...(cur.prefs || {}), size: scale }; localStorage.setItem('liplab.dc1.v1', JSON.stringify(cur));
        if (cal) localStorage.setItem('liplab.vowel.k', JSON.stringify(k)); else localStorage.removeItem('liplab.vowel.k');
      } catch { /* */ }
    }, { scale, k: K, cal });
    await ctx.route('**/api/**', (r) => {
      const u = r.request().url(); const j = (o, st = 200) => r.fulfill({ status: st, contentType: 'application/json', body: JSON.stringify(o) });
      if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
      return r.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
    });
    const page = await ctx.newPage();
    const logs = [];
    page.on('pageerror', (e) => logs.push(`pageerror ${String(e).slice(0, 200)}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/vibrate|Failed to load resource/.test(m.text())) logs.push(m.text().slice(0, 160)); });
    const [p, q = ''] = route.split('?');
    await page.goto(`${BASE}/?nol=1&clean=1${q ? `&${q}` : ''}#${p}${q ? `?${q}` : ''}`, { waitUntil: 'load' }).catch(() => {});
    const miss = []; const file = path.join(OUT, `${name}-${vpName}.png`);
    for (const a of acts) {
      try {
        if (a[0] === 'wait') await page.waitForTimeout(a[1]);
        else if (a[0] === 'click') await page.locator(a[1]).first().click({ timeout: 2500 });
        else if (a[0] === 'hold') { const b = await page.locator(a[1]).first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(a[2]); await page.mouse.up(); }
        else if (a[0] === 'shot') await page.screenshot({ path: file });
      } catch (e) { miss.push(`${a[0]} ${a[1]}`); }
    }
    const info = await page.evaluate(() => ({ hash: location.hash, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, pages: +(Math.max(document.documentElement.scrollHeight, ...[...document.querySelectorAll('*')].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 2).map((el) => el.scrollHeight - el.clientHeight + innerHeight)) / innerHeight).toFixed(2) })).catch(() => ({}));
    notes.push({ vp: vpName, name, ...info, miss, logs });
    console.log(vpName, name, `넘침 ${info.over}`, `길이 ${info.pages}`, miss.length ? `못 함: ${miss.join(' | ')}` : '', logs.length ? `오류 ${logs.length}: ${logs[0]}` : '');
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'notes.json'), JSON.stringify(notes, null, 1));
const bad = notes.filter((x) => x.over > 0 || x.logs.length || x.pages > 2 || x.miss.length);
console.log(`\n${notes.length}장 · 문제 ${bad.length}장`);
