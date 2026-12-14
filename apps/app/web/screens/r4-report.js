// R4 · 병원 보고서 (피그마 '기록' 확정 시안 '가. 종이 한 장 그대로')
// 병원에 낼 종이를 그대로 보여 주고, 칸을 누르면 빼거나 다시 넣는다. 인쇄하면 종이만 나온다.
// 파일로 저장: 지금 보이는 종이를 이 기기 안에서 PDF 한 장으로 만든다(서버로 보내지 않는다).
// 상황: 보통 · 기록이 없을 때(?state=empty) · 일주일 쉬었을 때(?state=rest)
import { nHead, nButton, nIcon, esc } from '../nd.js';
import { toast } from '../components.js';
import { USER } from '../data.js';
import { haptic } from '../motion.js';
import { applyLearning } from '../learn-store.js';
import { TOP_CONFUSED } from './dc3-extra.js';
import { CONDITIONS, DOW, recordState, isRest, weeksData, dateSpan, blankCard } from './t4-records.js';
import { hardWords } from './r3-hard-words.js';
import authClient from '../auth-client.js';

export const nd = true;

// 보고서의 이름: 로그인한 사람의 이름(없으면 기본 이름)
const who = () => { const u = authClient.getCachedSession?.()?.user; const n = (u?.displayName || '').trim(); return n && n !== '나' ? n : USER.name; };
const times = (f, t) => (t > f ? `${t - f}번 더` : t < f ? `${f - t}번 덜` : '그대로');

function daysPart(weeks) {
  const four = weeks.slice(1); const n = four.reduce((a, w) => a + w.did, 0);
  const today = new Date();
  return `<p class="n-t-body">4주 동안 ${n}일 연습했어요</p>
    <div class="nr-month" role="img" aria-label="${four.map((w) => `${w.name} ${w.did}일`).join(', ')}"><div class="nr-month__row is-name">${DOW.map((d) => `<span>${d}</span>`).join('')}</div>${four.map((w) => `<div class="nr-month__row">${w.days.map((d) => (d.date > today ? '<span></span>' : `<span><i class="${d.on ? 'is-on' : ''}${d.today ? ' is-today' : ''}"></i></span>`)).join('')}</div>`).join('')}</div>`;
}
function changePart(now) {
  const at = (n) => `left:calc(var(--dot) / 2 + (100% - var(--dot)) * ${n / 10})`;
  return `<div class="nr-then"><p class="n-t-sub n-c-sub">10번 중 맞힌 횟수</p><p class="nr-then__key n-t-sub-b" aria-hidden="true"><i></i>4주 전<i class="is-now"></i>${now}</p></div>
    ${CONDITIONS.map((c) => `<div class="nr-gain" role="img" aria-label="${c.name} 4주 전 ${c.from}번, ${now} ${c.to}번"><p><span class="n-t-body">${c.name}</span><b class="n-t-body-b">${times(c.from, c.to)}</b></p><div class="nr-gain__line"><u style="left:calc(var(--dot) / 2 + (100% - var(--dot)) * ${Math.min(c.from, c.to) / 10});width:calc((100% - var(--dot)) * ${Math.abs(c.to - c.from) / 10})"></u><i style="${at(c.from)}">${c.from}</i><i class="is-now" style="${at(c.to)}">${c.to}</i></div></div>`).join('')}`;
}
const mixPart = () => [...TOP_CONFUSED].sort((a, b) => b.count - a.count).map((c) => `<div class="nr-mix"><span class="n-t-body-b">${esc(c.a)}</span><span class="n-t-body-b">${esc(c.b)}</span><p class="n-t-body n-num">${c.count}번 헷갈렸어요</p></div>`).join('');
function wordsPart() {
  const all = hardWords();
  if (!all.length) return '<p class="n-t-sub n-c-sub">지금은 없어요</p>';
  const say = (k) => (all.length > k ? `${all.length}개 중 최근 ${k}개예요` : `${all.length}개예요`);
  return `<p class="n-t-sub n-c-sub"><span class="nr-two">${say(2)}</span><span class="nr-three">${say(3)}</span></p>${all.slice(0, 3).map((w) => `<div class="nr-miss"><p class="n-t-body">${esc(w.text)}</p><p class="n-t-sub n-c-sub">${esc(w.line)}</p></div>`).join('')}`;
}

function paper(state, off) {
  const weeks = weeksData(state); const now = isRest(state) ? '지난주' : '지금';
  const part = (id, title, html) => {
    const on = !off.has(id);
    return `<section class="nr-sec${on ? '' : ' is-off'}" data-sec="${id}"><div class="nr-sec__head"><h3 class="n-t-body-b">${title}</h3><button type="button" class="nr-sec__pick" role="switch" aria-checked="${on}" aria-label="${title} 넣기">${on ? '' : '<span class="n-t-sub">넣지 않아요</span>'}<i>${on ? nIcon('check') : ''}</i></button></div>${on ? `<div class="nr-sec__body">${html}</div>` : ''}</section>`;
  };
  return `<article class="nr-paper" id="nr-paper" aria-label="병원에 보여 줄 종이">
    <header class="nr-paper__head"><div><h2 class="n-t-card">최근 4주 연습 기록</h2><p class="n-t-body-b">${esc(who())} 님</p></div><p class="n-t-sub n-c-sub">${dateSpan(weeks[1].start, new Date())}</p></header>
    <div class="nr-paper__two">${part('days', '연습한 날', daysPart(weeks))}${part('change', `4주 전과 ${now}`, changePart(now))}</div>
    <div class="nr-paper__two">${part('mix', '자주 헷갈린 소리', mixPart())}${part('words', '어려웠던 말', wordsPart())}</div>
    <footer class="n-t-sub n-c-sub">연습을 모은 참고 자료예요. <br class="nr-phone">청력검사가 아니에요.</footer>
  </article>`;
}

