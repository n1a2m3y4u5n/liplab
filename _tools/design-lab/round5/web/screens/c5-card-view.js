// C5 · 함께 카드 보기 — 링크로 받은 '나와 대화하는 법'을 로그인 없이 연다 (작업 WIRE)
// 카드 내용은 링크 안에 들어 있어요(서버에 저장하지 않아요). 링크를 만든 사람이 켠 줄만 보여요.
// 모양은 함께 카드의 '받는 사람이 연 모습'(nc-open)과 같다.
import { nButton, esc } from '../nd.js';

export const nd = true;

export function decodeCard(d) {
  try {
    const b = d.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(b + '='.repeat((4 - (b.length % 4)) % 4))));
    const v = JSON.parse(json);
    if (!v || !Array.isArray(v.l)) return null;
    return { n: String(v.n || '').slice(0, 40), l: v.l.map((x) => String(x).slice(0, 200)).filter(Boolean).slice(0, 12) };
  } catch { return null; }
}

export function encodeCard(card) {
  const json = JSON.stringify(card);
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function render(ctx) {
  const card = decodeCard(ctx.query.get('d') || '');
  const home = nButton({ label: '립랩 처음으로', kind: 'white', href: '#/today' });
  if (!card || !card.l.length) {
    return `<div class="nc-open">
      <div class="nc-open__head"><h1 class="nc-open__title">카드를 열지 못했어요</h1></div>
      <p class="nc-open__rows n-t-body n-c-sub">링크가 잘려서 복사됐을 수 있어요.<br/>보낸 분께 링크를 한 번 더 받아 주세요.</p>
      <div class="nc-open__foot"><img src="../brand/lockup-ko.svg" alt="립랩">${home}</div>
    </div>`;
  }
  const title = card.n ? `<span class="nc-br">${esc(card.n)} 님과</span> <span class="nc-br">대화하는 법</span>` : '대화하는 법';
  return `<div class="nc-open">
    <div class="nc-open__head"><h1 class="nc-open__title">${title}</h1></div>
    <ol class="nc-open__rows" role="list">${card.l.map((x, i) => `<li><span class="n-num" aria-hidden="true">${i + 1}</span><span>${esc(x)}</span></li>`).join('')}</ol>
    <div class="nc-open__foot"><img src="../brand/lockup-ko.svg" alt="립랩">${home}</div>
  </div>`;
}

