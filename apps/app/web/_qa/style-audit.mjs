// 화면 통일 순회: 경로마다 (1) 카드·칸·단추의 입체 값이 공통 토큰과 다른 것, (2) 본문인데 16px 미만이거나 대비가 낮은 글,
// (3) 같은 클래스(같은 역할)인데 글자 크기·모서리·여백·높이가 다른 것을 계산값으로 모아 JSON 으로 낸다.
// 사용: node web/_qa/style-audit.mjs <routes.txt> <out.json> <WxH> [주소=http://127.0.0.1:5173]
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/apps/web/package.json')('playwright');
const [routesFile, out, size, base = 'http://127.0.0.1:5173'] = process.argv.slice(2);
const routes = readFileSync(routesFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const [w, h] = size.split('x').map(Number);
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR' })).newPage();
await p.addInitScript(() => {
  if (localStorage.getItem('seed4')) return; localStorage.setItem('seed4', '1');
  const now = Date.now(); const ev = []; const A = []; const J = ['ㅅ', 'ㅈ', 'ㅊ', 'ㅁ', 'ㄴ', 'ㅏ', 'ㅜ']; const W = ['소', '조', '사', '자', '차', '바', '파', '공', '콩', '불', '물'];
  for (let d = 0; d < 28; d++) for (let i = 0; i < 8; i++) { const t = now - d * 86400000 - i * 60000; const wd = W[(d + i) % W.length]; const ok = (d + i) % 3 !== 0; ev.push({ t, kind: 'listen', item: wd, ok, jamo: [J[(d + i) % 7]] }); A.push({ v: 1, id: `q${d}-${i}`, t, kind: 'listen', where: '소리 구별', itemId: wd, shown: wd, answer: wd, picked: ok ? wd : '선', ok }); }
  const ss = []; for (let d = 0; d < 28; d += 2) ss.push({ t: now - d * 86400000, kind: 'listen', count: 8, wrong: 2, minutes: 3, id: 'r5-' + d });
  localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ v: 1, events: ev, sessions: ss, efforts: [], attempts: A }));
});
await p.goto(`${base}/?exhibit=1&clean=1#/today`); await p.waitForTimeout(2500);
const res = {};
for (const r of routes) {
  await p.evaluate((x) => { location.hash = '#' + x; }, r); await p.waitForTimeout(2200);
  res[r] = await p.evaluate(() => {
    const probe = (css) => { const e = document.createElement('div'); e.style.cssText = css; document.body.appendChild(e); const c = getComputedStyle(e); const v = [c.backgroundImage, c.boxShadow].join('|'); e.remove(); return v; };
    const OK = {
      '볼록': probe('background: var(--n-raise-face); box-shadow: var(--n-raise-shadow)'), '볼록눌림': probe('background: var(--n-raise-face-down); box-shadow: var(--n-raise-shadow-down)'),
      '흰볼록': probe('background: var(--n-screen); box-shadow: var(--n-raise-white)'), '흰눌림': probe('background: var(--n-screen); box-shadow: var(--n-raise-white-down)'),
      '파랑볼록': probe('background: var(--n-raise-blue-face); box-shadow: var(--n-raise-blue-shadow)'), '파랑눌림': probe('background: var(--n-raise-blue-face); box-shadow: var(--n-raise-blue-down)'),
      '약한볼록': probe('background-color: var(--n-card); box-shadow: var(--n-raise-soft)'),
    };
    const okSet = new Set(Object.values(OK).map((v) => v.split('|')[0] + '|' + v.split('|')[1]));
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden],[aria-hidden="true"],.sr-only'); };
    const name = (e) => { const c = [...e.classList].find((x) => /^n[a-z]*-|^np|^nc|^ns|^nr|^nt|^nk/.test(x)) || e.tagName.toLowerCase(); return (e.tagName.toLowerCase() === 'button' || e.tagName === 'A' ? '' : '') + '.' + c; };
    const bgOf = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; const m = c.match(/[\d.]+/g); if (m && (m.length < 4 || +m[3] > 0.5)) return m.slice(0, 3).map(Number); } return [255, 255, 255]; };
    const lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const cr = (a, b2) => { const la = lum(a); const lb = lum(b2); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
    const shape = [], text = [], role = {};
    for (const e of document.querySelectorAll('body *')) {
      if (!vis(e) || e.closest('svg') || e.closest('.n-side,.n-tabs')) continue;
      const s = getComputedStyle(e); const r = e.getBoundingClientRect();
      const rad = parseFloat(s.borderTopLeftRadius) || 0;
      const clickable = e.matches('button, a[href], [role="button"], [role="tab"]');
      const filled = (s.backgroundImage !== 'none') || (s.backgroundColor && !/rgba\(0, 0, 0, 0\)|rgb\(255, 255, 255\)/.test(s.backgroundColor));
      const card = (clickable && rad >= 8 && filled) || (!clickable && rad >= 12 && filled && r.width > 120 && r.height > 48 && !e.closest('button,a[href]'));
      if (card) {
        const sig = s.backgroundImage + '|' + s.boxShadow;
        const state = e.disabled || e.matches('[aria-pressed="true"],[aria-checked="true"],[aria-selected="true"],[aria-current],.is-on,.is-active,.is-right,.is-wrong,.is-retry,.is-playing,.is-done,.is-soon') ;
        const known = okSet.has(sig); const flat = s.boxShadow === 'none' && s.backgroundImage === 'none';
        if (!known && !state) shape.push({ el: name(e), kind: clickable ? '누르는 칸' : '정보 칸', flat, bg: s.backgroundColor, shadow: s.boxShadow.slice(0, 60), img: s.backgroundImage.slice(0, 40), txt: (e.textContent || '').trim().slice(0, 14) });
        const k = name(e); (role[k] ||= {})[[s.fontSize, rad, s.padding, Math.round(r.height)].join(' / ')] = (e.textContent || '').trim().slice(0, 10) || '-';
      }
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own) {
        const fs = parseFloat(s.fontSize); const bg = bgOf(e); const m = s.color.match(/[\d.]+/g).map(Number); const op = (m[3] ?? 1) * (parseFloat(s.opacity) || 1);
        const fg = m.slice(0, 3).map((v, i) => v * op + bg[i] * (1 - op)); const c = cr(fg, bg);
        const t = (e.textContent || '').trim().slice(0, 16);
        if (fs < 16 && !e.matches('.num') ) text.push({ el: name(e), why: '16px 미만 ' + fs.toFixed(1), t });
        if (c < 7) text.push({ el: name(e), why: '대비 ' + c.toFixed(1), t });
      }
    }
    return { shape, text, role };
  });
}
writeFileSync(out, JSON.stringify(res)); await b.close();