export function render(ctx) {
  applyLearning();
  const state = recordState(ctx);
  const head = nHead({ title: '병원 보고서', back: '#/records' });
  if (state === 'empty') {
    return `<div class="n-page nr-page nr-r4 is-empty">${head}${blankCard({ title: '연습하면 보고서가 생겨요', text: '병원에 갈 때 보여 줄 수 있어요', art: `<div class="nr-blankdays" aria-hidden="true">${'<i></i>'.repeat(28)}</div>` })}</div>`;
  }
  return `<div class="n-page nr-page nr-r4">${head}
    <div class="nr-r4__body">
      <div class="nr-r4__note"><p class="nr-r4__how">칸을 누르면 빼거나 다시 넣어요</p><p class="nr-r4__here n-t-sub n-c-sub">이 기기에서만 만들어요</p></div>
      <div class="nr-r4__paper" id="nr-host" tabindex="-1">${paper(state, new Set())}<p class="nr-r4__below n-t-sub n-c-sub">이 기기에서만 만들어요</p></div>
      <div class="nr-r4__acts">${nButton({ label: '파일로 저장', id: 'nr-save' })}${nButton({ label: '인쇄하기', id: 'nr-print' })}</div>
    </div>
  </div>`;
}

/* ───────── 파일로 저장: 종이 → 그림 → PDF 한 장 ───────── */
const A4 = { w: 794, h: 1123 }; // 96dpi
async function asDataUrl(url) {
  const b = await (await fetch(url)).blob();
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
}
async function paperImage(el) {
  const copy = el.cloneNode(true);
  copy.classList.add('is-print');
  // 필요한 규칙(값·글자·이 화면 모양)만 모아 그림 안에 넣는다
  const css = [];
  for (const s of document.styleSheets) {
    if (!/\/(nd|nd-records)\.css/.test(s.href || '')) continue;
    for (const r of s.cssRules) {
      if (r instanceof CSSFontFaceRule) {
        const u = /url\(["']?([^"')]+)/.exec(r.cssText)?.[1];
        if (u) css.push(`@font-face{font-family:"Pretendard Variable";font-weight:45 920;src:url(${await asDataUrl(new URL(u, s.href).href)}) format("woff2");}`);
      } else css.push(r.cssText);
    }
  }
  const html = new XMLSerializer().serializeToString(copy);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${A4.w}" height="${A4.h}"><style><![CDATA[${css.join('\n')} *{box-sizing:border-box;margin:0;padding:0} .nr-shot{width:${A4.w}px;height:${A4.h}px;padding:47px;background:var(--n-screen);color:var(--n-ink);font-family:"Pretendard Variable",sans-serif} i{font-style:normal} button{border:0;background:none;font:inherit}]]></style><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" class="nr-shot">${html}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const k = 2.5; const cv = document.createElement('canvas'); cv.width = A4.w * k; cv.height = A4.h * k;
  const g = cv.getContext('2d');
  // 글꼴이 늦게 붙는 브라우저가 있어 한 번 그린 뒤 다시 그린다
  g.drawImage(img, 0, 0, cv.width, cv.height);
  await new Promise((ok) => { setTimeout(ok, 120); });
  g.drawImage(img, 0, 0, cv.width, cv.height);
  return { data: atob(cv.toDataURL('image/jpeg', 0.92).split(',')[1]), w: cv.width, h: cv.height };
}
function onePagePdf({ data, w, h }) {
  const page = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';
  const objs = [
    '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>',
    `<</Length ${page.length}>>\nstream\n${page}\nendstream`,
    `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${data.length}>>\nstream\n${data}\nendstream`,
  ];
  let out = '%PDF-1.4\n'; const pos = [];
  objs.forEach((o, i) => { pos.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([Uint8Array.from(out, (c) => c.charCodeAt(0))], { type: 'application/pdf' });
}
async function savePaper(el) {
  const blob = onePagePdf(await paperImage(el));
  const d = new Date(); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `립랩-연습기록-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.pdf`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export function mount(root, ctx) {
  const state = recordState(ctx); const off = new Set();
  const onClick = async (e) => {
    const b = e.target.closest('.nr-sec__pick');
    if (b) {
      const id = b.closest('[data-sec]').dataset.sec;
      if (off.has(id)) off.delete(id); else off.add(id);
      haptic('select');
      root.querySelector('#nr-paper').outerHTML = paper(state, off);
      root.querySelector(`[data-sec="${id}"] .nr-sec__pick`)?.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest('#nr-print')) { window.print(); return; }
    const s = e.target.closest('#nr-save');
    if (s && !s.disabled) {
      s.disabled = true;
      try { await savePaper(root.querySelector('#nr-paper')); haptic('ok'); toast('파일로 저장했어요', { icon: 'check-circle' }); }
      catch { toast('파일로 저장하지 못했어요. 인쇄하기를 눌러 주세요', { icon: 'info' }); }
      s.disabled = false;
    }
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
