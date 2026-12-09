// Avatar-render validation, step 1 of 2: render the app's procedural 3D head in engine poses × augmentations, run the
// shipped Face Landmarker on every image in headless Chromium, and save the per-image measurements to
// results/avatar-features.json. Step 2 (analyse.ts, `npx vite-node`) applies the app's calibration and classifier.
//
//   node ml/mouth-mirror/render.mjs                 all classes × all conditions (~2.5k images, a few minutes)
//   node ml/mouth-mirror/render.mjs --quick         base condition only
//   node ml/mouth-mirror/render.mjs --timing        inference ms per 640×480 frame (CPU / GPU delegates)
//   node ml/mouth-mirror/render.mjs --snap          also write a few renders as PNG to the OS temp folder (not the repo)
//   node ml/mouth-mirror/render.mjs --sequences     whole utterances as 30 fps video (matched and mismatched pairs)
//
// No port is opened (requests are answered by Playwright's interception) and no image is written into the repo.
import { build } from 'vite';
import { chromium } from 'playwright';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const doTiming = args.includes('--timing');
const snap = args.includes('--snap');
const doSeq = args.includes('--sequences');

const out = mkdtempSync(join(tmpdir(), 'mouth-mirror-'));
await build({ configFile: join(here, 'harness', 'vite.config.ts'), build: { outDir: out } });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 800, height: 600 } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' || /done|cond/.test(m.text())) console.log('[page]', m.text()); });
page.on('pageerror', (e) => console.log('[page error]', e.message));
await page.route('http://harness.test/**', async (route) => {
  const p = new URL(route.request().url()).pathname;
  const file = p.startsWith('/models/') ? join(root, 'apps', 'web', 'public', p) : join(out, p === '/' ? 'index.html' : p);
  if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ status: 200, body: readFileSync(file), headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' } });
});
await page.goto('http://harness.test/index.html');
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60_000 });
const results = join(here, 'results');
mkdirSync(results, { recursive: true });

if (doSeq) {
  // what the avatar says → what the mirror's target is (analyse.ts holds the expected cues)
  const { PAIRS } = await import('./pairs.mjs');
  const list = [...new Map(PAIRS.map((p) => [`${p.say}|${p.speed}|${p.cond}`, { say: p.say, speed: p.speed, cond: p.cond }])).values()];
  const t0 = Date.now();
  const seqs = await page.evaluate((l) => window.__sequences(l), list);
  const n = seqs.reduce((a, s) => a + s.frames.length, 0);
  console.log(`rendered ${seqs.length} utterances, ${n} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  writeFileSync(join(results, 'avatar-sequences.json'), JSON.stringify({ when: new Date().toISOString(), seqs }));
} else if (doTiming) {
  const t = await page.evaluate(() => window.__timing(120));
  // a slower machine, roughly: Chromium's CPU throttling slows the page's main thread (where the WASM runs) 4×
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const throttled = await page.evaluate(() => window.__timing(60));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const all = { ...t, cpuThrottled4x: throttled };
  console.log(JSON.stringify(all, null, 2));
  const machine = `main-desk (Windows desktop, ${process.env.MM_CPU ?? 'CPU not recorded'}), headless Chromium, software WebGL (SwiftShader)`;
  writeFileSync(join(results, 'timing.json'), JSON.stringify({ when: new Date().toISOString(), machine, frame: '640x480', ...all }, null, 2));
} else {
  const snaps = snap ? ['base:ㅏ:아:clear', 'base:ㅜ:우:clear', 'base:ㅁ:마:clear', 'yaw+30:ㅣ:이:clear', 'scale0.35:ㅗ:오:clear', 'light-side:ㅓ:어:clear', 'light-dim:ㅏ:아:clear'] : [];
  const t0 = Date.now();
  const res = await page.evaluate((o) => window.__run(o), { conds: quick ? ['base'] : undefined, snap: snaps });
  console.log(`rendered ${res.rows.length} images in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  writeFileSync(join(results, quick ? 'avatar-features-quick.json' : 'avatar-features.json'), JSON.stringify({ when: new Date().toISOString(), rows: res.rows }));
  if (snap) {
    const dir = mkdtempSync(join(tmpdir(), 'mouth-mirror-snaps-'));
    for (const [k, url] of Object.entries(res.snaps)) writeFileSync(join(dir, `${k.replace(/[:+]/g, '_')}.png`), Buffer.from(url.split(',')[1], 'base64'));
    console.log('renders (not in the repo):', dir);
  }
}
await browser.close();
