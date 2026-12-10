import { mk, login } from './lib.mjs';
const t = await mk('dbg6',{width:390,height:844}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
await t.go('/story/play?s=1&ep=1'); await page.waitForTimeout(800);
for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1200}).catch(()=>{}); await page.waitForTimeout(1800);}
// fast-forward: loop clicking
for(let i=0;i<60;i++){ for(const sel of ['button:has-text("다음 장면으로")','button:has-text("다음으로")','button:has-text("다음 대사")','button:has-text("열기")','.st-opt-btn:not([disabled])']){ const l=page.locator(sel).locator('visible=true').first(); if(await l.isVisible().catch(()=>false)){ await l.click({timeout:1000}).catch(()=>{}); break;} } await page.waitForTimeout(700); if(await page.locator('button:has-text("화 마침 보기")').isVisible().catch(()=>false)) break; }
console.log(await page.evaluate(()=>location.hash));
await page.locator('button:has-text("화 마침 보기")').first().click(); await page.waitForTimeout(2000); console.log('A',await page.evaluate(()=>location.hash+' '+document.body.innerText.slice(0,100).replace(/\n+/g,' | ')));
await t.shot('a');
await t.go('/story/play?s=1&ep=1');
await t.browser.close();
