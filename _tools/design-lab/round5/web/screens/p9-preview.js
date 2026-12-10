// P9-3 · 대화 미리 보기 (상대/내 말풍선 · 줄마다 바꾸기 · 어려운 낱말 밑줄 · 연습 방식 큰 색 타일)
import {
  appHeader, card, button, icon, toast, enhance, esc,
} from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { ensurePracticeCSS } from './practice-extra.js';
import {
  ensureP9CSS, P9_MODES, p9State, getActiveTurns, getPlaceMeta, toggleHardWord,
} from './p9-data.js';

function renderTextHighlight(text, hardWords = []) {
  if (!hardWords.length) return esc(text);
  let html = esc(text);
  hardWords.forEach((word) => {
    const escapedWord = esc(word);
    if (!html.includes(escapedWord)) return;
    html = html.replace(escapedWord, `<mark class="p9-hard-mark">${escapedWord}</mark>`);
  });
  return html;
}

function renderHardWordChips(hardWords = []) {
  if (!hardWords.length) return '';
  return `<div class="p9-hard-chips" aria-label="어려운 낱말 담기">${hardWords.map((word) => {
    const saved = p9State.bookmarked.has(word);
    return `<button type="button" class="p9-hard-word${saved ? ' is-saved' : ''}" data-hard-word="${esc(word)}" aria-pressed="${saved}" data-ripple>
      ${icon(saved ? 'check' : 'plus', { size: 'xs' })}<span>${esc(word)}</span>
    </button>`;
  }).join('')}</div>`;
}

function renderPreviewBody() {
  const turns = getActiveTurns();
  const place = getPlaceMeta(p9State.place);

  const bubblesHtml = turns.map((t, idx) => {
    const isOther = t.speaker === 'other';
    const who = isOther ? `${p9State.role || t.speakerName} · ${t.stage}` : `나 · ${idx + 1}/${turns.length}`;
    return `
      <div class="p9-bubble ${isOther ? 'is-other' : 'is-me'}">
        <div class="p9-bubble__top">
          <span class="p9-bubble__who">${esc(who)}</span>
          <button type="button" class="p9-swap-btn" data-swap-turn="${esc(t.id)}" aria-label="${idx + 1}번째 말 바꾸기" data-ripple>
            ${icon('replay', { size: 'xs' })}
            <span>바꾸기</span>
          </button>
        </div>
        <p class="p9-bubble__text">${renderTextHighlight(t.text, t.hardWords)}</p>
        ${renderHardWordChips(t.hardWords)}
      </div>
    `;
  }).join('');

  const modeTiles = P9_MODES.map((m) => `
    <button type="button" class="p9-mode-tile" data-type="${esc(m.type)}" data-mode="${esc(m.id)}" aria-pressed="${p9State.mode === m.id}" data-ripple>
      <span class="p9-mode-tile__ico" aria-hidden="true">${icon(m.icon, { size: 'md', fill: p9State.mode === m.id })}</span>
      <span class="p9-mode-tile__label">${esc(m.label)}</span>
    </button>
  `).join('');

  const savedCount = p9State.bookmarked.size;

  return `
    <div class="p9-preview-grid">
      <div data-stagger>
        ${card({
          title: p9State.prompt || '다음 주 치과 스케일링',
          titleSize: 'md',
          meta: `${place.label} · ${p9State.role} · ${turns.length}턴`,
          body: `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;flex-wrap:wrap">
              <span class="p9-sample-tag">${icon('info', { size: 'xs' })}<span>시안 예시 대화예요 · 밑줄 낱말을 누르면 모음에 담겨요</span></span>
              ${savedCount > 0 ? `<a class="btn btn-head-link" href="#/records/hard-words"><span>담은 말 <strong class="num">${savedCount}</strong>개</span>${icon('caret-right', { size: 'xs' })}</a>` : ''}
            </div>
            <div class="p9-bubbles" aria-label="미리 보기 대화">${bubblesHtml}</div>
          `,
          label: '대화 미리 보기',
        })}
      </div>

      <div class="p9-preview-side">
        <div data-stagger>
          ${card({
            title: '연습 방식 고르기',
            titleSize: 'md',
            meta: '하나를 고르세요',
            body: `
              <div class="p9-mode-grid" role="group" aria-label="연습 방식 선택">${modeTiles}</div>
            `,
            label: '연습 방식 선택',
          })}
        </div>

        <div class="prac-stack" data-stagger>
          ${button({ label: '대화 연습 시작', variant: 'primary', icon: 'play', href: '#/practice/my-situation/play', id: 'btn-p9-start-play' })}
          ${button({ label: '상황 다시 적기', variant: 'secondary', block: true, href: '#/practice/my-situation' })}
        </div>
      </div>
    </div>
  `;
}

export function render() {
  ensurePracticeCSS();
  ensureP9CSS();
  return `<div class="page">
    ${appHeader({
      title: '대화 미리 보기',
      back: '#/practice/my-situation',
      settings: false,
    })}
    <div id="p9-preview-slot">${renderPreviewBody()}</div>
  </div>`;
}

export function mount(root) {
  let cleanSlot = null;
  const slot = root.querySelector('#p9-preview-slot');

  function rerender() {
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = renderPreviewBody();
    cleanSlot = enhance(slot);
    bind();
  }

  function bind() {
    root.querySelectorAll('[data-swap-turn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.swapTurn;
        p9State.swapped[id] = !p9State.swapped[id];
        haptic('select');
        toast('비슷한 표현으로 바꿨어요', { icon: 'replay', duration: 1800 });
        rerender();
      });
    });

    root.querySelectorAll('[data-hard-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const word = btn.dataset.hardWord;
        const added = toggleHardWord(word, p9State.prompt || '내 상황 대화');
        haptic('select');
        toast(
          added ? `‘${word}’을 어려웠던 말 모음에 담았어요` : `‘${word}’을 모음에서 뺐어요`,
          { icon: added ? 'check-circle' : 'info', duration: 1900 },
        );
        rerender();
      });
    });

    root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        p9State.mode = btn.dataset.mode;
        haptic('select');
        rerender();
      });
    });
  }

  bind();
  staggerIn(root);

  return () => {
    if (cleanSlot) cleanSlot();
  };
}
