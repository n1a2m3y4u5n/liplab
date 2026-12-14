import { mk, login, btns, txt, driver } from './lib.mjs';
const t = await mk('p2-worker',{width:1512,height:900});
const {page}=t; const d=driver(t);
await login(t,'qa-elder-1796901596761@example.test');
const dismiss=async()=>{ for(let k=0;k<3;k++){ await page.waitForTimeout(2600); const b=page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first(); if(!(await b.isVisible().catch(()=>false))) break; await b.click({timeout:800}).catch(()=>{}); } await page.waitForTimeout(3500); };
const visit=async(h,label,n=260)=>{ await t.go(h); await dismiss(); await d.show(label,n); d.flushLog(); };
await visit('/practice/lipread','lipread');
for(let i=0;i<9;i++){ if(!/lipread/.test(page.url())) {console.log('left to',page.url());break;} const o=page.locator('button.opt'); await o.nth(i%2).click({timeout:3000}).catch(()=>console.log('optfail')); await page.waitForTimeout(2200); if(i<2||i>6) await d.show('lip'+i,200); }
await d.show('lip-end',300);
await visit('/practice/lipread/compare','compare');
await d.click('button:has-text("재생"), button:has-text("소리")'); await d.show('compare2',200);
await visit('/practice/speak','speak');
await d.click('button:has-text("말하기 시작")'); await page.waitForTimeout(3000); await d.show('speak-rec',300);
await d.click('button:has-text("멈춤"), button:has-text("끝내기"), button:has-text("완료"), button:has-text("정지"), button:has-text("그만")'); await page.waitForTimeout(3000); await d.show('speak-res',400);
d.flushLog();
await t.browser.close();
