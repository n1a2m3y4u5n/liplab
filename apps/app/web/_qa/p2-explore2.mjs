import { launch, open, go } from './polish2-lib.mjs';
const BASE = 'http://127.0.0.1:5342'; const OUT = 'D:/work/liplab-app-builds/polish-shots/POLISH2/explore';
const b = await launch();
for (const w of [390, 1440]) {
  const { page } = await open(b, { w });
  for (const [k, sel] of [['change', 'button:has-text("바꾸기")'], ['league', 'button:has-text("새싹 리그"), a[href="#/rank"]'], ['fb', 'button:has-text("의견 보내기")'], ['why', '.nt2 :text("9칸을")']]) {
    await go(page, BASE, '/today');
    await page.locator(sel).first().click().catch(e => console.log(k, 'x', String(e).slice(0,80)));
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/${k}-${w}.png`, fullPage: true });
    console.log(w, k, page.url());
  }
}
await b.close();
