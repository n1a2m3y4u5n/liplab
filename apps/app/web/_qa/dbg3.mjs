import { mk, login, txt } from './lib.mjs';
const t = await mk('dbg3',{width:390,height:844}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
await t.go('/play/quiz'); await page.waitForTimeout(2000);
for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1500}).catch(()=>{}); await page.waitForTimeout(2200);}
await page.locator('button:has-text("60초 연습 시작")').click(); 
for(const s of [2,6,12]){ await page.waitForTimeout(s*700); console.log(await txt(page,160)); }
await t.shot('q'); console.log(t.log.filter(x=>!/WebGL/.test(x)));
await t.browser.close();
