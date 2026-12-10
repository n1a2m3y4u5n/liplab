// P9-1 · 내 상황 입력 (큰 입력칸 + '저장 안 함' 표지 + 예시 칩 + 장소·상대·길이 + 내 상황 목록)
import {
  appHeader, card, button, iconButton, heroStage, icon, toast, enhance, esc,
} from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS } from './practice-extra.js';
import {
  ensureP9CSS, P9_EXAMPLES, P9_PLACES, P9_ROLES, P9_LENGTHS,
  p9State, getPlaceMeta, getSavedSituations, removeSavedSituation, loadSituationIntoState,
} from './p9-data.js';

function renderSavedCard(saved) {
  if (!saved.length) {
    return card({
      title: '내 상황 목록',
      titleSize: 'md',
      meta: '기기 안에만 보관',
      body: `
        <div class="p9-empty-saved">
          ${illust('app-empty-review')}
          <p class="empty__title">아직 저장한 상황이 없어요</p>
          <p class="empty__text">대화를 마치고 나면 여기에서 바로 다시 열 수 있어요.</p>
        </div>
        <div class="p9-guide-steps" aria-label="내 상황 연습 순서">
          <div class="p9-guide-step"><span class="p9-guide-num num">1</span><span>겪을 상황을 적거나 예시를 골라요</span></div>
          <div class="p9-guide-step"><span class="p9-guide-num num">2</span><span>상대 말과 내 대답을 미리 다듬어요</span></div>
          <div class="p9-guide-step"><span class="p9-guide-num num">3</span><span>3D 얼굴과 3단계 자막으로 미리 연습해요</span></div>
        </div>
      `,
      label: '내 상황 목록',
    });
  }

  const rows = saved.map((item) => {
    const place = getPlaceMeta(item.place);
    const turnCount = item.length === 'short' ? '4턴' : '8턴';
    return `
      <div class="p9-saved-row" data-saved-id="${esc(item.id)}">
        <button type="button" class="p9-saved-open" data-open-saved="${esc(item.id)}" data-ripple>
          <span class="row__left">
            ${icon(place.icon, { size: 'sm' })}
            <span class="p9-saved-open__title">${esc(item.title)}</span>
          </span>
          <span class="p9-saved-open__meta">
            <span>${esc(item.role)} · <span class="num">${turnCount}</span></span>
            ${icon('caret-right', { size: 'sm' })}
          </span>
        </button>
        ${iconButton({ icon: 'trash', label: `${item.title} 삭제`, attrs: { 'data-del-saved': item.id } })}
      </div>
    `;
  }).join('');

  return card({
    title: '내 상황 목록',
    titleSize: 'md',
    meta: `기기 안에만 ${saved.length}개`,
    body: `<div class="p9-saved-list">${rows}</div>`,
    label: '내 상황 목록',
  });
}

