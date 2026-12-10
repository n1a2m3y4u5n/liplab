// G3 · 카페 알바 — 손님 말풍선 · 소음 단계 · 메뉴 고르기 · 가게가 커지는 2D 그림 (내 최고 기록만)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';

const ORDERS = [
  { noise: '조용한 아침', bubble: '따뜻한 아메리카노 한 잔 주세요.', ans: '따뜻한 아메리카노', opts: ['따뜻한 아메리카노', '아이스 라떼', '유자차', '치즈 케이크'] },
  { noise: '점심 소음 입문', bubble: '시원한 디카페인 라떼 포장해 주세요.', ans: '아이스 디카페인 라떼', opts: ['따뜻한 아메리카노', '아이스 디카페인 라떼', '레몬 에이드', '크루아상'] },
  { noise: '바쁜 오후 소음', bubble: '따뜻한 유자차 두 잔이랑 머핀 하나요.', ans: '유자차 2 + 머핀', opts: ['유자차 2 + 머핀', '라떼 2 + 케이크', '아메리카노 2', '녹차 라떼 1'] },
];

function cafeSvg(level) {
  const awnings = level >= 3 ? '#0F766E' : level === 2 ? '#155DFC' : '#3B82F6';
  const extraPlant = level >= 2 ? `<rect x="358" y="176" width="26" height="44" rx="8" fill="#15803D"/><rect x="354" y="216" width="34" height="22" rx="6" fill="#0F766E"/>` : '';
  const secondFloor = level >= 3 ? `<rect x="96" y="42" width="248" height="58" rx="14" fill="#CCFBF1"/><rect x="128" y="56" width="52" height="30" rx="8" fill="#FFFFFF"/><rect x="260" y="56" width="52" height="30" rx="8" fill="#FFFFFF"/>` : '';
  return `<svg viewBox="0 0 440 260" style="width:100%;max-width:400px;height:auto" role="img" aria-label="가게 ${level}단계 카페 일러스트">
    <ellipse cx="220" cy="240" rx="178" ry="12" fill="#101828" fill-opacity="0.08"/>
    ${secondFloor}
    <rect x="76" y="96" width="288" height="142" rx="22" fill="#FFFFFF"/>
    <rect x="66" y="88" width="308" height="34" rx="16" fill="${awnings}"/>
    <rect x="108" y="142" width="128" height="70" rx="14" fill="#EFFBF9"/>
    <rect x="260" y="148" width="68" height="90" rx="14" fill="#101828"/>
    <circle cx="172" cy="182" r="24" fill="#155DFC"/>
    <circle cx="164" cy="179" r="3.5" fill="#FFFFFF"/><circle cx="180" cy="179" r="3.5" fill="#FFFFFF"/>
    <path d="M164 189 Q 172 195 180 189" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" fill="none"/>
    ${extraPlant}
  </svg>`;
}

export function render() {
  const o = ORDERS[0];
  return `<div class="page">
    <div class="v4-ob-shell" style="max-width:1160px">
      <section class="v4-surface" style="overflow:hidden" data-stagger aria-label="커지는 내 카페">
        <div class="v4-wash" data-type="talk" style="display:flex;flex-direction:column;align-items:center;gap:14px">
          <div style="display:flex;align-items:center;justify-content:space-between;width:100%">
            <span class="v4-kicker" data-type="talk" id="gc-noise">${esc(o.noise)}</span>
            <span class="v4-kicker" id="gc-level">가게 2단계 · 손님 1명</span>
          </div>
          <div id="gc-shop">${cafeSvg(2)}</div>
        </div>
        <div style="padding:18px 22px;display:flex;align-items:center;justify-content:space-between">
          <span class="t-meta num" id="gc-best">내 최고 12손님</span>
          <span class="t-meta">주문을 맞히면 가게가 커져요</span>
        </div>
      </section>

      <section class="v4-surface" style="padding:26px;display:flex;flex-direction:column;gap:16px;justify-content:center" data-stagger aria-label="손님 주문과 메뉴 고르기">
        <div class="p9-caption-box" id="gc-bubble">“${esc(o.bubble)}”</div>
        <div class="v4-ob-tiles" id="gc-opts" role="group" aria-label="메뉴 고르기">
          ${o.opts.map((opt) => `<button type="button" class="v4-ob-tile" style="min-height:84px" data-menu="${esc(opt)}" data-ripple><span class="v4-ob-tile__title">${esc(opt)}</span></button>`).join('')}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  let idx = 0;
  let served = 1;
  let level = 2;
  ctx.setFocusProgress(1, ORDERS.length);

  const bindOpts = () => {
    const o = ORDERS[idx % ORDERS.length];
    root.querySelectorAll('[data-menu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.menu === o.ans) {
          served += 1;
          level = Math.min(3, 1 + Math.floor(served / 2));
          haptic('ok');
        } else {
          haptic('select');
        }
        idx += 1;
        const next = ORDERS[idx % ORDERS.length];
        root.querySelector('#gc-noise').textContent = next.noise;
        root.querySelector('#gc-level').textContent = `가게 ${level}단계 · 손님 ${served}명`;
        root.querySelector('#gc-shop').innerHTML = cafeSvg(level);
        root.querySelector('#gc-bubble').textContent = `“${next.bubble}”`;
        root.querySelector('#gc-opts').innerHTML = next.opts.map((opt) => `<button type="button" class="v4-ob-tile" style="min-height:84px" data-menu="${esc(opt)}" data-ripple><span class="v4-ob-tile__title">${esc(opt)}</span></button>`).join('');
        ctx.setFocusProgress((idx % ORDERS.length) + 1, ORDERS.length);
        bindOpts();
      });
    });
  };
  bindOpts();
  staggerIn(root);
}
