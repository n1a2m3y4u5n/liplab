import { mk, login, driver } from './lib.mjs';
import fs from 'fs';
const [,, W, H, name] = process.argv;
const t = await mk(name,{width:+W,height:+H});
const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
await page.goto('https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html#/today'); await page.waitForTimeout(1500);
await page.locator('text=이제 보지 않기').first().click({timeout:3000}).catch(()=>{});
const src=fs.readFileSync('../routes.js','utf8');
const paths=[...src.matchAll(/path: '([^']*)'/g)].map(m=>m[1]).filter(p=>!/^\/auth|\/error/.test(p)).map(p=>p.replace(':id','1'));
for(const p of paths){
  t.log.length=0;
  await page.goto('https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html#'+p).catch(()=>{});
  await page.waitForTimeout(1800);
  await page.locator('button:has-text("이제 보지 않기")').first().click({timeout:600}).catch(()=>{}); await page.waitForTimeout(500);
  const a=await t.audit();
  const sm=a.small.filter(s=>!/시안/.test(s));
  const logs=t.log.filter(l=>!/preloaded/.test(l));
  const bad=a.hscroll>0||a.empty||sm.length||logs.length;
  console.log((bad?'!! ':'ok ')+p+' → '+page.url().split('#')[1]+(a.hscroll>0?' HSCROLL'+a.hscroll:'')+(a.empty?' EMPTY':'')+(sm.length?' small:'+sm.join(','):'')+(logs.length?' LOG:'+logs.join(' / ').slice(0,300):''));
  await page.screenshot({path:`${'D:/work/liplab-next/_tools/design-lab/round5/web/_qa/'+name}/${p.replace(/\//g,'_')}.png`});
}
await t.browser.close();
