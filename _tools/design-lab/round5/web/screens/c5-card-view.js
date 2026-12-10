// C5 · 함께 카드 보기 — 링크로 받은 '나와 대화하는 법'을 로그인 없이 연다 (작업 WIRE)
// 카드 내용은 링크 안에 들어 있어요(서버에 저장하지 않아요). 링크를 만든 사람이 켠 줄만 보여요.
import { button, esc, doka } from '../components.js';
import { staggerIn } from '../motion.js';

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
  if (!card || !card.l.length) {
    return `<div class="page"><div class="empty" style="max-width:520px;margin:48px auto;text-align:center">
      ${doka({ pose: 'oops', size: 96, label: '' })}
      <h1 class="t-section" style="margin-top:16px">카드를 열지 못했어요</h1>
      <p class="t-body">링크가 잘려서 복사됐을 수 있어요. 보낸 분께 링크를 한 번 더 받아 주세요.</p>
      ${button({ label: '립랩 처음으로', variant: 'secondary', href: '#/today' })}
    </div></div>`;
  }
  return `<div class="page" style="max-width:720px;margin:32px auto;padding:0 16px">
    <article class="dc3-c4__sheet" aria-label="나와 대화하는 법" data-stagger>
      <h1 class="dc3-c4__who" style="font-size:var(--t-2xl)">${card.n ? `${esc(card.n)} 님과 ` : ''}대화하는 법</h1>
      <ol class="dc3-c4__prev" style="font-size:var(--t-xl)">${card.l.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
    </article>
    <p class="t-meta" style="margin-top:16px">로그인하지 않아도 볼 수 있어요. 이 내용은 링크 안에만 있고 립랩 서버에는 저장되지 않아요.</p>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
}
