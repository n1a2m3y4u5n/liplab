import { mk, signup, txt } from './lib.mjs';
const t = await mk('probe2',{width:390,height:844});
await signup(t,'elder'); console.log(await txt(t.page,500)); console.log(t.log);
await t.browser.close();
