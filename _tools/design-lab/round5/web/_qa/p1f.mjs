import { mk, login, btns, txt, driver } from './lib.mjs';
const t = await mk('p1-elder',{width:390,height:844});
const {page}=t; const d=driver(t);
await login(t,'qa-elder-1796901596761@example.test');
await d.click('text=오늘 화면으로 가기'); await d.show('today',500);
await d.click('text=보청기').catch(()=>{});
d.flushLog();
await t.browser.close();
