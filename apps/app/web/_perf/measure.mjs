// 사용: node measure.mjs <chromium|webkit> <w> <h> <cpu> <base> <out.json> [query] [secs=10] [--warm]
import { createRequire } from 'module';
const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { chromium, webkit } = require('playwright');
import fs from 'fs';
const [bt, W, H, CPU, BASE, OUT, QUERY = '', SECS = '10'] = process.argv.slice(2);
const warm = process.argv.includes('--warm');
const br = await (bt === 'webkit' ? webkit : chromium).launch(bt === 'webkit' ? {} : { args: process.env.GPU === 'sw' ? ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const ctx = await br.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 2, hasTouch: true, ...(process.env.UA === 'desktop' ? {} : { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15' }) });
const errs = [];
if (process.env.CORES) await ctx.addInitScript(`Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>${+process.env.CORES}})`);
const run = async (label) => {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => errs.push('pageerror ' + String(e).slice(0, 160)));
  let cdp = null;
  if (bt === 'chromium') { cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable'); if (+CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +CPU }); }
  const t0 = Date.now();
  await page.goto(`${BASE}/_perf/stage.html?${QUERY}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__perf?.ready || window.__perf?.states?.some((s) => s.startsWith('fail')), null, { timeout: 90000, polling: 50 });
  const ready = await page.evaluate(() => window.__perf.ready - 0);
  const settle = 600; // 첫 프레임 직후 업그레이드(고화질 교체) 포함해 안정될 때까지 구간 측정
  await page.waitForTimeout(+SECS * 1000);
  const r = await page.evaluate(() => {
    const f = window.__perf.frames.slice(5); let acc = 0; const worst = f.map((g) => ((acc += g), [Math.round(acc), Math.round(g)])).sort((a, b) => b[1] - a[1]).slice(0, 6); const s = [...f].sort((a, b) => a - b);
    const avg = f.reduce((a, b) => a + b, 0) / (f.length || 1);
    const worst1 = s.slice(Math.floor(s.length * 0.99));
    const w1 = worst1.reduce((a, b) => a + b, 0) / (worst1.length || 1);
    const res = performance.getEntriesByType('resource').map((e) => ({ n: e.name.split('/').pop(), b: e.transferSize || 0 }));
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return { worst, n: f.length, fpsAvg: +(1000 / avg).toFixed(1), fps1pct: +(1000 / w1).toFixed(1), long: window.__perf.long, longMax: Math.max(0, ...window.__perf.long),
      bytes: res.reduce((a, b) => a + b.b, 0), glb: res.filter((e) => /glb/.test(e.n)).map((e) => `${e.n}:${(e.b / 1e6).toFixed(1)}MB`),
      heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, gpu: gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
      states: window.__perf.states, ll: window.__ll3d };
  });
  await page.screenshot({ path: OUT.replace('.json', `-${label}.png`) });
  const out = { label, browser: bt, vp: `${W}x${H}`, cpu: +CPU, query: QUERY, readyMs: Math.round(ready), ...r };
  await page.close();
  return out;
};
const results = [await run('cold')];
if (warm) results.push(await run('warm'));
fs.writeFileSync(OUT, JSON.stringify({ results, errs }, null, 1));
console.log(JSON.stringify(results.map((r) => ({ ...r, long: r.long.length + ' tasks' })), null, 1)); console.log('errors', errs.length, errs.slice(0, 3));
await br.close();
