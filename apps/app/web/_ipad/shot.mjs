import { createRequire } from 'module';
const { chromium } = createRequire('D:/work/liplab-next/apps/web/package.json')('playwright');
const [, , tag, sizes, routes] = process.argv;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const sz of sizes.split(',')) {
  const [w, h] = sz.split('x').map(Number);
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#howto-root,.howto-scrim,.hwc-root{display:none !important}'; document.head.appendChild(st); }); });
  await p.goto('http://127.0.0.1:8765/index.html?exhibit=1&clean=1&nol=1', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2500);
  for (const r of routes.split(',')) {
    await p.evaluate((r) => { location.hash = '#/' + r; }, r);
    await p.waitForTimeout(2000);
    await p.screenshot({ path: `_ipad/s/${tag}-${w}x${h}${r.replace(/\//g, '_')}.png` });
  }
  await ctx.close();
}
await b.close();
