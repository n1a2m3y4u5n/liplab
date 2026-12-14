// QA 성능: 탭을 처음 누른 순간부터 화면이 바뀔 때까지 + 그동안 받은 파일·긴 작업을 잰다(폰 390, 캐시 없음).
// --early: 망·CPU 느림을 처음부터 건다(오늘 화면을 여는 것부터 느린 폰). 기본은 누르기 직전에 건다.
// 사용: node web/_qa/perf-tab-first.mjs [--base 주소] [--tab 놀이] [--from /today] [--cpu 4] [--net none|4g|3g] [--runs 3] [--wait 3000] [--probe 텍스트]
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:4173'); const TAB = arg('tab', '놀이'); const FROM = arg('from', '/today'); const CPU = Number(arg('cpu', '4')); const NET = arg('net', 'none'); const RUNS = Number(arg('runs', '3')); const WAIT = Number(arg('wait', '3000')); const EARLY = process.argv.includes('--early'); const PROBE = arg('probe', '소리 숨은그림');
const NETS = { '4g': { latency: 100, down: 4 * 125000, up: 125000 }, '3g': { latency: 400, down: 1.6 * 125000, up: 0.75 * 125000 } };
const SESSION = { user: { id: 'q', displayName: '나', providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const STUB = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const rows = [];
for (let r = 0; r < RUNS; r++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await ctx.addInitScript(STUB);
  await ctx.addInitScript(() => { try { localStorage.setItem('liplab.usage.level', 'off'); } catch { /* */ } }); // 사용 기록 동의 창이 탭을 가리지 않게(이미 고른 사람처럼)
  await ctx.route('**/api/**', (rt) => (/\/auth\/(session|demo)/.test(rt.request().url()) ? rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : rt.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
  const throttle = async () => { if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }); if (NETS[NET]) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: NETS[NET].latency, downloadThroughput: NETS[NET].down, uploadThroughput: NETS[NET].up }); } };
  if (EARLY) await throttle();
  await page.goto(`${BASE}/?nol=1&clean=1&k=${Math.random().toString(36).slice(2, 6)}#${FROM}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(WAIT); // 오늘 화면에서 잠깐 있다가 누른다(그 사이 백그라운드 미리 받기는 그대로 돈다)
  if (!EARLY) await throttle();
  await page.evaluate(({ probe }) => {
    window.__pf = { longs: [], t0: 0, tShown: 0, tFirstPaint: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__pf.longs.push({ at: Math.round(e.startTime), dur: Math.round(e.duration) }); }).observe({ entryTypes: ['longtask'] });
    window.__pf.res0 = performance.getEntriesByType('resource').length;
    const seen = () => document.body.innerText.includes(probe);
    const poll = () => { if (window.__pf.t0 && !window.__pf.tShown && seen()) { window.__pf.tShown = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => { window.__pf.tFirstPaint = performance.now(); })); } if (!window.__pf.tShown) requestAnimationFrame(poll); };
    requestAnimationFrame(poll);
    document.addEventListener('pointerdown', () => { if (!window.__pf.t0) window.__pf.t0 = performance.now(); }, { capture: true });
  }, { probe: PROBE });
  if (await page.evaluate((t) => document.body.innerText.includes(t), PROBE)) { console.log(`판별 글자 '${PROBE}' 가 누르기 전 화면에 이미 있어요 — --probe 를 그 탭에만 있는 글자로 바꿔 주세요`); process.exit(2); }
  const tab = page.locator('a[data-tab]:visible', { hasText: TAB }).first();
  await tab.tap({ timeout: 5000 }).catch(async () => { await tab.click({ timeout: 5000 }); });
  await page.waitForFunction(() => window.__pf.tFirstPaint > 0, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
  const res = await page.evaluate(() => { const p = window.__pf; const t0 = p.t0;
    const files = performance.getEntriesByType('resource').slice(p.res0).map((e) => ({ n: e.name.split('/').slice(-1)[0].slice(0, 40), kb: Math.round((e.transferSize || e.encodedBodySize || 0) / 1024), start: Math.round(e.startTime - t0), end: Math.round(e.responseEnd - t0) }));
    return { shown: Math.round(p.tShown - t0), paint: Math.round(p.tFirstPaint - t0), longs: p.longs.filter((l) => l.at + l.dur >= t0).map((l) => ({ at: l.at - Math.round(t0), dur: l.dur })), files }; });
  rows.push(res);
  await ctx.close();
}
await browser.close();
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log(`탭 '${TAB}' 첫 누름 → 화면 바뀜: ${rows.map((x) => x.shown).join(' / ')} ms (가운데 ${med(rows.map((x) => x.shown))}) · 그려짐 ${rows.map((x) => x.paint).join(' / ')} ms  [CPU ${CPU}x, 망 ${NET}, 폰 390]`);
const f = rows[Math.floor(rows.length / 2)];
console.log('긴 작업(누른 뒤):', f.longs.map((l) => `${l.at}ms+${l.dur}`).join(', ') || '없음');
console.log('받은 파일(누른 뒤):', f.files.filter((x) => x.kb >= 1).map((x) => `${x.n} ${x.kb}KB(${x.start}→${x.end}ms)`).join(' | ') || '없음');
