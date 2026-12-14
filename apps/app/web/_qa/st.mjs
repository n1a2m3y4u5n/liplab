import { mk, login, driver } from './lib.mjs';
const [,,W,H,name]=process.argv;
const t = await mk(name,{width:+W,height:+H}); const {page}=t; const d=driver(t);
await login(t,'qa-elder-1796901596761@example.test');
const dismiss=async()=>{ for(let k=0;k<3;k++){ await page.waitForTimeout(1800); const b=page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first(); if(!(await b.isVisible().catch(()=>false))) break; await b.click({timeout:800}).catch(()=>{}); } };
await t.go('/story'); await dismiss(); await d.show('story',300);
await d.click('text=1화 이어 보기'); await dismiss(); await d.show('intro',300);
await d.click('a:has-text("이야기 시작")'); await dismiss(); 
for(let i=0;i<70;i++){
  const h=page.url().split('#')[1]; if(!/story\/play/.test(h)){ console.log('left to',h); break; }
  const txt=await page.evaluate(()=>document.body.innerText.slice(0,200).replace(/\n+/g,' | '));
  const btns=await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.width>20&&r.height>20&&r.top<innerHeight&&r.bottom>0&&!b.disabled}).map(b=>b.className.split(' ')[0]+':'+b.innerText.trim().replace(/\n/g,' ').slice(0,14)));
  if(i<70) console.log(i,txt.slice(0,110),'\n    ',btns.join(' ; ').slice(0,260));
  if(i%6===0) await t.shot('st'+i);
  const opt=page.locator('.st-opt-btn:not([disabled]), .st-choice:not([disabled]), .st-quiz-opt:not([disabled])').locator('visible=true');
  if(await opt.count()) await opt.nth(i%2).click().catch(()=>{});
  else { const nx=page.locator('button:has-text("열기"), button:has-text("다음 대사"), button:has-text("다음"), button:has-text("계속"), button:has-text("확인"), button:has-text("제출"), button:has-text("완료")').locator('visible=true').first(); if(await nx.isVisible().catch(()=>false)) await nx.click().catch(()=>{}); }
  await page.waitForTimeout(1300);
}
await t.shot('end'); d.flushLog(); console.log(await page.evaluate(()=>location.hash+' '+document.body.innerText.slice(0,200).replace(/\n+/g,' | ')));
await t.browser.close();
