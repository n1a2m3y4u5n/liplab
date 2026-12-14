import { chromium } from 'playwright';
const BASE = 'http://127.0.0.1:5180/design-lab/round5/web/index.html';
const W = Number(process.argv[2] || 1512), H = W < 600 ? 844 : 900;
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: W, height: H } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push('PE ' + e.message));
p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text().slice(0, 150)));
await p.goto(BASE + '#/auth/email?mode=signup', { waitUntil: 'load' });
await p.waitForTimeout(1200);
try {
  await p.fill('#au-in-email', `tu2${Date.now()}@example.com`);
  await p.fill('#au-in-name', '시험');
  await p.fill('#au-in-pw', 'Test1234!pass');
  const ag = p.locator('#au-in-agree'); if (await ag.count()) await ag.check({ force: true }).catch(()=>{});
  await p.click('#au-submit'); await p.waitForTimeout(2500);
} catch (e) { console.log('signup issue', e.message.slice(0,100)); }
console.log('after signup', await p.evaluate(() => location.hash));
const guides = await p.evaluate(() => window.liplabHowto.listGuides());
const out = [];
for (const g of guides) {
  const path = g.path;
  const concrete = path === '*' ? '/today' : path.replace(':id', '1');
  await p.evaluate(h => { location.hash = '#' + h; }, concrete);
  await p.waitForTimeout(1800);
  await p.evaluate(() => window.liplabHowto.close?.());
  await p.evaluate(({path}) => window.liplabHowto.openForPath(path, { force: true }), { path }).catch(()=>{});
  await p.waitForTimeout(500);
  const card = await p.evaluate(() => { const d = document.querySelector('.howto-dialog'); if (!d) return null; const r = d.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), hasTour: !!d.querySelector('[data-howto-tour]') }; });
  let steps = 0, shown = 0;
  if (card?.hasTour) {
    await p.click('[data-howto-tour]'); await p.waitForTimeout(700);
    for (let i = 0; i < 20; i++) {
      const tip = p.locator('.hwc-tip');
      if (!(await tip.count())) break;
      shown++;
      const ov = await p.evaluate(() => { const t = document.querySelector('.hwc-tip')?.getBoundingClientRect(); return t ? (t.left < -1 || t.right > innerWidth + 1 || t.top < -1 || t.bottom > innerHeight + 1) : false; });
      if (ov) errs.push(`tip overflow ${g.id} step ${i+1}`);
      const next = p.locator('.hwc-tip button', { hasText: /다음|끝|마치|완료/ }).last();
      if (!(await next.count())) break;
      await next.click().catch(()=>{}); await p.waitForTimeout(450);
    }
    await p.keyboard.press('Escape').catch(()=>{}); await p.waitForTimeout(200);
  }
  const st = await p.evaluate(() => window.liplabHowto.getLastStats());
  const sx = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  out.push({ id: g.id, path, defined: st?.totalDefined ?? g.steps, found: st?.found, skipped: st?.skipped, skippedTitles: st?.skippedTitles, shown, card, overflowX: sx });
  await p.evaluate(() => { window.liplabHowto.close?.(); }).catch(()=>{});
}
console.log(JSON.stringify(out, null, 0).replace(/\},\{/g, '},\n{'));
const tot = out.reduce((a, o) => ({ d: a.d + (o.defined||0), f: a.f + (o.found||0), s: a.s + (o.skipped||0) }), { d: 0, f: 0, s: 0 });
console.log('TOTAL', tot, 'screens', out.length, 'errs', errs.length); console.log(errs.slice(0, 20).join('\n'));
await b.close();
