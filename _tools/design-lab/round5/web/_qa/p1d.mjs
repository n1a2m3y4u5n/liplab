import { mk, signup, btns, txt } from './lib.mjs';
const t = await mk('p1-elder',{width:390,height:844});
const {page}=t;
await signup(t,'elder');
await page.click('text=내 듣기 상태 알려 주기'); await page.waitForTimeout(1000);
const step=async(label,sel)=>{ try{ await page.locator(sel).first().click({timeout:4000}); }catch(e){console.log('CLICKFAIL',sel)} await page.waitForTimeout(1500); console.log('>>',label,'|',(await txt(page,380))); console.log('   ',(await btns(page)).slice(0,12).join(' ; ')); const a=await t.audit(); if(a.hscroll) console.log('HSCROLL',a.hscroll); await t.shot(label);};
await step('o1-pick','text=보청기');
await step('o1-next','text=다음으로');
await step('o2-pick','text=입모양 함께 보기');
await step('o2-soundcheck','text=30초 듣기 확인');
for(let i=0;i<8;i++){
  const b=await btns(page);
  const target=b.find(x=>/^B\|(들려요|소리|ㅏ|아|네|들렸|알아)/.test(x)) ;
  // click first non-nav button
  const loc = page.locator('main button, [role=main] button, button').filter({hasNotText:/시안|건너|뒤로|처음/});
  const n=await loc.count(); if(!n) break;
  await loc.first().click().catch(()=>{}); await page.waitForTimeout(1500);
  console.log('>>sc'+i,'|',await txt(page,300)); console.log('   ',(await btns(page)).slice(0,10).join(' ; ')); await t.shot('sc'+i);
  if(/result|today/.test(page.url())) break;
}
console.log(t.log.filter(l=>!/preloaded/.test(l)));
await t.browser.close();
