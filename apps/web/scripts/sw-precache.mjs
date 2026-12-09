// Post-build: write dist/sw-precache.json listing every built asset so the service worker can make all
// screens (including lazy route chunks) available offline after the first visit. Runs after `vite build`.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';

const dist = new URL('../dist/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SKIP = /(^|\/)(sw\.js|sw-precache\.json|.*\.map)$/;
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else files.push('/' + relative(dist, p).split(sep).join('/'));
  }
})(dist);
// fonts are many small unicode-range subsets: precache only the ones the browser asks for (cache-first at runtime)
// the 3D vendor chunk (three.js, ~150 KB gzip) only serves the dev-model avatar lab: fetched on demand, never precached
// the 입모양 거울 face tracker (MediaPipe WASM ~11 MB, its loader, the 3.6 MB model) likewise only when that screen starts
const ON_DEMAND = /^\/assets\/(three-[\w-]+\.js|vision_wasm_internal-[\w-]+\.(js|wasm))$|^\/models\//;
const list = files.filter((f) => !SKIP.test(f) && !ON_DEMAND.test(f) && !/\.woff2?$/.test(f) && f !== '/index.html').sort();
const version = createHash('sha256').update(list.join('\n')).digest('hex').slice(0, 12);
const fonts = files.filter((f) => /\.woff2?$/.test(f)).sort();
writeFileSync(join(dist, 'sw-precache.json'), JSON.stringify({ version, files: ['/', ...list], fonts }));
// stamp the version into sw.js so every build with different assets installs a new worker
const swPath = join(dist, 'sw.js');
writeFileSync(swPath, readFileSync(swPath, 'utf8').replace('__PRECACHE_VERSION__', version));
const kb = Math.round(list.reduce((a, f) => a + statSync(join(dist, f.slice(1))).size, 0) / 1024);
console.log(`sw-precache: ${list.length + 1} files, ${kb} KB, version ${version}`);
