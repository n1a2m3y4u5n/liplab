import { createRequire } from 'module';
const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { chromium } = require('playwright');
import fs from 'fs';
const BASE='https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const INIT=fs.readFileSync('measure.mjs','utf8').match(/const INIT=`([\s\S]*?)`;/)[1];
const [w,h,...ps]=process.argv.slice(2);
const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:+w,height:+h},storageState:'state.json',ignoreHTTPSErrors:true}); await ctx.addInitScript(INIT);
for(const p of ps){const page=await ctx.newPage();await page.goto(BASE+'#'+p);await page.waitForTimeout(2500);
console.log(p,page.url().split('#')[1],JSON.stringify(await page.evaluate(()=>window.__cls),null,1));await page.close();}
await b.close();
