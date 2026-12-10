// O2 · 첫 시작 (2/3) — 질문 1개("가장 편해지고 싶은 순간은?") 큰 그림 타일 + 바로 연습 또는 30초 듣기 확인
import { button, icon, visIllust } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, get, set } from './dc1-extra.js';

const GOAL_TILES = [
  { id: 'listen', label: '사람 말소리 구별', icon: 'ear', href: '#/practice/listen' },
  { id: 'lips', label: '입모양 함께 보기', icon: 'lips', href: '#/practice/lipread' },
  { id: 'speak', label: '내 목소리 다듬기', icon: 'mic', href: '#/practice/speak' },
  { id: 'talk', label: '병원·카페 실전 대화', icon: 'chat', href: '#/practice/situation?place=hospital' },
];

export function render() {
  useCss();
  const saved = get('lvGoal', 'listen');
  const picked = GOAL_TILES.find((t) => t.id === saved) || GOAL_TILES[0];
  const tiles = GOAL_TILES.map((t) => `
    <button type="button" class="v4-ob-tile" data-goal="${t.id}" data-href="${t.href}" aria-pressed="${picked.id === t.id}" data-ripple>
      <span class="v4-ob-tile__ico" aria-hidden="true">${icon(t.icon, { size: 'lg' })}</span>
      <span class="v4-ob-tile__title">${t.label}</span>
    </button>
  `).join('');

  return `<div class="page dc1-page v4-ob-page">
    <div class="v4-ob-shell">
      <div class="v4-ob-visual" data-stagger>
        <span class="v4-ob-step num">2 / 3 · 곧바로 시작해요</span>
        <div class="v4-ob-visual__art">${visIllust('intro-personal', { decorative: true })}</div>
        <h1 class="v4-ob-visual__title">연습하면서 수준이 알아서 맞춰져요</h1>
      </div>

      <section class="v4-ob-panel" data-stagger aria-label="편해지고 싶은 순간 고르기">
        <div class="v4-ob-panel__head">
          <span class="v4-kicker">시작 질문 2</span>
          <h2 class="v4-h1">가장 편해지고 싶은 순간은?</h2>
        </div>
        <div class="v4-ob-tiles" role="group" aria-label="목표 고르기">${tiles}</div>
        <div class="v4-ob-actions">
          ${button({ label: '30초 듣기 확인 (3문제)', variant: 'primary', href: '#/onboarding/sound-check', iconRight: 'arrow-right', id: 'o2-check' })}
          ${button({ label: '건너뛰고 바로 첫 연습', variant: 'secondary', href: picked.href, id: 'o2-direct' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  const directBtn = root.querySelector('#o2-direct');
  root.querySelectorAll('[data-goal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      set('lvGoal', btn.dataset.goal);
      haptic('select');
      root.querySelectorAll('[data-goal]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      if (directBtn && btn.dataset.href) directBtn.setAttribute('href', btn.dataset.href);
    });
  });
}
