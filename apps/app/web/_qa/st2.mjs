import { mk, login, driver } from './lib.mjs';
const [,,W,H,name]=process.argv;
const t = await mk(name,{width:+W,height:+H}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
const dismiss=async()=>{ for(let k=0;k<3;k++){ await page.waitForTimeout(1800); const b=page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first(); if(!(await b.isVisible().catch(()=>false))) break; await b.click({timeout:800}).catch(()=>{}); } };
await t.go('/story/intro?s=1&ep=1'); await dismiss();
await page.locator('a:has-text("이야기 시작")').locator('visible=true').first().click(); await dismiss();
let prev='', kinds=new Set();
for(let i=0;i<120;i++){
  const h=page.url().split('#')[1]; if(!/story\/play/.test(h)){ console.log('left to',h); break; }
  const prog=await page.evaluate(()=>(document.body.innerText.match(/\d+\/15/)||[''])[0]);
  const sig=await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.width>20&&r.top<innerHeight&&!b.disabled}).map(b=>b.innerText.trim().slice(0,10)).filter(x=>x&&!/듣기$|시안|배 느리게/.test(x)).join('/'));
  if(sig!==prev){ console.log(i,prog,'|',sig.slice(0,150)); prev=sig; }
  const order=['button:has-text("마침 보기")','a:has-text("마침 보기")','button:has-text("다음 장면으로")','button:has-text("다음으로")','button:has-text("결과")','a:has-text("결과")','button:has-text("다음 대사")','button:has-text("에피소드")','button:has-text("마치기")','button:has-text("완료")','button:has-text("열기")','button:has-text("제출")','button:has-text("확인")','.st-opt-btn:not([disabled])','button:has-text("말하기")','button:has-text("녹음")','button:has-text("마이크")'];
  let done=false;
  for(const sel of order){ const l=page.locator(sel).locator('visible=true').first(); if(await l.isVisible().catch(()=>false)){ await l.click({timeout:1500}).catch(()=>{}); done=true; if(i%10==0) await t.shot('s'+i); break; } }
  await page.waitForTimeout(done?1200:1800);
}
await t.shot('end'); const l=t.log.filter(x=>!/WebGL|preloaded|exhibit-config|Failed to load/.test(x)); if(l.length) console.log('LOG',l.slice(0,5).join('\n'));
console.log(await page.evaluate(()=>location.hash+' '+document.body.innerText.slice(0,250).replace(/\n+/g,' | ')));
await t.browser.close();
