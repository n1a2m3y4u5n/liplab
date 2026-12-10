import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire('D:/work/liplab-next/apps/web/package.json')('playwright');
const before = fs.readFileSync('_ipad/vis4.before.css', 'utf8');
const routes = ['today','practice','records','settings','play','cards','practice/review','practice/listen','practice/speak','story','rank','settings/plans','play/quiz'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
let diffs = 0, total = 0;
for (const [w,h] of [[390,844],[1440,900],[1512,900],[1920,1080]]) {
  const shots = {};
  for (const mode of ['before','after']) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    if (mode === 'before') await p.route('**/vis4.css*', (r) => r.fulfill({ body: before, contentType: 'text/css' }));
    await p.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#howto-root,.howto-scrim,.hwc-root{display:none !important} *{animation:none !important;transition:none !important}'; document.head.appendChild(st); }); });
    await p.goto('http://127.0.0.1:8765/index.html?exhibit=1&clean=1&nol=1', { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(2500);
    for (const r of routes) {
      await p.evaluate((r) => { location.hash = '#/' + r; }, r);
      await p.waitForTimeout(1800);
      (shots[r] ||= {})[mode] = await p.screenshot();
    }
    await ctx.close();
  }
  for (const r of routes) {
    total++;
    if (!shots[r].before.equals(shots[r].after)) { diffs++; console.log('DIFF', w, h, r); }
  }
}
await b.close();
console.log('regression compared', total, 'diffs', diffs);
