// QA 성능(LOADFX): 3D 얼굴이 나오는 화면으로 넘어갈 때 끊김을 잰다.
// 긴 작업(50ms 넘는 메인 스레드 작업) · 프레임 드롭(rAF 간격 > 50ms) · 3D 단계 시각(window.__ll3d.marks) · 로딩 판이 보인 시간.
// 사용: node web/_qa/perf-3d-load.mjs [--base http://127.0.0.1:8831] [--from /practice] [--to /practice/lipread] [--phone] [--runs 2] [--shot 폴더]
//   --phone: CPU 4배 느리게 + 느린 4G(지연 150ms · 1.6Mbps) + 390x844. 없으면 PC(1280x800, 느림 없음).
//   서버: DEV_MODEL_DIR=… node dev/emu-proxy.mjs web 8831
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:8831'); const FROM = arg('from', '/practice'); const TO = arg('to', '/practice/lipread');
const PHONE = process.argv.includes('--phone'); const PROF = process.argv.includes('--prof'); const RUNS = Number(arg('runs', '2')); const SHOT = arg('shot', '');
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const GPU = process.argv.includes('--gpu'); // 실제 그래픽 카드(병렬 셰이더 컴파일 있음). 없으면 소프트웨어 렌더러(병렬 컴파일 없음 → 링크 대기가 크게 보인다)
const browser = await chromium.launch({ args: [...(GPU ? ['--use-angle=d3d11'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] });
const rows = [];
for (let r = 0; r < RUNS; r++) {
  const ctx = await browser.newContext(PHONE ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' } : { viewport: { width: 1280, height: 800 }, locale: 'ko-KR' });
  await ctx.addInitScript(() => {
    const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable';
    try { localStorage.setItem('liplab.usage.level', 'off'); } catch { /* */ }
    window.__pf = { lt: [], gaps: [], armed: false, t0: 0, loaderOn: 0, loaderOff: 0 };
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (window.__pf.armed) window.__pf.lt.push({ s: Math.round(e.startTime - window.__pf.t0), d: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: false }); } catch { /* */ }
    let last = 0;
    const tick = (now) => {
      const pf = window.__pf;
      if (pf.armed && last) { const g = now - last; if (g > 50) pf.gaps.push({ s: Math.round(last - pf.t0), d: Math.round(g) }); }
      if (pf.armed) {
        const ld = document.querySelector('.liplab-3d-loader, .ll3d-wait');
        if (ld && !pf.loaderOn) pf.loaderOn = Math.round(now - pf.t0);
        if (pf.loaderOn && !pf.loaderOff && (!ld || ld.classList.contains('is-done'))) pf.loaderOff = Math.round(now - pf.t0);
      }
      last = now; requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await ctx.route('**/api/**', (rt) => (/\/auth\/(session|demo)/.test(rt.request().url()) ? rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : rt.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.goto(`${BASE}/index.html?nol=1&clean=1&qa=1#${FROM}`, { waitUntil: 'load' });
  await page.waitForTimeout(PHONE ? 2500 : 1500); // 첫 화면이 자리 잡고 한가할 때 미리 받기가 돌 시간
  if (PHONE) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 125000, uploadThroughput: 0.75 * 125000 });
  }
  if (PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  await page.evaluate(() => { window.__pf.t0 = performance.now(); window.__pf.armed = true; });
  await page.evaluate((to) => { location.hash = to; }, TO);
  if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); for (const ms of [150, 700]) { await page.waitForTimeout(ms === 150 ? 150 : 550); await page.screenshot({ path: path.join(SHOT, `${PHONE ? 'phone' : 'pc'}-r${r}-${ms}ms.png`) }); } }
  await page.waitForFunction(() => window.__ll3d?.marks?.firstRender != null, null, { timeout: PHONE ? 60000 : 30000 }).catch(() => {});
  await page.waitForTimeout(4000); // PC 고화질 교체(얼굴이 뜨고 1.2초 뒤 한가할 때)까지 본다
  if (SHOT) await page.screenshot({ path: path.join(SHOT, `${PHONE ? 'phone' : 'pc'}-r${r}-ready.png`) });
  if (PROF) {
    const { profile } = await cdp.send('Profiler.stop');
    const dt = new Map(); const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    for (let i = 0; i < profile.samples.length; i++) { const n = byId.get(profile.samples[i]); const cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`; dt.set(k, (dt.get(k) || 0) + (profile.timeDeltas[i] || 0) / 1000); }
    const par = new Map(); for (const n of profile.nodes) for (const c of n.children || []) par.set(c, n);
    const hot = new Map(); for (let i = 0; i < profile.samples.length; i++) { const n = byId.get(profile.samples[i]); if (!['getProgramInfoLog', 'texSubImage3D', 'texSubImage2D', 'update'].includes(n.callFrame.functionName)) continue; let q = n; const st = []; while (q && st.length < 12) { st.push(`${q.callFrame.functionName || '(anon)'}:${q.callFrame.url.split('/').pop()}:${q.callFrame.lineNumber + 1}`); q = par.get(q.id); } const k = st.join(' < '); hot.set(k, (hot.get(k) || 0) + (profile.timeDeltas[i] || 0) / 1000); }
    for (const [k, v] of hot) console.log(`  링크 대기 ${Math.round(v)}ms @ ${k}`);
    console.log('자기 시간 상위:', [...dt].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `${Math.round(v)}ms ${k}`).join(' | '));
  }
  const res = await page.evaluate(() => ({ par: (() => { try { const c = document.createElement('canvas').getContext('webgl2'); return !!c?.getExtension('KHR_parallel_shader_compile'); } catch { return null; } })(), pf: window.__pf, marks: window.__ll3d?.marks ?? null, now: Math.round(performance.now() - window.__pf.t0) }));
  const lt = res.pf.lt; const gaps = res.pf.gaps;
  rows.push({
    run: r, par: res.par, ready: res.marks?.firstRender ?? null, marks: res.marks,
    ltN: lt.length, ltMax: Math.max(0, ...lt.map((x) => x.d)), ltSum: lt.reduce((a, x) => a + x.d, 0),
    afterLt: Math.max(0, ...lt.filter((x) => res.pf.loaderOff && x.s >= res.pf.loaderOff).map((x) => x.d)), afterDrops: gaps.filter((x) => res.pf.loaderOff && x.s >= res.pf.loaderOff).length,
    drops: gaps.length, gapMax: Math.max(0, ...gaps.map((x) => x.d)),
    loader: [res.pf.loaderOn, res.pf.loaderOff], top: [...lt].sort((a, b) => b.d - a.d).slice(0, 5),
  });
  await ctx.close();
}
await browser.close();
for (const x of rows) console.log(JSON.stringify(x));
const avg = (k) => Math.round(rows.reduce((a, x) => a + (x[k] || 0), 0) / rows.length);
console.log(`${PHONE ? '폰' : 'PC'} ${TO}: 긴 작업 최대 ${avg('ltMax')}ms · 합 ${avg('ltSum')}ms · ${avg('ltN')}개 / 프레임 드롭 ${avg('drops')}번(최대 ${avg('gapMax')}ms) / 로딩 판 걷힌 뒤: 긴 작업 최대 ${avg('afterLt')}ms · 드롭 ${avg('afterDrops')}번`);
