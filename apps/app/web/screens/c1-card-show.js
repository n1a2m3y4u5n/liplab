// C1 · 큰 글씨 보여 주기 (피그마 확정) — 한 마디를 화면 가득. 닫기 · 상대 쪽으로 돌리기
// 글자판: 왼쪽·오른쪽 화살표로 자주 쓰는 말을 넘기고, F 로 돌리고, Esc 로 닫는다.
import { nButton, nCorner, esc } from '../nd.js';
import { QUICK_CARDS } from '../data.js';
import { haptic } from '../motion.js';
import { showHref } from './dc3-extra.js';
import { ensureCards, cardsAt, bigText, oneLine, ui } from './nd-cards.js';

export const nd = true;

const textOf = (ctx) => oneLine(ctx.query.get('text')) || QUICK_CARDS[0];
// 쓰다가 온 때는 쓰던 화면으로 돌아간다
const editing = (ctx) => ctx.query.get('from') === 'edit';

export function render(ctx) {
  const text = textOf(ctx);
  return `<div class="nc-full">
    <h1 class="sr-only">큰 글씨 보여 주기</h1>
    <div class="nc-full__top">${nCorner({ kind: 'quit', href: editing(ctx) ? `#/cards/edit?${ui.edit}` : '#/cards', plain: editing(ctx) })}</div>
    <div class="nc-full__text" id="nc-stage" role="region" aria-label="상대에게 보여 주는 글"><p class="nc-big" id="nc-text">${esc(text)}</p></div>
    <div class="nc-full__acts">${nButton({ label: '닫기', kind: 'white', href: editing(ctx) ? `#/cards/edit?${ui.edit}` : '#/cards', id: 'nc-close', attrs: editing(ctx) ? {} : { 'data-nav-back': true } })}${nButton({ label: '상대 쪽으로 돌리기', kind: 'white', id: 'nc-flip', cls: 'nc-full__flip', attrs: { 'aria-pressed': 'false' } })}</div>
  </div>`;
}

export function mount(root, ctx) {
  ensureCards();
  const stage = root.querySelector('#nc-stage'); const flip = root.querySelector('#nc-flip');
  const first = textOf(ctx);
  const often = cardsAt('often').map((c) => c.text);
  const seq = often.includes(first) ? often : [first, ...often];
  let i = seq.indexOf(first); let flipped = false;
  const big = bigText(stage, root.querySelector('#nc-text'), { grow: true, min: 28 });
  big.set(first);

  const onFlip = () => {
    flipped = !flipped;
    stage.classList.toggle('is-flipped', flipped);
    flip.setAttribute('aria-pressed', String(flipped));
    flip.querySelector('span').textContent = flipped ? '내 쪽으로 돌리기' : '상대 쪽으로 돌리기';
    haptic('select');
  };
  const step = (d) => { i = (i + d + seq.length) % seq.length; big.set(seq[i]); history.replaceState(null, '', showHref(seq[i])); haptic('select'); };
  flip.addEventListener('click', onFlip);
  const onKey = (e) => {
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'f' || e.key === 'F') onFlip();
    else if (e.key === 'Escape') root.querySelector('#nc-close').click();
  };
  document.addEventListener('keydown', onKey);
  return () => { document.removeEventListener('keydown', onKey); big.end(); };
}
