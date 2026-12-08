import { expect, test } from '@playwright/test';
import { makeHistory } from './support/make-history.mjs';

// WCAG 2.2 SC 2.4.11 Focus Not Obscured (Minimum): on phones the sticky top bar and bottom tabs must never hide the
// element that has keyboard focus (html scroll-padding in styles/base.css). Tabs through long screens.
test.skip(({ viewport }) => (viewport?.width ?? 1000) >= 600, 'phone layout only (the bars exist below 600px)');

for (const path of ['/cards', '/records', '/me/settings']) {
  test(`focus stays visible while tabbing ${path}`, async ({ page }) => {
    const seed = makeHistory({ weeks: 3, band: 3 });
    await page.addInitScript((kv) => { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }, seed);
    await page.goto(path);
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const hidden: string[] = [];
    for (let i = 0; i < 90; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate(() => {
        const act = document.activeElement as HTMLElement | null;
        if (!act || act === document.body) return null;
        const r0 = act.getBoundingClientRect();
        const el = act.tagName === 'INPUT' && (getComputedStyle(act).opacity === '0' || r0.width * r0.height < 9) ? (act.closest('label') ?? act.parentElement ?? act) : act;
        const rc = el.getBoundingClientRect();
        const pts = [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].map(([fx, fy]) => [rc.left + fx! * rc.width, rc.top + fy! * rc.height]);
        const ok = pts.some(([x, y]) => { if (x! < 0 || y! < 0 || x! >= innerWidth || y! >= innerHeight) return false; const t = document.elementFromPoint(x!, y!); return !!t && (t === el || el.contains(t) || t.contains(el)); });
        return ok ? null : (act.getAttribute('aria-label') || act.textContent || act.tagName).trim().slice(0, 40);
      });
      if (r) hidden.push(r);
    }
    expect(hidden, 'focused elements hidden behind the bars').toEqual([]);
  });
}
