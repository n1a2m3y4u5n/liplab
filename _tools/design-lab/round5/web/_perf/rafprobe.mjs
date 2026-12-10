import { createRequire } from 'module'; const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { webkit } = require('playwright'); const br = await webkit.launch();
const ctx = await br.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2 }); const p = await ctx.newPage();
await p.goto('about:blank');
for (let k = 0; k < 3; k++) console.log('blank raf fps', await p.evaluate(() => new Promise((res) => { let n = 0, t0 = 0; const f = (t) => { if (!t0) t0 = t; n++; if (t - t0 > 4000) res(Math.round(n * 1000 / (t - t0))); else requestAnimationFrame(f); }; requestAnimationFrame(f); })));
await br.close();
