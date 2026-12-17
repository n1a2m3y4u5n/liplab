import { launch, open, go } from './polish2-lib.mjs';
const BASE = 'http://127.0.0.1:5342'; const OUT = 'D:/work/liplab-app-builds/polish-shots/POLISH2/explore';
const b = await launch();
for (const w of [390, 1440]) {
  const { page } = await open(b, { w });
  await go(page, BASE, '/today');
  await page.screenshot({ path: `${OUT}/today-${w}.png` });
  const items = await page.evaluate(() => [...document.querySelectorAll('a,button')].filter(e => e.offsetParent).map(e => `${e.tagName} ${e.id||''} ${(e.getAttribute('href')||'')} | ${e.textContent.trim().replace(/\s+/g,' ').slice(0,40)}`));
  console.log(w, items.join('\n'));
  console.log(page.logs);
}
await b.close();
