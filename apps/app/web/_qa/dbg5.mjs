import { mk, login } from './lib.mjs';
const t = await mk('dbg5',{width:390,height:844}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
await t.go('/play/riddle'); await page.waitForTimeout(800);
for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1200}).catch(()=>{}); await page.waitForTimeout(1800);}
await page.locator('button:has-text("시작")').locator('visible=true').first().click({timeout:2500}).catch(()=>console.log('nostart'));
await page.waitForTimeout(2000);
for(let i=0;i<6;i++){
  const tl=page.locator('.gm2-tile'); console.log(await page.evaluate(()=>document.body.innerText.slice(0,170).replace(/\n+/g,' | ')));
  await tl.nth(i%3).click({timeout:2000}).catch(e=>console.log('clickfail'));
  await page.waitForTimeout(600); console.log('  after:',await page.evaluate(()=>[...document.querySelectorAll('.gm2-tile')].map(b=>b.className.replace('gm2-tile','')+(b.disabled?'[dis]':'')).join(',')), await page.evaluate(()=>(document.querySelector('.gm2-feedback')||{}).innerText));
  await page.waitForTimeout(2500);
}
await t.shot('r'); await t.browser.close();
