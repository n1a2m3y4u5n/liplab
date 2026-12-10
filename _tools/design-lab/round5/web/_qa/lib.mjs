import { createRequire } from 'module';
const require = createRequire('D:/work/liplab-next/apps/web/package.json');
export const { chromium } = require('playwright');
export const BASE = 'https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
import fs from 'fs';
export async function mk(name, vp, opts={}) {
  const browser = await chromium.launch({ args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: vp, permissions:['microphone','camera'], ignoreHTTPSErrors:true, hasTouch: vp.width<900, ...opts });
  const page = await ctx.newPage();
  const log = [];
  page.on('console', m => { if (['error','warning'].includes(m.type())) log.push(`[${m.type()}] ${m.text().slice(0,200)}`); });
  page.on('pageerror', e => log.push('[pageerror] '+String(e).slice(0,300)));
  page.on('response', r => { if (r.status()>=400) log.push(`[http ${r.status()}] ${r.request().method()} ${r.url().slice(0,150)}`); });
  page.on('requestfailed', r => log.push(`[reqfail] ${r.url().slice(0,150)} ${r.failure()?.errorText}`));
  let n=0; const dir=`D:/work/liplab-next/_tools/design-lab/round5/web/_qa/${name}`; fs.mkdirSync(dir,{recursive:true});
  const shot = async (label) => { n++; await page.screenshot({ path:`${dir}/${String(n).padStart(2,'0')}-${label}.png` }); };
  const go = async (hash) => { await page.goto(BASE+'#'+hash); await page.waitForTimeout(1200); };
  // audit: overflow + small targets + english
  const audit = async (label) => page.evaluate(() => {
    const out = {};
    out.hscroll = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    out.small = [...document.querySelectorAll('button,a,[role=button],input,select,textarea')].filter(e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&(r.height<44||r.width<44)&&e.type!=='hidden'&&e.type!=='radio'&&e.type!=='checkbox'}).map(e=>`${e.tagName}:${(e.innerText||e.getAttribute('aria-label')||'').trim().slice(0,20)}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`).slice(0,8);
    out.empty = document.body.innerText.trim().length<10;
    out.text = document.body.innerText.slice(0,160).replace(/\n+/g,' | ');
    return out;
  });
  return { browser, ctx, page, log, shot, go, audit };
}
export async function signup(t, who) {
  const {page}=t; const email=`qa-${who}-${Date.now()}@example.test`;
  await t.go('/auth/email?mode=signup');
  await page.fill('input[name=email]',email);
  await page.fill('input[name=displayName]',who);
  await page.fill('input[name=password]','Qa-pass-1234');
  await page.check('#au-in-agree').catch(async()=>{await page.click('label[for=au-in-agree]').catch(()=>{})});
  await t.shot('signup-filled');
  await page.click('#au-submit');
  await page.waitForTimeout(2500);
  return email;
}
export const btns = (page)=>page.evaluate(()=>[...document.querySelectorAll('button,a[href],[role=button],input,[role=radio],[role=tab]')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0}).map(e=>`${e.tagName[0]}|${(e.innerText||e.getAttribute('aria-label')||e.placeholder||'').trim().replace(/\n/g,' ').slice(0,30)}|${e.getAttribute('href')||''}`));
export const txt = (page,n=500)=>page.evaluate((n)=>location.hash+' :: '+document.body.innerText.slice(0,n).replace(/\n+/g,' | '),n);
export function driver(t){
  const {page}=t;
  return {
    async click(sel,label){ try{ await page.locator(sel).locator('visible=true').first().click({timeout:4000}); }catch(e){console.log('CLICKFAIL',sel); return false} await page.waitForTimeout(1300); return true },
    async show(label,n=300){ console.log('>>',label,'|',await txt(page,n)); console.log('   ',(await btns(page)).slice(0,14).join(' ; ')); const a=await t.audit(); if(a.hscroll>0||a.empty) console.log('   !!AUDIT hscroll',a.hscroll,'empty',a.empty); const sm=a.small.filter(s=>!/시안/.test(s)); if(sm.length) console.log('   small:',sm.join(', ')); await t.shot(label); },
    flushLog(){ const l=t.log.splice(0).filter(x=>!/preloaded/.test(x)); if(l.length) console.log('   LOG',l.join('\n   ')); }
  };
}
export async function login(t, email){
  const {page}=t; await t.go('/auth/email');
  await page.fill('input[name=email]',email); await page.fill('input[name=password]','Qa-pass-1234');
  await page.click('#au-submit'); await page.waitForTimeout(2500);
}
