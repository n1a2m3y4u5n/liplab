import { launch, open, go } from './polish2-lib.mjs';
const b = await launch(); const { page } = await open(b, { w: 1440 });
await go(page, 'http://127.0.0.1:5342', '/practice/stages?c=1&n=2');
console.log(await page.evaluate(() => { const l = document.querySelector('.nst-lessons'); const m = l.parentElement; const s = m.parentElement; const f = (e) => { const c = getComputedStyle(e); return `${e.className} h=${Math.round(e.getBoundingClientRect().height)} flex=${c.flex} minH=${c.minHeight} disp=${c.display} rows=${c.gridTemplateRows} --rows=${c.getPropertyValue('--rows')} --r3=${c.getPropertyValue('--r3')}`; }; return [l, m, s, ...s.children].map(f).join('\n'); }));
await b.close();
