import { launch, open, go } from './polish2-lib.mjs';
const b = await launch();
for (const [w,h,sc] of [[1024,768,100],[1100,800,100],[1180,820,100],[1280,800,100],[1288,720,100],[1440,900,100],[1440,900,150],[1440,900,200],[834,1112,100],[360,640,100],[390,844,200]]) {
  const { page } = await open(b, { w, h });
  await page.addInitScript((s) => { try { const p = JSON.parse(localStorage.getItem('liplab.dc1.v1')||'{}'); p.prefs = { ...(p.prefs||{}), size: String(s) }; localStorage.setItem('liplab.dc1.v1', JSON.stringify(p)); } catch {} }, sc);
  await go(page, 'http://127.0.0.1:5342', '/today'); await page.reload(); await page.waitForTimeout(1200);
  let r = await page.evaluate(() => { const hd = [...document.querySelectorAll('.nt-board__head')].find(e => e.offsetParent); if (!hd) return null; const a = hd.querySelector('.nt-board__league').getBoundingClientRect(), c = hd.querySelector('.nt-board__all').getBoundingClientRect(); return { headH: Math.round(hd.getBoundingClientRect().height), wrapped: c.top > a.bottom - 4, scale: document.documentElement.dataset.textScale }; });
  if (!r) { await page.locator('button:has-text("새싹 리그")').first().click().catch(()=>{}); await page.waitForTimeout(700);
    r = await page.evaluate(() => { const t = document.querySelector('#nt3-league-h'); const hd = document.querySelector('.nt3-sheet .nt-board__head'); return { sheet: true, titleH: Math.round(t?.getBoundingClientRect().height||0), headH: Math.round(hd?.getBoundingClientRect().height||0), scale: document.documentElement.dataset.textScale }; });
    await page.screenshot({ path: `D:/work/liplab-app-builds/polish-shots/POLISH2/explore/league-${w}-${sc}.png` }); }
  else await page.screenshot({ path: `D:/work/liplab-app-builds/polish-shots/POLISH2/explore/league-${w}-${sc}.png` });
  console.log(w, h, sc, JSON.stringify(r));
}
await b.close();
