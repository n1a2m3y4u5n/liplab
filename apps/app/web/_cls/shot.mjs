import { createRequire } from 'module';
const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { chromium } = require('playwright');
const BASE='https://main-desk.tailab68ec.ts.net/design-lab/round5/web/index.html';
const b=await chromium.launch();
for(const [w,h] of [[390,844],[820,1180],[1512,900]]){
 const ctx=await b.newContext({viewport:{width:w,height:h},storageState:'state.json',ignoreHTTPSErrors:true}); const page=await ctx.newPage();
 await page.goto(BASE+'#/today'); await page.waitForTimeout(2000); await page.locator('text=이제 보지 않기').first().click({timeout:1000}).catch(()=>{});
 await page.screenshot({path:`after-today-${w}.png`});
 await page.evaluate(()=>location.hash='#/practice/listen'); await page.waitForTimeout(2000);
 await page.screenshot({path:`after-listen-${w}.png`}); await ctx.close();
}
await b.close();
