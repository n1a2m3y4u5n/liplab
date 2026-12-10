// O1 · 첫 시작 (1/3) — 환영 + 질문 1개("어떻게 들으세요?") 큰 그림 타일, 로그인 없음
import { button, icon, visIllust } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, get, set } from './dc1-extra.js';

const HEAR_TILES = [
  { id: '보청기', label: '보청기', icon: 'ear' },
  { id: '인공와우', label: '인공와우', icon: 'waveform' },
  { id: '그냥 들어요', label: '그냥 들어요', icon: 'speaker' },
  { id: '잘 모르겠어요', label: '잘 모르겠어요', icon: 'question' },
];

export function render() {
  useCss();
  const saved = get('lv0', '보청기');
  const tiles = HEAR_TILES.map((t) => `
    <button type="button" class="v4-ob-tile" data-hear="${t.id}" aria-pressed="${saved === t.id}" data-ripple>
      <span class="v4-ob-tile__ico" aria-hidden="true">${icon(t.icon, { size: 'lg' })}</span>
      <span class="v4-ob-tile__title">${t.label}</span>
    </button>
  `).join('');

  return `<div class="page dc1-page v4-ob-page">
    <div class="v4-ob-shell">
      <div class="v4-ob-visual" data-stagger>
        <span class="v4-ob-step num">1 / 3 · 1분 안에 첫 연습</span>
        <div class="v4-ob-visual__art">${visIllust('app-welcome', { decorative: true })}</div>
        <h1 class="v4-ob-visual__title">소리가 보이는 연습실, 립랩</h1>
      </div>

      <section class="v4-ob-panel" data-stagger aria-label="어떻게 들으세요?">
        <div class="v4-ob-panel__head">
          <span class="v4-kicker">시작 질문 1</span>
          <h2 class="v4-h1">어떻게 들으세요?</h2>
        </div>
        <div class="v4-ob-tiles" role="group" aria-label="듣는 방법 고르기">${tiles}</div>
        <div class="v4-ob-actions">
          ${button({ label: '다음으로', variant: 'primary', href: '#/onboarding/level', iconRight: 'arrow-right', id: 'o1-next' })}
          ${button({ label: '대화 카드부터 쓸게요', variant: 'secondary', href: '#/cards' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  root.querySelectorAll('[data-hear]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.hear;
      set('lv0', val);
      haptic('select');
      root.querySelectorAll('[data-hear]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
    });
  });
}
