import { mk, login } from './lib.mjs';
const t = await mk('lo',{width:1512,height:900}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
await t.go('/settings/account'); await page.waitForTimeout(1500);
for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1200}).catch(()=>{}); await page.waitForTimeout(1500);}
console.log(await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().width).map(b=>b.innerText.trim().slice(0,14))));
await page.locator('button:has-text("로그아웃")').locator('visible=true').first().click(); await page.waitForTimeout(1200); await t.shot('dlg'); await page.locator('[role=dialog] button:has-text("로그아웃"), .modal button:has-text("로그아웃"), dialog button:has-text("로그아웃")').locator('visible=true').last().click(); await page.waitForTimeout(2500);
console.log(page.url().split('#')[1], await page.evaluate(()=>document.body.innerText.slice(0,200).replace(/\n+/g,' | ')));
await t.shot('lo'); 
await page.goto(page.url().split('#')[0]+'#/today'); await page.waitForTimeout(2000); console.log('today:',page.url().split('#')[1]);
console.log(await page.evaluate(async()=>{const r=await fetch('/api/v1/auth/session');return r.status}));
console.log(t.log.filter(x=>!/WebGL|exhibit|Failed/.test(x)));
await t.browser.close();
