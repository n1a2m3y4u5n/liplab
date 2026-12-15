// QA(LOADGATE): 3D 얼굴 화면에 들어갈 때 '다 불러온 뒤 들어가는 로딩 화면'을 잰다.
// - 진입(주소 바꿈)→로딩 화면이 걷힐 때까지 시간, 걷힌 뒤 텍스처 올리기(texImage/texSubImage/texStorage) 횟수, 두상 파일이 바뀌었는지,
//   걷힌 뒤 긴 작업(50ms+)·프레임 드롭, 자동 재생이 걷힌 뒤에 시작했는지.
// - --shot 폴더: 로딩 중(물 30~70%) · 다 찬 직후 · 문제 화면 사진.
// 사용: node web/_qa/perf-gate.mjs [--base http://127.0.0.1:8851] [--from /practice] [--to /practice/lipread] [--phone] [--gpu] [--runs 1] [--shot 폴더] [--tag 이름]
//   서버: DEV_MODEL_DIR=… node dev/emu-proxy.mjs web 8851
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:8851'); const FROM = arg('from', '/practice'); const TO = arg('to', '/practice/lipread');
const PHONE = process.argv.includes('--phone'); const GPU = process.argv.includes('--gpu'); const RUNS = Number(arg('runs', '1')); const SHOT = arg('shot', ''); const TAG = arg('tag', TO.replace(/\W+/g, '-').replace(/^-|-$/g, ''));
const CLICK = arg('click', ''); const COLD = process.argv.includes('--cold'); const REDUCE = process.argv.includes('--reduce'); // 들어간 뒤 시작 단추를 눌러야 얼굴이 붙는 화면(예: 독화 퀴즈 '시작')
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: [...(GPU ? ['--use-angle=d3d11'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] });
const rows = [];
for (let r = 0; r < RUNS; r++) {
  const ctx = await browser.newContext(PHONE ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' } : { viewport: { width: 1440, height: 900 }, locale: 'ko-KR', ...(REDUCE ? { reducedMotion: 'reduce' } : {}) });
  await ctx.addInitScript(() => {
    const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable';
    try { localStorage.setItem('liplab.usage.level', 'off'); } catch { /* */ }
    const pf = { lt: [], gaps: [], armed: false, t0: 0, on: 0, full: 0, off: 0, texAfter: 0, texTotal: 0, texAfterWhat: [], dataTotal: 0, dataAfter: 0, bare: 0, headAtOff: '', maxPct: 0 };
    window.__pf = pf;
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (pf.armed) pf.lt.push({ s: Math.round(e.startTime - pf.t0), d: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: false }); } catch { /* */ }
    for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
      if (!C) continue;
      for (const fn of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'compressedTexImage2D', 'texStorage2D', 'texStorage3D']) {
        const orig = C.prototype[fn]; if (!orig) continue;
        // 그림(이미지·비트맵·캔버스)을 올리는 것만 '텍스처 교체'로 센다. 숫자 배열(뼈대·모프 데이터, 매 프레임 갱신)은 따로 센다
        C.prototype[fn] = function (...a) {
          if (pf.armed) {
            const img = a.find((x) => x && typeof x === 'object' && !ArrayBuffer.isView(x) && (x instanceof ImageBitmap || x instanceof HTMLImageElement || x instanceof HTMLCanvasElement || x instanceof ImageData || (typeof OffscreenCanvas !== 'undefined' && x instanceof OffscreenCanvas)));
            if (img) { pf.texTotal += 1; if (pf.off) { pf.texAfter += 1; pf.texAfterWhat.push(`${fn} ${img.width}x${img.height}`); } }
            else if (fn.startsWith('texStorage')) { pf.texTotal += 1; if (pf.off) { pf.texAfter += 1; pf.texAfterWhat.push(`${fn} ${a[2]}x${a[3]}`); } }
            else { pf.dataTotal += 1; if (pf.off) pf.dataAfter += 1; }
          }
          return orig.apply(this, a);
        };
      }
    }
    let last = 0;
    const tick = (now) => {
      if (pf.armed) {
        if (last) { const g = now - last; if (g > 50) pf.gaps.push({ s: Math.round(last - pf.t0), d: Math.round(g) }); }
        const g = document.querySelector('.loading-overlay--gate');
        const live = g && !g.classList.contains('is-leaving') && !g.classList.contains('is-leaving-fast');
        if (live && !pf.on) pf.on = Math.round(now - pf.t0);
        if (!pf.on && document.querySelector('.n-facebox')) pf.bare += 1; // 로딩 화면 없이 얼굴 칸이 보인 프레임
        if (live) { const p = Number(g.querySelector('[data-pct]')?.textContent || 0); pf.maxPct = Math.max(pf.maxPct, p); if (p >= 100 && !pf.full) pf.full = Math.round(now - pf.t0); }
        if (pf.on && !pf.off && !live) { pf.off = Math.round(now - pf.t0); pf.headAtOff = window.__ll3d?.head || ''; pf.secAtOff = document.querySelector('[data-sec]')?.textContent || ''; }
        if (pf.on && !pf.secAtOn) pf.secAtOn = document.querySelector('[data-sec]')?.textContent || '';
      }
      last = now; requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await ctx.route('**/api/**', (rt) => (/\/auth\/(session|demo)/.test(rt.request().url()) ? rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : rt.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.message || e)));
  const cdp = await ctx.newCDPSession(page);
  const throttle = async () => {
    if (!PHONE) return;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 125000, uploadThroughput: 0.75 * 125000 });
  };
  if (COLD) {
    // 캐시 없는 첫 진입: 그 주소로 바로 연다(미리 받기 없음). 시간은 페이지 시작부터
    await throttle();
    await page.addInitScript(() => { window.__pf.t0 = 0; window.__pf.armed = true; });
    await page.goto(`${BASE}/index.html?nol=1&clean=1&qa=1#${TO}`, { waitUntil: 'commit' });
  } else {
    await page.goto(`${BASE}/index.html?nol=1&clean=1&qa=1#${FROM}`, { waitUntil: 'load' });
    await page.waitForTimeout(PHONE ? 2500 : 1500);
    await throttle();
    await page.evaluate(() => { window.__pf.t0 = performance.now(); window.__pf.armed = true; });
    await page.evaluate((to) => { location.hash = to; }, TO);
  }
  if (CLICK) { await page.waitForSelector(CLICK, { timeout: 20000 }); await page.waitForTimeout(400); await page.evaluate(() => { window.__pf.t0 = performance.now(); }); await page.click(CLICK); }
  const shots = [];
  if (SHOT) fs.mkdirSync(SHOT, { recursive: true });
  const name = (k) => path.join(SHOT, `${TAG}-${PHONE ? 'phone' : 'pc'}${COLD ? '-cold' : ''}${REDUCE ? '-reduce' : ''}-r${r}-${k}.png`);
  // 로딩 중 사진: 물이 30% 넘었을 때
  await page.waitForFunction(() => { const g = document.querySelector('.loading-overlay--gate [data-pct]'); return g && Number(g.textContent) >= 30; }, null, { timeout: 60000, polling: 50 }).catch(() => {});
  if (SHOT) { await page.screenshot({ path: name('1-loading') }); shots.push(name('1-loading')); }
  // 다 찬 직후
  await page.waitForFunction(() => window.__pf.full > 0 || window.__pf.off > 0, null, { timeout: 90000, polling: 16 }).catch(() => {});
  if (SHOT) { await page.screenshot({ path: name('2-full') }); shots.push(name('2-full')); }
  await page.waitForFunction(() => window.__pf.off > 0, null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(6000); // 들어간 뒤 6초 동안 교체·긴 작업이 없는지 본다
  if (SHOT) { await page.screenshot({ path: name('3-problem') }); shots.push(name('3-problem')); }
  const res = await page.evaluate(() => ({ secEnd: document.querySelector('[data-sec]')?.textContent || '', pf: window.__pf, ll: window.__ll3d ? { marks: window.__ll3d.marks, head: window.__ll3d.head, tier: window.__ll3d.tier, step: window.__ll3d.step, dpr: window.__ll3d.dpr, fps: window.__ll3d.fps, texs: window.__ll3d.texs, plays: (window.__ll3d.plays || []).map((p) => p.ts) } : null, t0: window.__pf.t0 }));
  const pf = res.pf;
  const firstPlay = res.ll?.plays?.length ? Math.round(res.ll.plays[0] - res.t0) : null;
  rows.push({
    run: r, tier: res.ll?.tier, head: res.ll?.head, headAtOff: pf.headAtOff, step: res.ll?.step, dpr: res.ll?.dpr, fps: res.ll?.fps, texs: res.ll?.texs,
    secAtOn: pf.secAtOn, secAtOff: pf.secAtOff, secEnd: res.secEnd, gateOn: pf.on, bareFrames: pf.bare, full: pf.full, enter: pf.off, maxPct: pf.maxPct, firstPlay,
    texTotal: pf.texTotal, texAfter: pf.texAfter, texAfterWhat: pf.texAfterWhat.slice(0, 8), dataAfter: pf.dataAfter,
    ltAfterMax: Math.max(0, ...pf.lt.filter((x) => pf.off && x.s >= pf.off).map((x) => x.d)), dropsAfter: pf.gaps.filter((x) => pf.off && x.s >= pf.off).length,
    ltBefore: Math.max(0, ...pf.lt.filter((x) => !pf.off || x.s < pf.off).map((x) => x.d)),
    marks: res.ll?.marks, errs: errs.slice(0, 3), shots,
  });
  await ctx.close();
}
await browser.close();
for (const x of rows) console.log(JSON.stringify(x));
const x = rows[rows.length - 1];
console.log(`${PHONE ? '폰' : 'PC'}${COLD ? '(캐시 없음)' : ''} ${TO}: 진입→문제 화면 ${x.enter}ms (로딩 화면 ${x.gateOn}ms에 뜸, 그 전에 얼굴 칸이 보인 프레임 ${x.bareFrames}, 100% ${x.full}ms) · 두상 ${x.head} (걷힐 때 ${x.headAtOff}) · 걷힌 뒤 그림 텍스처 올리기 ${x.texAfter}회(로딩 중 ${x.texTotal - x.texAfter}회, 뼈대·모프 데이터 갱신 ${x.dataAfter}회는 제외) · 걷힌 뒤 긴 작업 최대 ${x.ltAfterMax}ms·드롭 ${x.dropsAfter}번 · 첫 자동 재생 ${x.firstPlay}ms`);
