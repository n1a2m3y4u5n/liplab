import { createRequire } from 'module';
const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { chromium } = require('playwright');
const BASE='https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:390,height:844},storageState:'state.json',ignoreHTTPSErrors:true});
await ctx.addInitScript(`(()=>{window.__f=[];const t0=performance.now();const tick=()=>{const f=document.getElementById('btn-theme-switcher');const a=document.getElementById('app');if(f){const r=f.getBoundingClientRect();const s=getComputedStyle(f);window.__f.push([Math.round(performance.now()-t0),Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height),s.writingMode,s.top,s.bottom,a&&a.dataset.layout,document.styleSheets.length].join(' '))}if(performance.now()-t0<900)requestAnimationFrame(tick)};requestAnimationFrame(tick)})()`);
const page=await ctx.newPage(); await page.goto(BASE+'#/practice/listen'); await page.waitForTimeout(1500);
console.log((await page.evaluate(()=>window.__f)).filter((x,i,a)=>i===0||x.split(' ').slice(1).join()!==a[i-1].split(' ').slice(1).join()).join('\n'));
await b.close();
