// T3 · 카드 — 주인공 1장(큰 글씨 바로 띄우기 · 풀블리드 상단 면) + 콤팩트 자주 쓰는 말 + 현장 소통 도구
import { appHeader, button, chipButton, list, listRow, visIllust, icon, esc } from '../components.js';
import { QUICK_CARDS, CARD_PLACEHOLDER } from '../data.js';
import { staggerIn } from '../motion.js';
import { showHref } from './dc3-extra.js';

const QUICK_ICONS = ['speaker', 'lips', 'pencil', 'hospital', 'hospital', 'user'];

export function render() {
  const tiles = QUICK_CARDS.map((t, i) => `<a class="dc3-tile" href="${esc(showHref(t))}" data-ripple>
    <span class="dc3-tile__head">
      <span class="dc3-tile__ico" aria-hidden="true">${icon(QUICK_ICONS[i] || 'cards', { size: 'sm' })}</span>
      <span class="dc3-tile__txt">${esc(t)}</span>
    </span>
    <span class="dc3-tile__foot"><span>크게 보여 주기</span>${icon('arrow-right', { size: 'xs' })}</span>
  </a>`).join('');

  const input = `<section class="v4-surface dc3-say" aria-label="직접 쓴 말을 큰 글씨로 보여 주기">
    <div class="v4-wash v4-t1-hero__top" data-type="listen">
      <div>
        <span class="v4-kicker">대화 카드</span>
        <h2 class="v4-h1" style="margin-top:8px">화면 가득 크게 띄워요</h2>
      </div>
      <div class="v4-t1-hero__art">${visIllust('intro-feat-cards', { decorative: true })}</div>
    </div>
    <div class="dc3-say__inner">
      <div class="field dc3-say__field">
        <label class="sr-only" for="t3-text">지금 보여 줄 말</label>
        <textarea class="field__input dc3-say__input" id="t3-text" rows="2" maxlength="120" placeholder="${esc(CARD_PLACEHOLDER)}"></textarea>
        <button type="button" class="dc3-say__clear" id="t3-clear" aria-label="입력 지우기" hidden>${icon('x', { size: 'xs' })}</button>
      </div>
      <p class="dc3-say__empty" id="t3-empty" hidden>${icon('info', { size: 'sm' })}<span>글을 쓰거나 오른쪽 자주 쓰는 말을 눌러 주세요.</span></p>
      ${button({ label: '화면 가득 크게 보여 주기', variant: 'primary', icon: 'text-aa', href: showHref(QUICK_CARDS[0]), block: true, id: 't3-show' })}
    </div>
  </section>`;

  const tools = list([
    listRow({ title: '마주 보고 글로', icon: 'swap', action: chipButton({ label: '열기', iconRight: '', href: '#/cards/across' }) }),
    listRow({ title: '나와 대화하는 법 카드', icon: 'users', action: chipButton({ label: '열기', iconRight: '', href: '#/cards/together' }) }),
    listRow({ title: '카드 만들기·편집', icon: 'pencil', action: chipButton({ label: '열기', iconRight: '', href: '#/cards/edit' }) }),
  ], { label: '현장 도구' });

  return `<div class="page">
    ${appHeader({ title: '카드', settings: true })}
    <div class="dc3-t3">
      <div class="dc3-t3__say" data-stagger>${input}</div>
      <section class="dc3-t3__right" data-stagger aria-label="자주 쓰는 말">
        <div class="dc3-head">
          <h2 class="t-section">자주 쓰는 말</h2>
          <a class="btn btn-head-link" href="#/cards/edit"><span>카드 편집</span>${icon('caret-right', { size: 'xs' })}</a>
        </div>
        <div class="dc3-tiles">${tiles}</div>
      </section>
      <div class="dc3-t3__tools" data-stagger>
        ${tools}
      </div>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  staggerIn(root);
  const ta = root.querySelector('#t3-text');
  const go = root.querySelector('#t3-show');
  const clearBtn = root.querySelector('#t3-clear');
  const empty = root.querySelector('#t3-empty');
  const sync = () => {
    const v = ta.value.trim();
    if (clearBtn) clearBtn.hidden = !v;
    if (v) {
      go.setAttribute('href', showHref(v));
      go.removeAttribute('aria-disabled');
      empty.hidden = true;
    } else {
      go.setAttribute('href', showHref(QUICK_CARDS[0]));
      go.removeAttribute('aria-disabled');
    }
  };
  ta.addEventListener('input', sync);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      const v = ta.value.trim();
      if (v) { e.preventDefault(); ctx.go(showHref(v)); }
    }
  });
  clearBtn?.addEventListener('click', () => {
    ta.value = '';
    sync();
    ta.focus();
  });
  go?.addEventListener('click', (e) => {
    const v = ta.value.trim();
    if (!v) {
      e.preventDefault();
      empty.hidden = false;
      ta.focus();
    }
  });
  sync();
}
