import { mk, login } from './lib.mjs';
const t = await mk('dbg7',{width:390,height:844}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
await t.go('/settings/account'); await page.waitForTimeout(1500);
for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1200}).catch(()=>{}); await page.waitForTimeout(1500);}
await t.shot('acct'); console.log(await page.evaluate(()=>{const r=[...document.querySelectorAll('.dc1-done-rows .row, .dc1-done-rows > *')][0]; const e=[...document.querySelectorAll('.dc1-done-rows > *')][0]; return e.outerHTML.slice(0,700)+'\n'+getComputedStyle(e).display+' '+getComputedStyle(e).flexDirection+' '+getComputedStyle(e).position}));
console.log(await page.evaluate(()=>document.querySelector('.dc1-panel [class*=au-acct]')?.outerHTML.slice(0,200)));
await t.browser.close();
