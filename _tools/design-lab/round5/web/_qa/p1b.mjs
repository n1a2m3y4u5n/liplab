import { mk, signup, btns, txt } from './lib.mjs';
const t = await mk('p1-elder',{width:390,height:844});
const {page}=t;
await signup(t,'elder');
await page.click('text=내 듣기 상태 알려 주기'); await page.waitForTimeout(1200);
for (let i=0;i<14;i++){
  console.log('---',await txt(page,260));
  const b=await btns(page); console.log(b.slice(0,14).join(' ; '));
  await t.shot('onb'+i);
  const a=await t.audit(); if(a.hscroll||a.small.length) console.log('AUDIT',a.hscroll,a.small);
  // click heuristic: first choice option, then next/primary
  const clicked = await page.evaluate(()=>{
    const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
    const opts=[...document.querySelectorAll('[role=radio],input[type=radio],.choice,.opt,[data-choice]')].filter(vis);
    if(opts.length){opts[0].click();}
    const all=[...document.querySelectorAll('button,a')].filter(vis);
    const pri=all.find(e=>/(시작|다음|계속|확인|들어|건너|넘어|결과|완료|들려|해 볼|해볼)/.test(e.innerText)&&!/건너뛰기|뒤로/.test(e.innerText))||all.find(e=>/건너/.test(e.innerText));
    if(pri){pri.click();return pri.innerText.trim().slice(0,20)}return null;});
  console.log('click ->',clicked);
  await page.waitForTimeout(1500);
  if(!clicked) break;
  if(page.url().includes('/today')) break;
}
console.log(await txt(page,300)); console.log(t.log);
await t.browser.close();
