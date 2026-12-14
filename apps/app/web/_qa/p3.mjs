import { mk, login, txt } from './lib.mjs';
const [,,W,H,name,...games]=process.argv;
const t = await mk(name,{width:+W,height:+H}); const {page}=t;
await login(t,'qa-elder-1796901596761@example.test');
for(const g of games){
  t.log.length=0;
  await t.go('/play/'+g); await page.waitForTimeout(800);
  for(let k=0;k<3;k++){ await page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first().click({timeout:1200}).catch(()=>{}); await page.waitForTimeout(1800);}
  await t.shot(g+'-0');
  const s=page.locator('button:has-text("시작")').locator('visible=true').first(); await s.click({timeout:2500}).catch(()=>console.log(' nostart'));
  await page.waitForTimeout(2500);
  let steps=0, ended=false;
  const T0=Date.now(); for(let i=0;i<200;i++){ if(Date.now()-T0>75000) break; const fin=await page.evaluate(()=>/마쳤어요|마쳤|결과가 나왔|끝났어요|경기 결과|도전 끝|정리해|다시 도전/.test(document.body.innerText.slice(0,400))&&!/시작$/.test(document.body.innerText.slice(0,30))); if(fin){ ended=true; break; }
    const h=page.url().split('#')[1]; if(!/^\/play\//.test(h)){ console.log(' left to',h); ended=true; break; }
    if(g==='ball'){ const pad=page.locator('.gm1-hold-pad'); const bb=await pad.boundingBox().catch(()=>null); if(bb){ await page.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); await page.waitForTimeout(300);} }
    const done=page.locator('button:has-text("다음"), button:has-text("결과 보기"), button:has-text("한 판 더"), button:has-text("다시 하기")').locator('visible=true').first();
    const opt=page.locator('.gm1-opt:not([disabled]), .gm2-tile:not([disabled]), .gm2-q-btn:not([disabled])').locator('visible=true');
    const n=await opt.count();
    if(n){ await opt.nth(Math.floor(Math.random()*n)).click({timeout:1500}).catch(()=>{}); steps++; }
    else if(g==='hidden'){ const sp=page.locator('.gm2-spot, .gm2-hit, [data-spot]').locator('visible=true'); if(await sp.count()){ await sp.first().click({timeout:1500}).catch(()=>{}); steps++; } }
    await page.waitForTimeout(1100);
    if(await done.isVisible().catch(()=>false)){ const lbl=await done.innerText(); if(/결과 보기/.test(lbl)){} else await done.click({timeout:1500}).catch(()=>{}); await page.waitForTimeout(600); }
  }
  await t.shot(g+'-end');
  const a=await t.audit();
  console.log('==',g,'steps',steps,'ended',ended,'|',page.url().split('#')[1],'|',await page.evaluate(()=>document.body.innerText.slice(0,120).replace(/\n+/g,' | ')));
  if(a.hscroll>0) console.log('   HSCROLL',a.hscroll); if(a.small.filter(x=>!/시안/.test(x)).length) console.log('   small',a.small.filter(x=>!/시안/.test(x)).join(','));
  const l=t.log.filter(x=>!/WebGL|preloaded|exhibit-config|Failed to load/.test(x)); if(l.length) console.log('   LOG',l.slice(0,5).join('\n       '));
}
await t.browser.close();
