// C2 · 카드 만들기·편집 — 상황별로 문장을 추가·수정·순서 변경·삭제한다
import { appHeader, button, iconButton, segmented, notice, icon, field, openSheet, toast, esc, enhance } from '../components.js';
import { CARD_SITUATIONS, NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { store, newCardId, showHref, illustSlot, fillIllust } from './dc3-extra.js';

export function render() {
  return `<div class="page">
    ${appHeader({ title: '카드 만들기·편집', back: '#/cards', settings: false })}
    <div class="dc3-c2" data-stagger>
      <aside class="dc3-c2__nav">
        <div id="c2-seg"></div>
        ${button({ label: '카드 추가', variant: 'primary', icon: 'plus', block: true, id: 'c2-add' })}
      </aside>
      <section class="dc3-c2__main" aria-label="카드 목록">
        <div class="dc3-head">
          <h2 class="t-section" id="c2-title"></h2>
          <div id="c2-mode"></div>
        </div>
        <div id="c2-list"></div>
      </section>
      <aside class="dc3-c2__preview only-pc" aria-label="미리보기">
        <p class="dc3-c2__plabel">상대에게는 이렇게 보여요</p>
        <div class="dc3-c2__pbox" id="c2-preview"></div>
        ${button({ label: '크게 보여 주기', variant: 'secondary', icon: 'text-aa', block: true, id: 'c2-pshow' })}
      </aside>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  let sit = 'general';
  let mode = 'view';
  let selId = null;
  const labelOf = (k) => CARD_SITUATIONS.find((s) => s.key === k)?.label ?? k;
  const inSit = () => store.cards.filter((c) => c.situation === sit);

  const segHost = root.querySelector('#c2-seg');
  const modeHost = root.querySelector('#c2-mode');
  const listHost = root.querySelector('#c2-list');
  const titleEl = root.querySelector('#c2-title');
  const prevEl = root.querySelector('#c2-preview');
  const prevBtn = root.querySelector('#c2-pshow');

  function drawSeg() {
    segHost.innerHTML = `<div class="dc3-scrollseg">${segmented({
      label: '상황',
      value: sit,
      options: CARD_SITUATIONS.map((s) => ({ value: s.key, label: s.label })),
    })}</div>`;
    enhance(segHost);
    segHost.querySelector('[data-seg]').addEventListener('seg:change', (e) => { sit = e.detail.value; selId = null; draw(); });
    modeHost.innerHTML = segmented({ label: '보기 방식', value: mode, options: [{ value: 'view', label: '문장' }, { value: 'order', label: '순서' }] });
    enhance(modeHost);
    modeHost.querySelector('[data-seg]').addEventListener('seg:change', (e) => { mode = e.detail.value; draw(); });
  }

  function drawPreview(card) {
    if (!card) {
      prevEl.innerHTML = '<p class="dc3-c2__pempty">카드를 고르면 여기에 크게 보여요.</p>';
      prevBtn.setAttribute('aria-disabled', 'true');
      prevBtn.removeAttribute('href');
      return;
    }
    prevEl.innerHTML = `<p class="dc3-c2__ptext">${esc(card.text)}</p>`;
    prevBtn.setAttribute('href', showHref(card.text));
    prevBtn.removeAttribute('aria-disabled');
  }

  function draw() {
    const cards = inSit();
    const addBtn = root.querySelector('#c2-add');
    if (addBtn) addBtn.hidden = !cards.length;
    titleEl.textContent = `${labelOf(sit)} 카드 ${cards.length}장`;
    if (!cards.length) {
      listHost.innerHTML = `<div class="empty dc3-empty">${illustSlot('app-empty-cards')}
        <p class="empty__title">${esc(labelOf(sit))} 카드가 아직 없어요</p>
        <p class="empty__text">자주 하는 부탁 한 줄이면 충분해요.</p>
        ${button({ label: '첫 카드 추가', variant: 'primary', icon: 'plus', id: 'c2-first' })}</div>`;
      fillIllust(listHost);
      enhance(listHost);
      listHost.querySelector('#c2-first').addEventListener('click', () => openEditor());
      drawPreview(null);
      return;
    }
    if (!selId || !cards.some((c) => c.id === selId)) selId = cards[0].id;
    listHost.innerHTML = `<ul class="dc3-cardlist">${cards.map((c, i) => `
      <li class="dc3-cardrow${c.id === selId ? ' is-sel' : ''}" data-id="${c.id}">
        <button type="button" class="dc3-cardrow__text" data-pick="${c.id}">
          <span>${esc(c.text)}</span>
          ${c.pinned ? `<span class="dc3-pin">${icon('heart-fill', { size: 'xs' })}자주 씀</span>` : ''}
        </button>
        <span class="dc3-cardrow__acts">
          ${mode === 'order'
    ? `${iconButton({ icon: 'caret-down', label: '위로', cls: 'dc3-up', attrs: { 'data-up': c.id, ...(i === 0 ? { disabled: true } : {}) } })}
             ${iconButton({ icon: 'caret-down', label: '아래로', attrs: { 'data-down': c.id, ...(i === cards.length - 1 ? { disabled: true } : {}) } })}`
    : `${iconButton({ icon: c.pinned ? 'heart-fill' : 'heart', label: c.pinned ? '자주 쓰는 말에서 빼기' : '자주 쓰는 말로 두기', attrs: { 'data-pin': c.id, 'aria-pressed': c.pinned ? 'true' : 'false' } })}
             ${iconButton({ icon: 'pencil', label: '고치기', attrs: { 'data-edit': c.id } })}`}
        </span>
      </li>`).join('')}</ul>`;
    enhance(listHost);
    drawPreview(store.cards.find((c) => c.id === selId));
  }

  function move(id, d) {
    const cards = inSit();
    const i = cards.findIndex((c) => c.id === id);
    const j = i + d;
    if (j < 0 || j >= cards.length) return;
    const a = store.cards.indexOf(cards[i]);
    const b = store.cards.indexOf(cards[j]);
    [store.cards[a], store.cards[b]] = [store.cards[b], store.cards[a]];
    selId = id;
    haptic('select');
    draw();
  }

  function openEditor(card) {
    let chosen = card?.situation ?? sit;
    const body = `${field({ label: '상대에게 보여 줄 말', multiline: true, value: card?.text ?? '', placeholder: '예: 처방전은 어디서 받나요?', id: 'c2-f-text' })}
      <div class="dc3-scrollseg">${segmented({ label: '상황', value: chosen, options: CARD_SITUATIONS.map((s) => ({ value: s.key, label: s.label })), id: 'c2-f-sit' })}</div>`;
    const acts = [];
    if (card) {
      acts.push({
        label: '삭제', variant: 'secondary',
        onClick: () => {
          store.cards = store.cards.filter((c) => c.id !== card.id);
          toast('카드를 지웠어요', { icon: 'trash' });
          draw();
        },
      });
    } else acts.push({ label: '취소', variant: 'secondary' });
    acts.push({
      label: '저장', variant: 'primary', keepOpen: true,
      onClick: (e, close) => {
        const ta = document.getElementById('c2-f-text');
        const v = ta.value.trim();
        if (!v) { ta.closest('.field').classList.add('is-error'); ta.focus(); return; }
        if (card) { card.text = v; card.situation = chosen; } else { const c = { id: newCardId(), situation: chosen, text: v }; store.cards.push(c); selId = c.id; }
        sit = chosen;
        toast(card ? '고쳤어요' : '카드를 추가했어요');
        close();
        drawSeg();
        draw();
      },
    });
    openSheet({ title: card ? '카드 고치기' : '카드 추가', body, actions: acts });
    document.getElementById('c2-f-sit')?.addEventListener('seg:change', (e) => { chosen = e.detail.value; });
    setTimeout(() => document.getElementById('c2-f-text')?.focus(), 60);
  }

  listHost.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    const pin = e.target.closest('[data-pin]');
    const edit = e.target.closest('[data-edit]');
    const up = e.target.closest('[data-up]');
    const down = e.target.closest('[data-down]');
    if (pick) { selId = Number(pick.dataset.pick); draw(); }
    else if (pin) { const c = store.cards.find((x) => x.id === Number(pin.dataset.pin)); c.pinned = !c.pinned; haptic('select'); toast(c.pinned ? '자주 쓰는 말로 뒀어요' : '자주 쓰는 말에서 뺐어요', { icon: 'check-circle' }); draw(); }
    else if (edit) openEditor(store.cards.find((x) => x.id === Number(edit.dataset.edit)));
    else if (up) move(Number(up.dataset.up), -1);
    else if (down) move(Number(down.dataset.down), 1);
  });
  root.querySelector('#c2-add').addEventListener('click', () => openEditor());

  drawSeg();
  draw();
}