function renderBody(emptyOverride = false) {
  const saved = emptyOverride ? [] : getSavedSituations();

  const chipsHtml = P9_EXAMPLES.map((ex) => `
    <button type="button" class="p9-chip" data-example="${esc(ex.text)}" data-ex-place="${esc(ex.place)}" data-ex-role="${esc(ex.role)}" aria-pressed="${p9State.prompt.trim() === ex.text}" data-ripple>
      ${esc(ex.text)}
    </button>
  `).join('');

  const placeTiles = P9_PLACES.map((p) => `
    <button type="button" class="p9-pick-tile" data-place="${esc(p.id)}" aria-pressed="${p9State.place === p.id}" data-ripple>
      ${icon(p.icon, { size: 'sm' })}
      <span>${esc(p.label)}</span>
    </button>
  `).join('');

  const roleTiles = P9_ROLES.map((r) => `
    <button type="button" class="p9-pick-tile" data-role="${esc(r.id)}" aria-pressed="${p9State.role === r.id}" data-ripple>
      <span>${esc(r.label)}</span>
    </button>
  `).join('');

  const lenTiles = P9_LENGTHS.map((l) => `
    <button type="button" class="p9-pick-tile" data-len="${esc(l.id)}" aria-pressed="${p9State.length === l.id}" data-ripple>
      <span>${esc(l.label)}</span>
      <span class="p9-pick-tile__meta num">${esc(l.meta)}</span>
    </button>
  `).join('');

  const inputCard = `<section class="v4-surface" aria-label="상황 입력">
    <div class="v4-wash v4-t1-hero__top" data-type="talk">
      <div>
        <span class="v4-kicker" data-type="talk">내 상황 맞춤 대화</span>
        <h2 class="v4-h1" style="margin-top:8px">어떤 상황을 미리 연습할까요?</h2>
      </div>
    </div>
    <div class="dc3-say__inner">
      <div class="p9-input-box">
        <label class="sr-only" for="p9-prompt-input">연습할 상황 입력</label>
        <textarea id="p9-prompt-input" class="p9-textarea" placeholder="예: 다음 주 치과 스케일링, 학부모 상담">${esc(p9State.prompt)}</textarea>
        <span class="p9-input-badge" aria-label="입력한 내용은 서버에 저장하지 않아요">
          ${icon('lock', { size: 'xs' })}
          <span>저장 안 함</span>
        </span>
      </div>
      <div class="p9-chips" role="group" aria-label="예시 상황">${chipsHtml}</div>
    </div>
  </section>`;

  const placeRoleCard = card({
    title: '장소와 상대 고르기',
    titleSize: 'md',
    body: `
      <div class="prac-card-body">
        <div>
          <span class="p2-cond-label">장소</span>
          <div class="p9-tile-grid" role="group" aria-label="장소 선택">${placeTiles}</div>
        </div>
        <div>
          <span class="p2-cond-label">상대 역할</span>
          <div class="p9-tile-grid" role="group" aria-label="상대 역할 선택">${roleTiles}</div>
        </div>
        <div>
          <span class="p2-cond-label">대화 길이</span>
          <div class="p9-tile-grid is-two" role="group" aria-label="대화 길이 선택">${lenTiles}</div>
        </div>
      </div>
    `,
    label: '장소와 상대 역할',
  });

  return `
    <div class="p9-setup-grid">
      <div class="p9-setup-col">
        <div data-stagger>${inputCard}</div>
        <div data-stagger>${placeRoleCard}</div>
        <div data-stagger>
          ${button({ label: '대화 만들기', variant: 'primary', icon: 'chat', id: 'btn-p9-create' })}
        </div>
      </div>
      <div class="p9-setup-col">
        <div class="p9-grow" data-stagger>${renderSavedCard(saved)}</div>
      </div>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  ensureP9CSS();
  const emptyOverride = ctx?.query?.get('empty') === '1';
  return `<div class="page">
    ${appHeader({
      title: '내 상황 만들기',
      back: '#/practice/situation',
      settings: false,
      actions: '<span class="p9-beta-badge">베타 동안 무료</span>',
    })}
    <div id="p9-setup-slot">${renderBody(emptyOverride)}</div>
  </div>`;
}

export function mount(root, ctx) {
  const emptyOverride = ctx?.query?.get('empty') === '1';
  let cleanSlot = null;
  const slot = root.querySelector('#p9-setup-slot');

  function rerender() {
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = renderBody(emptyOverride);
    cleanSlot = enhance(slot);
    bind();
  }

  function bind() {
    const textarea = root.querySelector('#p9-prompt-input');
    textarea?.addEventListener('input', () => {
      p9State.prompt = textarea.value;
      root.querySelectorAll('.p9-chip').forEach((c) => {
        c.setAttribute('aria-pressed', String(c.dataset.example === p9State.prompt.trim()));
      });
    });

    root.querySelectorAll('.p9-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        p9State.prompt = btn.dataset.example || '';
        if (btn.dataset.exPlace) p9State.place = btn.dataset.exPlace;
        if (btn.dataset.exRole) p9State.role = btn.dataset.exRole;
        haptic('select');
        rerender();
      });
    });

    root.querySelectorAll('[data-place]').forEach((btn) => {
      btn.addEventListener('click', () => {
        p9State.place = btn.dataset.place;
        haptic('select');
        root.querySelectorAll('[data-place]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      });
    });

    root.querySelectorAll('[data-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        p9State.role = btn.dataset.role;
        haptic('select');
        root.querySelectorAll('[data-role]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      });
    });

    root.querySelectorAll('[data-len]').forEach((btn) => {
      btn.addEventListener('click', () => {
        p9State.length = btn.dataset.len;
        haptic('select');
        root.querySelectorAll('[data-len]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      });
    });

    root.querySelector('#btn-p9-create')?.addEventListener('click', () => {
      const val = (textarea?.value ?? p9State.prompt).trim();
      if (!val) {
        toast('연습할 상황을 먼저 적거나 예시를 골라 주세요', { icon: 'info' });
        textarea?.focus();
        return;
      }
      p9State.prompt = val;
      p9State.customTurns = null;
      p9State.captionStart = '';
      haptic('select');
      ctx.go('#/practice/my-situation/loading?auto=1');
    });

    root.querySelectorAll('[data-open-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.openSaved;
        const found = getSavedSituations().find((x) => x.id === id);
        if (!found) return;
        loadSituationIntoState(found);
        haptic('select');
        ctx.go('#/practice/my-situation/preview');
      });
    });

    root.querySelectorAll('[data-del-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delSaved;
        removeSavedSituation(id);
        haptic('select');
        toast('목록에서 지웠어요', { icon: 'check-circle' });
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
