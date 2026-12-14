import { mk } from './lib.mjs';
const t = await mk('probe',{width:390,height:844});
const {page}=t;
await t.go('/auth/email?mode=signup');
await t.shot('signup');
console.log(await page.evaluate(()=>document.body.innerText.slice(0,600)));
console.log(await page.evaluate(()=>[...document.querySelectorAll('input,button')].map(e=>e.tagName+':'+(e.type||'')+':'+(e.name||e.id||'')+':'+(e.innerText||e.placeholder||'').slice(0,20))));
console.log(t.log);
await t.browser.close();
