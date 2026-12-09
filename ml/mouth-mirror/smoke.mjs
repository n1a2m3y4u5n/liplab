// End-to-end smoke test of the shipped screen, port-free: build the app (production CSP <meta> included), serve it via
// Playwright request interception on https://app.test, feed Chromium's fake camera a Y4M made from avatar renders
// (2.5 s resting mouth, 0.5 s ㅏ, 1.5 s rest, looped), press the camera button on /practice/speak/mirror and wait for
// the cue. Checks: no CSP violation, no request leaves the origin, nothing is POSTed, the camera track ends when the
// screen is left. Screenshots (phone + desktop) and the Y4M go to the OS temp folder only, never into the repo.
//
//   node ml/mouth-mirror/smoke.mjs
import { build } from 'vite';
import { chromium } from 'playwright';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, openSync, writeSync, closeSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const web = join(root, 'apps', 'web');
const tmp = mkdtempSync(join(tmpdir(), 'mouth-mirror-smoke-'));
const W = 640;
const H = 480;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const serve = (dir) => async (route) => {
  const p = decodeURIComponent(new URL(route.request().url()).pathname);
  let file = p.startsWith('/models/') ? join(web, 'public', p) : join(dir, p === '/' ? 'index.html' : p);
  if (!existsSync(file) || !extname(file)) file = join(dir, 'index.html'); // SPA routes
  return route.fulfill({ status: 200, body: readFileSync(file), headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' } });
};

// 1. avatar frames → Y4M (I420, BT.601)
const harnessOut = join(tmp, 'harness');
await build({ configFile: join(here, 'harness', 'vite.config.ts'), build: { outDir: harnessOut }, logLevel: 'warn' });
let browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
await page.route('http://harness.test/**', serve(harnessOut));
await page.goto('http://harness.test/index.html');
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60_000 });
const rest = Buffer.from(await page.evaluate(() => window.__frame('#', '')), 'base64');
const ah = Buffer.from(await page.evaluate(() => window.__frame('아', 'ㅏ')), 'base64');
await browser.close();
function i420(rgba) {
  const y = Buffer.alloc(W * H);
  const u = Buffer.alloc((W * H) / 4);
  const v = Buffer.alloc((W * H) / 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = (j * W + i) * 4;
      const [r, g, b] = [rgba[k], rgba[k + 1], rgba[k + 2]];
      y[j * W + i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      if (j % 2 === 0 && i % 2 === 0) {
        const c = (j / 2) * (W / 2) + i / 2;
        u[c] = Math.max(0, Math.min(255, Math.round(128 - 0.168736 * r - 0.331264 * g + 0.5 * b)));
        v[c] = Math.max(0, Math.min(255, Math.round(128 + 0.5 * r - 0.418688 * g - 0.081312 * b)));
      }
    }
  return Buffer.concat([y, u, v]);
}
const y4m = join(tmp, 'camera.y4m');
const fd = openSync(y4m, 'w');
writeSync(fd, `YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`);
const [fr, fa] = [i420(rest), i420(ah)];
for (const [f, n] of [[fr, 75], [fa, 15], [fr, 45]]) for (let k = 0; k < n; k++) writeSync(fd, 'FRAME\n'), writeSync(fd, f);
closeSync(fd);

// 2. the production build
const appOut = join(tmp, 'app');
await build({ root: web, configFile: join(web, 'vite.config.ts'), build: { outDir: appOut, emptyOutDir: true }, logLevel: 'warn' });
const meta = readFileSync(join(appOut, 'index.html'), 'utf8').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
console.log('CSP <meta>:', meta ?? 'MISSING');

// 3. the screen, with a fake camera
browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`],
});
const shots = join(tmp, 'shots');
mkdirSync(shots);
const report = {};
for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport, permissions: ['camera'] });
  page = await ctx.newPage();
  const requests = [];
  page.on('request', (r) => requests.push(`${r.method()} ${r.url()}`));
  page.on('pageerror', (e) => console.log(`[${name} page error]`, e.message));
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    window.__tracks = [];
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await gum(c);
      window.__tracks.push(...s.getTracks());
      return s;
    };
  });
  await page.route('https://app.test/**', serve(appOut));
  await page.goto('https://app.test/practice/speak/mirror');
  await page.getByRole('button', { name: '카메라 켜기' }).click({ timeout: 20_000 });
  const t0 = Date.now();
  let status = '';
  const seen = new Set();
  let cues = [];
  while (Date.now() - t0 < 60_000) {
    status = (await page.locator('[role=status]').first().textContent()) ?? '';
    seen.add(status);
    cues = await page.locator('ol li').allTextContents();
    if (cues.length) break;
    await page.waitForTimeout(250);
  }
  await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });
  const csp = await page.evaluate(() => window.__csp);
  // leave the screen through its back link: the camera must be released
  await page.getByRole('link', { name: '말하기' }).first().click();
  await page.waitForURL('**/practice/speak');
  await page.waitForTimeout(300);
  const tracks = await page.evaluate(() => window.__tracks.map((t) => t.readyState));
  const foreign = requests.filter((r) => !r.includes('https://app.test/'));
  const posts = requests.filter((r) => !r.startsWith('GET '));
  report[name] = { secondsToCue: cues.length ? +((Date.now() - t0) / 1000).toFixed(1) : null, cues, statuses: [...seen], csp, foreign, posts, tracksAfterLeaving: tracks };
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 2));
console.log('screenshots:', shots);
const ok = Object.values(report).every((r) => r.cues.length && !r.csp.length && !r.foreign.length && !r.posts.length && r.tracksAfterLeaving.every((s) => s === 'ended'));
writeFileSync(join(here, 'results', 'smoke.json'), JSON.stringify({ when: new Date().toISOString(), csp: meta, ok, report }, null, 2));
console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED');
process.exit(ok ? 0 : 1);
