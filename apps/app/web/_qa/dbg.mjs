import { mk, login } from './lib.mjs';
const t = await mk('dbg',{width:1512,height:900}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
await t.go('/practice/lipread'); await page.waitForTimeout(3000);
for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1500}).catch(()=>{}); await page.waitForTimeout(2500);}
await t.shot('b');
try{ await page.locator('button.opt').nth(0).click({timeout:3000}); console.log('clicked'); }catch(e){ console.log(String(e).slice(0,900)); }
await page.waitForTimeout(2000); await t.shot('c');
await t.browser.close();
