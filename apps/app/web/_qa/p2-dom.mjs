import { launch, open, go } from './polish2-lib.mjs';
const b = await launch(); const { page } = await open(b, { w: 1024 });
await go(page, 'http://127.0.0.1:5342', process.argv[2] || '/practice/stages?c=1');
console.log(await page.evaluate((sel) => { let e = document.querySelector(sel); const out = []; while (e && e !== document.body) { const cs = getComputedStyle(e); out.push(`${e.tagName}.${String(e.className).slice(0,60)} h=${Math.round(e.getBoundingClientRect().height)} disp=${cs.display} fd=${cs.flexDirection} flex=${cs.flex} minH=${cs.minHeight} H=${cs.height} pad=${cs.padding}`); e = e.parentElement; } return out.join('\n'); }, process.argv[3] || '.nst-lessons'));
console.log(await page.evaluate(() => [...document.querySelector('.npl-start__side').children].map(c => `${c.tagName}.${c.className} h=${Math.round(c.getBoundingClientRect().height)}`).join('\n')));
await b.close();
