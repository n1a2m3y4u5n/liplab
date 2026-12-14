import { mk, login } from './lib.mjs';
const [,,W,H,name]=process.argv;
const t = await mk(name,{width:+W,height:+H}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
const dismiss=async()=>{ for(let k=0;k<3;k++){ await page.waitForTimeout(1800); const b=page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first(); if(!(await b.isVisible().catch(()=>false))) break; await b.click({timeout:800}).catch(()=>{}); } };
for(const [p,ans] of [['practice/listen',0],['practice/lipread',0],['practice/review',0]]){
  await t.go('/'+p); await dismiss();
  const prog=await page.evaluate(()=>(document.body.innerText.match(/\d+\s*\/\s*\d+/)||[''])[0]);
  const o=page.locator('button.opt'); await o.nth(ans).click({timeout:3000}).catch(()=>console.log(p,'optfail'));
  await page.waitForTimeout(400);
  const st=await page.evaluate(()=>[...document.querySelectorAll('.opt')].map(b=>{const s=getComputedStyle(b);return (b.className.replace('opt','').trim()||'-')+':'+(s.backgroundColor===s.color?'SAMECOLOR':'ok')}).join(' '));
  console.log(name,p,'start',prog,'|',st);
}
const l=t.log.filter(x=>!/WebGL|preloaded|exhibit-config|Failed to load/.test(x)); if(l.length) console.log('LOG',l.slice(0,4).join('\n'));
await t.browser.close();
