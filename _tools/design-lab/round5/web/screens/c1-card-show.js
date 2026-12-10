// C1 · 큰 글씨 보여 주기 (단순화: 닫기 + 보기 설정 시트 + 상대 쪽으로 돌리기 = 3개 조작)
import {
  button, iconButton, segmented,
  getSavedCardScale, setSavedCardScale,
  viewSettingsButton, openViewSettings, esc,
} from '../components.js';
import { QUICK_CARDS } from '../data.js';
import { haptic } from '../motion.js';
import { fitText, showHref } from './dc3-extra.js';

const SCALE_OPTS = [
  { value: '0.7', label: '작게' },
  { value: '1', label: '기본' },
  { value: '1.15', label: '크게' },
];

export function render(ctx) {
  const text = (ctx.query.get('text') || QUICK_CARDS[0]).trim();
  return `<div class="page dc3-c1">
    <div class="dc3-c1__bar">
      ${iconButton({ icon: 'x', label: '카드로 돌아가기', href: '#/cards' })}
      ${viewSettingsButton({ id: 'c1-vset' })}
    </div>
    <div class="dc3-c1__stage" id="c1-stage" role="region" aria-label="상대에게 보여 주는 글">
      <p class="dc3-c1__text" id="c1-text" lang="ko">${esc(text)}</p>
    </div>
    <div class="dc3-c1__tools is-single">
      ${button({ label: '상대 쪽으로 돌리기', variant: 'primary', icon: 'flip', id: 'c1-flip', cls: 'dc3-c1__flip' })}
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const stage = root.querySelector('#c1-stage');
  const el = root.querySelector('#c1-text');
  const flipBtn = root.querySelector('#c1-flip');
  const label = flipBtn.querySelector('span');
  let text = el.textContent;
  let scale = getSavedCardScale(1);
  let flipped = false;
  const seq = QUICK_CARDS.includes(text) ? QUICK_CARDS : [text, ...QUICK_CARDS];
  let idx = Math.max(0, seq.indexOf(text));

  const fit = () => fitText(stage, el, { scale });
  const show = (t) => {
    text = t;
    el.classList.add('is-swap');
    setTimeout(() => { el.textContent = t; fit(); el.classList.remove('is-swap'); }, 120);
    history.replaceState(null, '', showHref(t));
  };

  const onFlip = () => {
    flipped = !flipped;
    stage.classList.toggle('is-flipped', flipped);
    label.textContent = flipped ? '내 쪽으로 돌리기' : '상대 쪽으로 돌리기';
    haptic('select');
  };
  const step = (d) => { idx = (idx + d + seq.length) % seq.length; show(seq[idx]); haptic('select'); };

  const curScaleVal = scale <= 0.8 ? '0.7' : scale >= 1.1 ? '1.15' : '1';
  root.querySelector('#c1-vset')?.addEventListener('click', () => {
    openViewSettings({
      title: '보기 설정',
      extraHtml: `
        <div class="vset-group">
          <span class="vset-label">글자 크기</span>
          ${segmented({ options: SCALE_OPTS, value: curScaleVal, label: '글자 크기', block: true, id: 'vset-c1-scale' })}
        </div>
        <div class="vset-group">
          <span class="vset-label">다른 카드</span>
          <div class="vset-card-nav">
            ${button({ label: '이전 카드', variant: 'secondary', icon: 'caret-left', id: 'vset-c1-prev' })}
            ${button({ label: '다음 카드', variant: 'secondary', iconRight: 'caret-right', id: 'vset-c1-next' })}
          </div>
        </div>
      `,
      onMount(scrim, close) {
        scrim.querySelector('#vset-c1-scale')?.addEventListener('seg:change', (e) => {
          scale = Number(e.detail.value) || 1;
          setSavedCardScale(scale);
          fit();
          haptic('select');
        });
        scrim.querySelector('#vset-c1-prev')?.addEventListener('click', () => { step(-1); close(); });
        scrim.querySelector('#vset-c1-next')?.addEventListener('click', () => { step(1); close(); });
      },
    });
  });

  flipBtn.addEventListener('click', onFlip);

  const onKey = (e) => {
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'f' || e.key === 'F') onFlip();
    else if (e.key === 'Escape') (window.liplabBack ? window.liplabBack() : ctx.back());
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', fit);
  const ro = new ResizeObserver(fit);
  ro.observe(stage);
  (document.fonts?.ready ?? Promise.resolve()).then(fit);
  fit();

  return () => {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', fit);
    ro.disconnect();
  };
}
