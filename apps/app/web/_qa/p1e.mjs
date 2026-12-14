import { mk, signup, btns, txt, driver } from './lib.mjs';
const t = await mk('p1-elder',{width:390,height:844});
const {page}=t; const d=driver(t);
await signup(t,'elder');
await page.click('text=내 듣기 상태 알려 주기'); await page.waitForTimeout(1000);
await d.click('text=보청기'); await d.click('text=다음으로'); await d.click('text=입모양 함께 보기'); await d.click('text=30초 듣기 확인');
await d.show('sc-start');
await d.click('text=소리 듣기'); await d.show('sc-played');
for(let i=0;i<3;i++){ await d.click('button:has-text("사"), button:has-text("1 ")'); await d.show('sc-ans'+i); d.flushLog(); }
for(let i=0;i<6;i++){ if(/result/.test(page.url())) break; await d.click('button:has-text("소리 듣기")'); await d.click('main button:has-text("1")'); await d.show('sc-x'+i); }
d.flushLog();
await t.browser.close();
