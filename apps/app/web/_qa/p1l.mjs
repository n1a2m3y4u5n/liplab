import { mk, login, btns, txt, driver } from './lib.mjs';
const t = await mk('p1-elder',{width:390,height:844});
const {page}=t; const d=driver(t);
await login(t,'qa-elder-1796901596761@example.test');
await t.go('/today'); await d.click('text=이제 보지 않기');
await d.click('a:has-text("듣기 5분 시작")'); await d.show('listen1',200);
await d.click('button:has-text("이제 보지 않기")');
await d.show('listen1b',300);
for(let i=0;i<14;i++){
  if(!/practice\/listen/.test(page.url())) break;
  // pick wrong first time (index 3 option) then right
  const opts=page.locator('button.opt, [data-opt]');
  const n=await opts.count();
  if(!n){ console.log('no opts'); break; }
  await opts.nth(i===0?3:0).click().catch(e=>console.log('optfail'));
  await page.waitForTimeout(900);
  await d.show('l'+i,260);
  await d.click('button:has-text("다음"), button:has-text("계속"), button:has-text("확인")');
}
d.flushLog();
await t.browser.close();
