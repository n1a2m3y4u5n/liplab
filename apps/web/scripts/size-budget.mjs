// Post-build performance budget: fails the build when the entry chunk (what every first visit downloads before
// anything renders) grows past the budget. Ratchet the numbers down as screens move out of the entry chunk.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

// 2026-12-09 baseline: entry JS 161 KB (React 19 + router + motion + icons), entry CSS 20.4 KB (most of it Pretendard's
// unicode-range @font-face table), largest route 20 KB.
const BUDGET = { entryJsGzKB: 175, entryCssGzKB: 24, routeChunkGzKB: 40 };
const dist = new URL('../dist/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const gz = (f) => gzipSync(readFileSync(join(dist, f))).length / 1024;
const entryJs = [...html.matchAll(/<script[^>]+src="\/([^"]+\.js)"/g)].map((m) => m[1]);
const preload = [...html.matchAll(/<link rel="modulepreload"[^>]+href="\/([^"]+\.js)"/g)].map((m) => m[1]);
const entryCss = [...html.matchAll(/<link rel="stylesheet"[^>]+href="\/([^"]+\.css)"/g)].map((m) => m[1]);
const js = [...entryJs, ...preload].reduce((a, f) => a + gz(f), 0);
const css = entryCss.reduce((a, f) => a + gz(f), 0);
const entrySet = new Set([...entryJs, ...preload]);
const chunks = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js') && !entrySet.has(`assets/${f}`)).map((f) => [f, gz(`assets/${f}`)]);
const biggest = chunks.sort((a, b) => b[1] - a[1])[0];
const rows = [
  ['entry JS (gzip)', js, BUDGET.entryJsGzKB],
  ['entry CSS (gzip)', css, BUDGET.entryCssGzKB],
  [`largest route chunk (${biggest?.[0] ?? '-'})`, biggest?.[1] ?? 0, BUDGET.routeChunkGzKB],
];
let fail = false;
for (const [name, kb, max] of rows) {
  const over = kb > max;
  fail ||= over;
  console.log(`${over ? '✗' : '✓'} ${name}: ${kb.toFixed(1)} KB / ${max} KB`);
}
if (fail) {
  console.error('size budget exceeded: move code out of the entry chunk (route `lazy`) or raise the budget with a reason in docs/decisions.');
  process.exit(1);
}
