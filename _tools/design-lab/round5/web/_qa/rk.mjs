import { mk, login } from './lib.mjs';
const [,,W,H,name]=process.argv;
const t = await mk(name,{width:+W,height:+H}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
const dismiss=async()=>{ for(let k=0;k<3;k++){ await page.waitForTimeout(1800); const b=page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first(); if(!(await b.isVisible().catch(()=>false))) break; await b.click({timeout:800}).catch(()=>{}); } };
await t.go('/rank'); await dismiss(); await t.shot('rank');
await page.locator('a:has-text("랭킹전 시작"), button:has-text("랭킹전 시작"), button:has-text("경기 시작"), a:has-text("경기 시작")').locator('visible=true').first().click({timeout:3000}).catch(()=>console.log('nostart')); await dismiss(); 
console.log(page.url().split('#')[1]);
const T0=Date.now();
while(Date.now()-T0<130000){
  const h=page.url().split('#')[1]; if(/rank\/result/.test(h)){ console.log('result reached'); break; }
  const st=page.locator('button:has-text("시작")').locator('visible=true').first(); if(await st.isVisible().catch(()=>false)){ await st.click().catch(()=>{}); await page.waitForTimeout(2000); continue; }
  const o=page.locator('.gm1-opt:not([disabled])').locator('visible=true'); const n=await o.count(); if(n) await o.nth(Math.floor(Math.random()*n)).click({timeout:1000}).catch(()=>{});
  await page.waitForTimeout(900);
}
await page.waitForTimeout(2500); await t.shot('result');
console.log(await page.evaluate(()=>location.hash+' '+document.body.innerText.slice(0,260).replace(/\n+/g,' | ')));
await t.go('/rank/board'); await dismiss(); await t.shot('board'); console.log(await page.evaluate(()=>document.body.innerText.slice(0,200).replace(/\n+/g,' | ')));
const l=t.log.filter(x=>!/WebGL|preloaded|exhibit-config|Failed to load/.test(x)); if(l.length) console.log('LOG',l.slice(0,5).join('\n'));
await t.browser.close();
