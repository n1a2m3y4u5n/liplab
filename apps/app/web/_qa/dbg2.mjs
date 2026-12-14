import { mk, login } from './lib.mjs';
const [,,W,H,path,ans]=process.argv;
const t = await mk('dbg2',{width:+W,height:+H}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
await t.go('/'+path); await page.waitForTimeout(2500);
for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1500}).catch(()=>{}); await page.waitForTimeout(2200);}
console.log(await page.evaluate(()=>location.hash+' '+[...document.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().width).map(b=>b.className.slice(0,25)).join(',')));const opts=page.locator('button.opt'); console.log(await opts.allInnerTexts());
await opts.nth(+ans).click(); await page.waitForTimeout(500);
console.log(await page.evaluate(()=>[...document.querySelectorAll('.opt')].map(o=>{const s=getComputedStyle(o);return o.className+' bg='+s.backgroundColor+' fg='+s.color+' bgimg='+s.backgroundImage.slice(0,40)})));
await t.shot('correct');
await t.browser.close();
