import { mk, login, txt } from './lib.mjs';
const t = await mk('probe2',{width:390,height:844});
await login(t,'qa-elder-1796901596761@example.test'); console.log(await txt(t.page,300)); console.log(t.log.filter(l=>!/preloaded/.test(l)));
await t.browser.close();
