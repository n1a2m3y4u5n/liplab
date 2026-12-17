// POLISH2 1: 카드(색 바탕) 안에서 스크롤/잘림이 일어나 흰 판이 카드 아래 가장자리까지 붙는 곳 찾기
import { launch, open, go } from './polish2-lib.mjs';
const BASE = process.argv[2] || 'http://127.0.0.1:5342';
const ROUTES = ['/today', '/records', '/records/hard-words', '/records/sound-map', '/records/trends', '/practice', '/practice/map', '/practice/stages?c=1', '/practice/stages?c=3', '/practice/review', '/practice/listen/units', '/play', '/cards', '/rank', '/rank/board', '/settings', '/settings/account', '/settings/help', '/settings/homework', '/settings/accessibility', '/help/inquiries', '/explore', '/practice/speak/rhythm?show=done', '/practice/speak/vowel?show=done'];
const b = await launch();
for (const w of [390, 1024, 1288, 1440]) {
  const { page } = await open(b, { w });
  for (const r of ROUTES) {
    await go(page, BASE, r); await page.reload(); await page.waitForTimeout(1200);
    const hits = await page.evaluate(() => {
      const out = []; const isWhite = (c) => /rgb\(255, 255, 255\)/.test(c);
      const isClear = (c) => c === 'rgba(0, 0, 0, 0)' || c === 'transparent';
      for (const e of document.querySelectorAll('body *')) {
        if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') continue;
        const cs = getComputedStyle(e);
        if (!/auto|scroll|hidden|clip/.test(cs.overflowY)) continue;
        if (e.scrollHeight <= e.clientHeight + 2) continue;
        // 바탕색: 자기 또는 가까운 조상 중 색 있는 것
        let bg = cs.backgroundColor, p = e; while (isClear(bg) && p.parentElement) { p = p.parentElement; bg = getComputedStyle(p).backgroundColor; }
        if (isWhite(bg)) continue;
        const r = e.getBoundingClientRect(); const pb = parseFloat(cs.paddingBottom) || 0;
        for (const d of e.querySelectorAll('*')) {
          const dc = getComputedStyle(d); if (!isWhite(dc.backgroundColor)) continue;
          const dr = d.getBoundingClientRect(); if (!dr.height) continue;
          if (dr.top < r.bottom - 1 && dr.bottom > r.bottom - pb - 1 && dr.bottom > r.bottom + 1) { out.push(`${e.className || e.id} (pb ${pb}) ⊃ ${d.className || d.tagName}`); break; }
        }
      }
      return out;
    });
    if (hits.length) console.log(w, r, hits.join(' | '));
  }
}
await b.close();
