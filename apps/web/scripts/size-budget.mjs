// Post-build performance budget: fails the build when the entry chunk (what every first visit downloads before
// anything renders) grows past the budget. Ratchet the numbers down as screens move out of the entry chunk.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

// 2026-12-09 baseline: entry JS 161 KB (React 19 + router + motion + icons), entry CSS 20.4 KB (most of it Pretendard's
// unicode-range @font-face table), largest route 20 KB.
const BUDGET = { entryJsGzKB: 175, entryCssGzKB: 24, routeChunkGzKB: 40, vendor3dGzKB: 190 };
// vendor3dGzKB: three.js (+ GLTFLoader, meshopt decoder, RoomEnvironment) for the 3D avatar, split into its own
// `three-*.js` chunk by vite.config.ts manualChunks. Only routes that render the head (today /lab/avatar) load it, so it
// is measured on its own instead of against the 40 KB route budget, and it must never reach the entry/preload set.
// 2026-12-09 baseline: three 0.187.0 ≈ see build log. Raise only with a decision record.
const VENDOR_3D = /^three-[\w-]+\.js$/;
// The MediaPipe WASM loader (emscripten glue, injected as a same-origin <script> by the 입모양 거울 screen once the camera
// button is pressed) is measured on its own too; the WASM binary and the model are not JS. 2026-12-09: 76 KB gzip.
const VENDOR_VISION = /^vision_wasm_internal-[\w-]+\.js$/;
const VISION_GZ_KB = 85;
const dist = new URL('../dist/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const gz = (f) => gzipSync(readFileSync(join(dist, f))).length / 1024;
const entryJs = [...html.matchAll(/<script[^>]+src="\/([^"]+\.js)"/g)].map((m) => m[1]);
const preload = [...html.matchAll(/<link rel="modulepreload"[^>]+href="\/([^"]+\.js)"/g)].map((m) => m[1]);
const entryCss = [...html.matchAll(/<link rel="stylesheet"[^>]+href="\/([^"]+\.css)"/g)].map((m) => m[1]);
const js = [...entryJs, ...preload].reduce((a, f) => a + gz(f), 0);
const css = entryCss.reduce((a, f) => a + gz(f), 0);
const entrySet = new Set([...entryJs, ...preload]);
const assets = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js'));
const chunks = assets.filter((f) => !entrySet.has(`assets/${f}`) && !VENDOR_3D.test(f) && !VENDOR_VISION.test(f)).map((f) => [f, gz(`assets/${f}`)]);
const biggest = chunks.sort((a, b) => b[1] - a[1])[0];
const vendor3d = assets.filter((f) => VENDOR_3D.test(f)).map((f) => [f, gz(`assets/${f}`)]);
const rows = [
  ['entry JS (gzip)', js, BUDGET.entryJsGzKB],
  ['entry CSS (gzip)', css, BUDGET.entryCssGzKB],
  [`largest route chunk (${biggest?.[0] ?? '-'})`, biggest?.[1] ?? 0, BUDGET.routeChunkGzKB],
  ...vendor3d.map(([f, kb]) => [`3D vendor chunk (${f}, lazy)`, kb, BUDGET.vendor3dGzKB]),
  ...assets.filter((f) => VENDOR_VISION.test(f)).map((f) => [`face tracker loader (${f}, lazy)`, gz(`assets/${f}`), VISION_GZ_KB]),
];
let fail = false;
for (const [f] of vendor3d) {
  if (entrySet.has(`assets/${f}`)) {
    fail = true;
    console.log(`✗ 3D vendor chunk ${f} is in the entry/preload set: three must load only inside a lazy route`);
  }
}
for (const [name, kb, max] of rows) {
  const over = kb > max;
  fail ||= over;
  console.log(`${over ? '✗' : '✓'} ${name}: ${kb.toFixed(1)} KB / ${max} KB`);
}
if (fail) {
  console.error('size budget exceeded: move code out of the entry chunk (route `lazy`) or raise the budget with a reason in docs/decisions.');
  process.exit(1);
}
