import { createRequire } from 'module';
const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { chromium } = require('playwright');
import fs from 'fs';
const BASE='https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const OUT=process.argv[2]||'before';
const only=process.argv[3]&&process.argv[3]!=='all'?process.argv[3].split(','):null;
const SIZES=(process.argv[4]||'390x844,820x1180,1512x900').split(',').map(x=>x.split('x').map(Number));
const src=fs.readFileSync('../routes.js','utf8');
const paths=[...src.matchAll(/path: '([^']*)'/g)].map(m=>m[1]).filter(p=>!/^\/auth$|^\/auth\//.test(p)).map(p=>p.replace(':id','1'));
const INIT=`(()=>{window.__cls=[];try{new PerformanceObserver(l=>{for(const e of l.getEntries()){if(e.hadRecentInput)continue;window.__cls.push({t:Math.round(e.startTime),v:e.value,s:e.sources.map(s=>{const n=s.node;return (n&&n.nodeType===1?(n.tagName.toLowerCase()+(n.id?'#'+n.id:'')+(n.className&&typeof n.className==='string'?'.'+n.className.trim().split(/\s+/).slice(0,2).join('.'):'')):'?')+' '+Math.round(s.previousRect.y)+'->'+Math.round(s.currentRect.y)+' h'+Math.round(s.previousRect.height)+'->'+Math.round(s.currentRect.height)})})}}).observe({type:'layout-shift',buffered:true})}catch(e){}})()`;
const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
let state=fs.existsSync('state.json')?'state.json':null;
async function mkctx(w,h){
  const ctx=await browser.newContext({viewport:{width:w,height:h},ignoreHTTPSErrors:true,hasTouch:w<900,permissions:['microphone','camera'],...(state?{storageState:state}:{})});
  await ctx.addInitScript(INIT); return ctx;
}
if(!state){
  const ctx=await mkctx(390,844); const page=await ctx.newPage();
  await page.goto(BASE+'#/auth/email?mode=signup'); await page.waitForTimeout(1500);
  await page.fill('input[name=email]',`cls+${Date.now()}@example.test`);
  await page.fill('input[name=displayName]','cls');
  await page.fill('input[name=password]','Qa-pass-1234');
  await page.check('#au-in-agree').catch(async()=>{await page.click('label[for=au-in-agree]').catch(()=>{})});
  await page.click('#au-submit'); await page.waitForTimeout(3000);
  console.log('after signup',page.url());
  await ctx.storageState({path:'state.json'}); state='state.json'; await ctx.close();
}
const res=[];
const sum=a=>a.reduce((x,e)=>x+e.v,0);
for(const [w,h] of SIZES){
  const ctx=await mkctx(w,h); const page=await ctx.newPage();
  await page.goto(BASE+'#/today'); await page.waitForTimeout(2000);
  await page.locator('text=이제 보지 않기').first().click({timeout:1500}).catch(()=>{});
  for(const p of paths){
    if(only&&!only.includes(p))continue;
    // direct
    await page.goto('about:blank');
    await page.goto(BASE+'#'+p).catch(()=>{}); await page.waitForTimeout(2200);
    let d=await page.evaluate(()=>window.__cls||[]).catch(()=>[]);
    // tap nav
    await page.goto(BASE+'#/today'); await page.waitForTimeout(1500);
    await page.evaluate(()=>{window.__cls.length=0});
    const how=await page.evaluate(async(p)=>{const a=document.querySelector(`a[href="#${p}"]`);if(a&&a.getBoundingClientRect().width>0){a.click();return 'tap'}location.hash='#'+p;return 'hash'},p);
    await page.waitForTimeout(2200);
    let n=await page.evaluate(()=>window.__cls||[]).catch(()=>[]);
    res.push({p,w,direct:sum(d),dsrc:d.filter(e=>e.v>0.005).map(e=>e.t+'ms '+e.v.toFixed(3)+' '+e.s.slice(0,3).join(' | ')),nav:sum(n),nsrc:n.filter(e=>e.v>0.005).map(e=>e.t+'ms '+e.v.toFixed(3)+' '+e.s.slice(0,3).join(' | ')),how});
    console.log(w,p,d.length?sum(d).toFixed(3):'0',sum(n).toFixed(3),how);
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(OUT+'.json',JSON.stringify(res,null,1));
let md=`# CLS ${OUT}\n\n| 경로 | 크기 | 직접 열기 | 눌러 이동 | 방식 |\n|---|---|---|---|---|\n`;
for(const r of res) md+=`| ${r.p} | ${r.w} | ${r.direct.toFixed(3)}${r.direct>0.02?' ⚠':''} | ${r.nav.toFixed(3)}${r.nav>0.02?' ⚠':''} | ${r.how} |\n`;
md+=`\n## 0.02 넘는 것의 밀린 요소\n`;
for(const r of res){ if(r.direct>0.02) md+=`- 직접 ${r.p} ${r.w}: ${r.dsrc.join(' ;; ')}\n`; if(r.nav>0.02) md+=`- 이동 ${r.p} ${r.w}: ${r.nsrc.join(' ;; ')}\n`;}
fs.writeFileSync(OUT+'.md',md);
