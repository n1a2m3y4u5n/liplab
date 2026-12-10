import { mk, login } from './lib.mjs';
const [,,W,H,name]=process.argv;
const t = await mk(name,{width:+W,height:+H}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
const dismiss=async()=>{ for(let k=0;k<3;k++){ await page.waitForTimeout(1800); const b=page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first(); if(!(await b.isVisible().catch(()=>false))) break; await b.click({timeout:800}).catch(()=>{}); } };
await t.go('/practice/speak'); await dismiss();
const say=async(l)=>console.log(l,'|',await page.evaluate(()=>document.body.innerText.slice(0,330).replace(/\n+/g,' | ')));
for(let r=0;r<3;r++){
  await page.locator('button:has-text("말하기 시작")').locator('visible=true').first().click({timeout:3000}).catch(()=>console.log('nostart'));
  await page.waitForTimeout(3500); if(r==0) await t.shot('rec');
  await page.locator('button:has-text("멈추기"), button:has-text("멈춤"), button:has-text("끝")').locator('visible=true').first().click({timeout:3000}).catch(()=>console.log('nostop(auto?)'));
  await page.waitForTimeout(4500); await t.shot('res'+r); await say('r'+r);
  const nx=page.locator('button:has-text("다음 문장"), button:has-text("다시 말하기")').locator('visible=true');
  console.log('  next btns:',await nx.allInnerTexts());
  await page.locator('button:has-text("다음 문장")').locator('visible=true').first().click({timeout:2000}).catch(()=>{}); await page.waitForTimeout(1200);
}
const l=t.log.filter(x=>!/WebGL|preloaded|exhibit-config|Failed to load/.test(x)); if(l.length) console.log('LOG',l.slice(0,6).join('\n'));
await t.go('/records'); await dismiss(); console.log(await page.evaluate(()=>document.body.innerText.slice(0,260).replace(/\n+/g,' | ')));
await t.browser.close();
