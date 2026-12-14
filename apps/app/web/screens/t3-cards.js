// T3 · 카드 (피그마 '카드' 페이지 확정 화면 · 위는 보여 주고 아래는 고르기)
// 고른 말을 큰 글씨로 보여 주고, 장소마다 저장한 말을 고른다. PC는 왼쪽이 보여 주는 곳, 오른쪽이 고르는 곳.
// 상황: 저장한 카드가 있을 때 · 없을 때(?state=empty 로 볼 수 있다)
import { nButton, appear } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import { showHref } from './dc3-extra.js';
import { ensureCards, cardsAt, cardById, picked, addCard, listHtml, chooseCol, ideasFor, ideaRow, bigText, ui } from './nd-cards.js';

export const nd = true;

const NONE = `<div class="nc-none"><h2 class="n-t-title"><span class="nc-br">아직 저장한</span> <span class="nc-br">카드가 없어요</span></h2><p class="n-t-body n-c-sub">자주 하는 부탁 한 줄이면 충분해요.</p></div>`;
const showPart = (card) => (card
  ? `<div class="nc-show__text" data-box><p class="nc-big" data-big aria-live="polite"></p></div>
    <div class="nc-show__acts">${nButton({ label: '고치기', kind: 'white', cls: 'nc-pc', attrs: { 'data-edit': true } })}${nButton({ label: '화면 가득 보여 주기', kind: 'main', href: showHref(card.text), cls: 'nc-show__full', id: 'nc-full' })}</div>`
  : `<div class="nc-show__text">${NONE}</div><div class="nc-show__acts">${nButton({ label: '첫 카드 만들기', kind: 'main', href: '#/cards/edit?new=1' })}</div>`);

export function render(ctx) {
  ensureCards();
  const card = ctx?.query?.get('state') === 'empty' ? null : picked();
  return `<div class="nc-menu${card ? '' : ' is-empty'}"><section class="nc-show" aria-label="보여 줄 말">${showPart(card)}</section>${chooseCol({ selId: card?.id })}</div>`;
}

export function mount(root, ctx) {
  const menu = root.querySelector('.nc-menu'); const show = root.querySelector('.nc-show'); const list = root.querySelector('[data-list]');
  const demoEmpty = ctx.query.get('state') === 'empty';
  let big = null;
  const listOnly = (selId, empty) => {
    const tail = list.querySelector('.nc-list__edit');
    list.querySelectorAll(':scope > :not(.nc-list__edit)').forEach((x) => x.remove());
    tail.insertAdjacentHTML('beforebegin', empty ? `<h2 class="n-t-body-b nc-list__title">이런 말은 어때요?</h2>${ideasFor('often').map((t) => ideaRow(t, '저장', 'data-idea')).join('')}` : listHtml(selId));
  };
  const drawShow = (card, whole) => {
    if (whole || !big === !!card) {
      big?.end(); big = null;
      show.innerHTML = showPart(card);
      if (card) big = bigText(show.querySelector('[data-box]'), show.querySelector('[data-big]'));
    }
    menu.classList.toggle('is-empty', !card);
    if (!card) return;
    big.set(card.text);
    show.querySelector('#nc-full').setAttribute('href', showHref(card.text));
  };
  if (demoEmpty) { listOnly(null, true); } else drawShow(picked(), true);

  menu.addEventListener('click', (e) => {
    const place = e.target.closest('[data-place]'); const item = e.target.closest('[data-card]'); const idea = e.target.closest('[data-idea]');
    if (place) {
      ui.place = place.dataset.place; ui.sel = null;
      menu.querySelectorAll('[data-place]').forEach((b) => b.setAttribute('aria-pressed', String(b === place)));
      place.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const c = picked(); listOnly(c?.id); list.scrollTop = 0; drawShow(c); haptic('select');
    } else if (item) {
      ui.sel = cardById(item.dataset.card)?.id ?? null;
      list.querySelectorAll('[data-card]').forEach((b) => b.setAttribute('aria-pressed', String(b === item)));
      drawShow(picked()); appear(show.querySelector('[data-big]')); haptic('select');
    } else if (idea) {
      const c = addCard(idea.dataset.idea, [ui.place]);
      ui.sel = c.id; listOnly(c.id); drawShow(c, true); haptic('ok');
      toast('카드를 추가했어요');
      list.querySelector('[data-card]')?.focus();
    } else if (e.target.closest('[data-edit]')) { const c = picked(); if (c) ctx.go(`/cards/edit?id=${encodeURIComponent(c.id)}`); }
  });
  // 고치고 돌아왔을 때 고른 칸이 보이게
  const on = list.querySelector('[aria-pressed="true"]');
  if (on && on.offsetTop + on.offsetHeight > list.clientHeight + list.offsetTop) on.scrollIntoView({ block: 'nearest' });
  if (cardsAt(ui.place).length) root.querySelector('.nc-place[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  // 인터넷이 끊겨도 카드는 모두 열리게 나머지 화면을 미리 받아 둔다
  const t = setTimeout(() => { [() => import('./c1-card-show.js'), () => import('./c2-card-edit.js'), () => import('./c3-across.js'), () => import('./c4-together.js')].forEach((load) => load().catch(() => {})); }, 1200);
  return () => { clearTimeout(t); big?.end(); };
}
