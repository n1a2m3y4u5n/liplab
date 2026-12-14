import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire('D:/work/liplab-next/apps/web/package.json')('playwright');
const tag = process.argv[2] || 'before';
const only = process.argv[3] ? process.argv[3].split(',') : null;
const BASE = 'http://127.0.0.1:8765/index.html?exhibit=1&clean=1&nol=1';
const src = fs.readFileSync('../routes.js', 'utf8');
let routes = [...src.matchAll(/path: '([^']+)'/g)].map((m) => m[1]).filter((r) => !r.includes(':id') && !r.startsWith('/auth') && !r.startsWith('/onboarding'));
routes.push('/help/inquiries/1');
if (only) routes = routes.filter((r) => only.includes(r));
const SIZES = process.env.SIZES ? process.env.SIZES.split(',').map((s) => s.split('x').map(Number)) : [[820,1180],[834,1194],[1024,1366],[1180,820],[1194,834],[1366,1024],[1024,768]];
const shotRoutes = new Set(['/today','/practice','/records','/settings','/practice/review','/practice/lipread','/practice/listen','/play','/cards']);
const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const out = [];
for (const [w, h] of SIZES) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  let errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 100)));
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|favicon|net::/.test(m.text()) && errs.push(m.text().slice(0, 100)));
  await p.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#howto-root,.howto-scrim,.hwc-root{display:none !important}'; document.head.appendChild(st); }); });
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3000);
  for (const r of routes) {
    errs = [];
    await p.evaluate((r) => { location.hash = '#' + r; }, r);
    await p.waitForTimeout(r.includes('lipread') || r.includes('play') ? 2500 : 1200);
    const m = await p.evaluate(() => {
      const H = innerHeight, W = innerWidth;
      const sc = document.scrollingElement;
      let low = 0, clip = 0;
      const nav = [...document.querySelectorAll('nav, [class*=tabbar], [class*=side]')];
      for (const el of document.body.querySelectorAll('main *, [class*=screen] *')) {
        const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
        const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
        if (nav.some((n) => n.contains(el))) continue;
        if (r.bottom <= H + 2 && r.bottom > low && (el.children.length === 0 || el.tagName === 'svg' || el.tagName === 'CANVAS')) low = r.bottom;
        if (cs.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && cs.overflowX === 'hidden' && el.children.length) clip++;
      }
      return { ox: sc.scrollWidth - W, oy: sc.scrollHeight - H, low: Math.round(low), H, clip };
    });
    const blank = m.H - m.low;
    out.push({ r, w, h, ...m, blank, errs: errs.length });
    if (shotRoutes.has(r)) await p.screenshot({ path: `s/${tag}-${w}x${h}${r.replace(/\//g, '_')}.png` });
  }
  await ctx.close();
}
await b.close();
fs.writeFileSync(`audit-${tag}.json`, JSON.stringify(out));
const bad = out.filter((o) => o.ox > 0 || o.errs || o.blank > o.H * 0.25);
console.log('rows', out.length, 'bad', bad.length);
for (const o of bad.slice(0, 80)) console.log(`${o.w}x${o.h} ${o.r} ox${o.ox} oy${o.oy} blank${o.blank} err${o.errs}`);
