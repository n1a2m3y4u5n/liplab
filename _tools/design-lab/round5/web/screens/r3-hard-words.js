// R3 · 어려웠던 말 모음 — 연습 중 표시해 둔 낱말과 문장 목록, 찾기, 묶어서 다시 풀기(→ P7 복습)
import { appHeader, banner, button, iconButton, notice, icon, toast, esc } from '../components.js';
import { NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { store, illustSlot, fillIllust } from './dc3-extra.js';

export function render(ctx) {
  const empty = ctx.query.get('empty') === '1';
  const items = empty ? [] : store.hardWords;

  if (!items.length) {
    return `<div class="page">
      ${appHeader({ title: '어려웠던 말 모음', back: '#/records', settings: false })}
      <div class="empty dc3-empty">
        ${illustSlot('app-empty-history', 'is-lg')}
        <p class="empty__title">아직 담아 둔 말이 없어요</p>
        <p class="empty__text">연습하다가 헷갈린 낱말이나 문장을 표시해 두면 여기에 모여요.</p>
        ${button({ label: '연습으로 가기', variant: 'primary', icon: 'play', href: '#/practice' })}
      </div>
    </div>`;
  }

  return `<div class="page">
    ${appHeader({ title: '어려웠던 말 모음', back: '#/records', settings: false })}
    <div class="dc3-r3hw">
      <div class="dc3-r3hw__bar" data-stagger>
        <label class="dc3-search" aria-label="어려웠던 말 찾기">
          ${icon('search', { size: 'sm' })}
          <input class="dc3-search__input" id="r3-q" type="search" placeholder="낱말이나 문장 찾기" autocomplete="off">
        </label>
        <div class="dc3-r3hw__acts">
          ${button({ label: '전체 선택', variant: 'secondary', id: 'r3-all' })}
          ${button({ label: '묶어서 다시 풀기', variant: 'primary', icon: 'replay', href: '#/practice/review', id: 'r3-go' })}
        </div>
      </div>
      <div class="dc3-r3hw__meta" data-stagger>
        <span class="dc3-r3hw__count" id="r3-count">전체 <strong class="num">${items.length}</strong>개 · <strong class="num">${items.length}</strong>개 선택</span>
      </div>
      <ul class="dc3-hwlist" id="r3-list" data-stagger aria-label="어려웠던 말 목록"></ul>
    </div>
    <p class="demo-note">시안 예시 값이에요. 연습 중 표시한 낱말과 문장이 여기에 모여요.</p>
  </div>`;
}

export function mount(root, ctx) {
  staggerIn(root);
  fillIllust(root);
  if (ctx.query.get('empty') === '1' || !store.hardWords.length) return;

  const listEl = root.querySelector('#r3-list');
  const qEl = root.querySelector('#r3-q');
  const countEl = root.querySelector('#r3-count');
  const allBtn = root.querySelector('#r3-all');
  const goBtn = root.querySelector('#r3-go');

  const selected = new Set(store.hardWords.map((w) => w.id));
  let query = '';

  const paint = () => {
    const q = query.trim();
    const filtered = q
      ? store.hardWords.filter((w) => w.text.includes(q) || w.kind.includes(q) || w.note.includes(q))
      : store.hardWords;

    const selCount = store.hardWords.filter((w) => selected.has(w.id)).length;
    countEl.innerHTML = `전체 <strong class="num">${store.hardWords.length}</strong>개 · <strong class="num">${selCount}</strong>개 선택`;
    allBtn.querySelector('span').textContent = selCount === store.hardWords.length ? '선택 해제' : '전체 선택';

    if (!store.hardWords.length) {
      listEl.innerHTML = `<li class="dc3-hw-empty">
        ${illustSlot('app-empty-history')}
        <p class="empty__title">담아 둔 말을 모두 비웠어요</p>
        ${button({ label: '연습으로 가기', variant: 'primary', icon: 'play', href: '#/practice' })}
      </li>`;
      fillIllust(listEl);
      goBtn.setAttribute('aria-disabled', 'true');
      return;
    }

    if (!filtered.length) {
      listEl.innerHTML = `<li class="dc3-hw-empty">
        <p class="empty__title">‘${esc(q)}’에 맞는 말이 없어요</p>
        ${button({ label: '검색 지우기', variant: 'secondary', id: 'r3-clear-q' })}
      </li>`;
      listEl.querySelector('#r3-clear-q')?.addEventListener('click', () => {
        query = '';
        qEl.value = '';
        paint();
      });
      return;
    }

    listEl.innerHTML = filtered.map((w) => {
      const on = selected.has(w.id);
      return `<li class="dc3-hwrow${on ? ' is-sel' : ''}" data-id="${w.id}">
        <button type="button" class="dc3-hwrow__pick" aria-pressed="${on}" aria-label="${esc(w.text)} 선택">
          <span class="dc3-hwrow__box" aria-hidden="true">${on ? icon('check', { size: 'xs' }) : ''}</span>
          <span class="dc3-hwrow__text">${esc(w.text)}</span>
          <span class="dc3-hwrow__kind">${esc(w.kind)}</span>
        </button>
        ${iconButton({ icon: 'trash', label: `${w.text} 지우기`, attrs: { 'data-del': w.id } })}
      </li>`;
    }).join('');
  };

  qEl.addEventListener('input', () => {
    query = qEl.value;
    paint();
  });

  allBtn.addEventListener('click', () => {
    const allOn = store.hardWords.every((w) => selected.has(w.id));
    selected.clear();
    if (!allOn) store.hardWords.forEach((w) => selected.add(w.id));
    haptic('select');
    paint();
  });

  goBtn.addEventListener('click', (e) => {
    const n = store.hardWords.filter((w) => selected.has(w.id)).length;
    if (!n) {
      e.preventDefault();
      toast('다시 풀 말을 먼저 골라 주세요', { icon: 'info' });
    }
  });

  listEl.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const id = Number(del.dataset.del);
      const idx = store.hardWords.findIndex((w) => w.id === id);
      if (idx >= 0) store.hardWords.splice(idx, 1);
      selected.delete(id);
      haptic('select');
      toast('모음에서 뺐어요', { icon: 'check-circle' });
      paint();
      return;
    }
    const pick = e.target.closest('.dc3-hwrow__pick');
    if (pick) {
      const id = Number(pick.closest('[data-id]').dataset.id);
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      haptic('select');
      paint();
    }
  });

  paint();
}
