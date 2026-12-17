// QA(RESULT2 모션): 말하기 직후 글자 칸이 차례로 뒤집히며 나오는지(90ms 프레임)와 움직임 줄이기면 애니메이션이 꺼지는지 확인
import { chromium } from 'playwright';
const OUT = 'D:/work/liplab-app-builds/polish-shots/result2/motion';
import fs from 'node:fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
for (const rm of ['no-preference', 'reduce']) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: rm });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:5311/?nol=1&qa=1#/practice/speak?show=done', { waitUntil: 'load' });
  await p.waitForSelector('.nspk.is-after', { timeout: 60000 });
  // 다시 그려 애니메이션 시작점을 잡는다
  await p.evaluate(() => { const g = document.querySelector('#nspk-glyphs'); const h = g.innerHTML; g.innerHTML = ''; void g.offsetWidth; g.innerHTML = h; });
  await p.waitForTimeout(90);
  if (rm === 'no-preference') await p.screenshot({ path: `${OUT}/glyph-flip-90ms-390.png`, clip: { x: 0, y: 0, width: 390, height: 260 } });
  const info = await p.evaluate(() => {
    const g = document.querySelectorAll('.nspk-glyph');
    return { anim: getComputedStyle(g[3]).animationName, delay: getComputedStyle(g[3]).animationDelay, opacityMid: getComputedStyle(g[8]).opacity };
  });
  console.log(rm, JSON.stringify(info));
  await ctx.close();
}
await b.close();
