import { mk, txt, driver } from './lib.mjs';
const [,,W,H,name]=process.argv;
const t = await mk(name,{width:+W,height:+H}); const {page}=t; const d=driver(t);
await page.goto('https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html?exhibit=1#/today'); await page.waitForTimeout(4000);
await d.show('home',350); d.flushLog();
for(const h of ['/practice','/cards','/records','/play','/settings','/settings/account','/auth','/practice/listen']){
  await page.goto('https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html?exhibit=1#'+h); await page.waitForTimeout(2500);
  console.log(h,'→',await txt(page,200)); const a=await t.audit(); if(a.hscroll>0) console.log('  HSCROLL',a.hscroll); await t.shot(h.replace(/\//g,'_')); d.flushLog();
}
await t.browser.close();
