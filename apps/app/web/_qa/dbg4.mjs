import { mk, login } from './lib.mjs';
const t = await mk('dbg4',{width:390,height:844}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
for(const g of ['quiz','ball','situation','route','twenty','hidden','riddle']){
  await t.go('/play/'+g); await page.waitForTimeout(1500);
  for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1200}).catch(()=>{}); await page.waitForTimeout(1800);}
  const s=page.locator('button:has-text("시작")').locator('visible=true').first(); await s.click({timeout:2500}).catch(()=>console.log('nostart'));
  await page.waitForTimeout(3000);
  console.log('==',g, await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.width>20&&r.top<innerHeight&&r.bottom>0}).map(b=>b.className.split(' ')[0].slice(0,18)+':'+b.innerText.trim().replace(/\n/g,' ').slice(0,12)).join(' ; ')));
}
await t.browser.close();
