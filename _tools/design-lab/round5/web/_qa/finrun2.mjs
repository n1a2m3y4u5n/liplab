import { chromium } from './lib.mjs';
import fs from 'fs';
const [,,W,H]=process.argv; const name=`${W}`;
const B='https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const ctx=await browser.newContext({viewport:{width:+W,height:+H},permissions:['microphone'],ignoreHTTPSErrors:true,hasTouch:+W<900});
const page=await ctx.newPage(); const log=[];
page.on('console',m=>{if(m.type()==='error')log.push(m.text().slice(0,160))});
page.on('pageerror',e=>log.push('PAGEERR '+String(e).slice(0,200)));
let n=0; const shot=async l=>{n++;await page.screenshot({path:`_fin/${name}-${String(n).padStart(2,'0')}-${l}.png`})};
const issues=[];
const check=async l=>{const a=await page.evaluate(()=>({h:document.documentElement.scrollWidth-document.documentElement.clientWidth,e:document.body.innerText.trim().length<10}));if(a.h>0)issues.push(`${l} hscroll ${a.h}`);if(a.e)issues.push(`${l} EMPTY`)};
const dismiss=async()=>{for(let k=0;k<3;k++){await page.waitForTimeout(1500);const b=page.locator('button:has-text("바로 시작"), button:has-text("이제 보지 않기")').locator('visible=true').first();if(!(await b.isVisible().catch(()=>false)))break;await b.click({timeout:800}).catch(()=>{})}};
const go=async(h,l)=>{await page.goto(B+(h.startsWith('?')?h:'?exhibit=1')+(h.startsWith('?')?'':'#'+h));await page.waitForTimeout(1500);await dismiss();await check(l||h);await shot((l||h).replace(/\W+/g,'_'))};
await go('/today','home');
const home=await page.evaluate(()=>document.body.innerText);console.log(W,'home 영숙?',/영숙/.test(home),'남윤수?',/남윤수/.test(home),(home.match(/\d+%/g)||[]).join(','));
for(const p of ['listen','lipread','review']){await go('/practice/'+p);const o=page.locator('button.opt').first();await o.click({timeout:3000}).catch(()=>issues.push(p+' opt fail'));await page.waitForTimeout(500);await shot(p+'-ans');
 const t=await page.evaluate(()=>document.body.innerText);if(p==='listen')console.log(W,'practice 선명도',(await (async()=>{await page.goto(B+'?exhibit=1#/practice');await page.waitForTimeout(1500);return (await page.evaluate(()=>(document.body.innerText.match(/선명도 \d+%[^\n]*/)||[''])[0]))})()))}
await go('/practice/speak');
console.log(W,'speak btns',(await page.evaluate(()=>[...document.querySelectorAll('button')].filter(e=>e.getBoundingClientRect().width>0).map(e=>(e.innerText||e.ariaLabel||'').trim().slice(0,14)).join(';'))));const rec=page.locator('button:has-text("녹음"), button:has-text("말해"), button:has-text("시작")').locator('visible=true').first();
if(await rec.isVisible().catch(()=>false)){await rec.click().catch(()=>{});await page.waitForTimeout(2500);const st=page.locator('button:has-text("멈춤"), button:has-text("그만"), button:has-text("끝")').locator('visible=true').first();await st.click({timeout:2000}).catch(()=>{});await page.waitForTimeout(2500);await shot('speak-done');await check('speak-done')}else issues.push('speak no rec btn');
const ex=page.locator('#focus-exit');if(await ex.count()){await ex.first().click().catch(()=>{});await page.waitForTimeout(800);console.log(W,'exit→',await page.evaluate(()=>location.hash))}
await go('/practice/complete');await go('/records');
for(const h of ['/play','/play/quiz','/story','/story/play?s=1&ep=1','/cards','/settings','/settings/account']) await go(h);
await go('?exhibit=1&idle=10#/practice/listen','idle-start');await page.waitForTimeout(16000);await shot('idle-after');await check('idle');console.log(W,'after idle',await page.evaluate(()=>location.hash));
await go('/today','home-end');
const l=log.filter(x=>!/WebGL|GPU|exhibit-config|401|Failed to load resource/.test(x));
console.log(W,'ISSUES',JSON.stringify(issues),'LOG',JSON.stringify(l.slice(0,5)));
await browser.close();
