// C2 · 카드 편집 · 직접 쓰기 (피그마 확정 · 큰 글씨에 바로 고치기)
// ?id=카드  그 카드를 고친다(저장 · 닫기 · 지우기) / ?new=1  새로 쓴다(화면 가득 보여 주기 · 저장 · 닫기)
// 쓰다 만 글은 저장하거나 닫을 때까지 남아 있다. PC는 오른쪽에 카드 목록이 그대로 보인다.
import { nButton, nCorner, openAsk, esc } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import { showHref } from './dc3-extra.js';
import { ensureCards, cardById, picked, placesOf, placeRow, chooseCol, listHtml, addCard, changeCard, removeCard, oneLine, bigField, splitForField, followKeyboard, drafts, ui } from './nd-cards.js';

export const nd = true;

const target = (ctx) => {
  if (ctx.query.get('new')) return null;
  const id = ctx.query.get('id');
  return (id ? cardById(id) : picked()) ?? null;
};
const startOf = (card) => drafts.get(card?.id ?? 'new') ?? { text: card?.text ?? '', places: card ? [...placesOf(card)] : [] };

export function render(ctx) {
  ensureCards();
  const card = target(ctx); const d = startOf(card);
  const corner = () => `<div class="nc-corner">${nCorner({ kind: 'quit', href: '#/cards', attrs: { 'data-close-edit': true } })}</div>`;
  const close = (cls, kind) => nButton({ label: '닫기', kind, href: '#/cards', cls, attrs: { 'data-nav-back': true, 'data-close-edit': true } });
  const full = (cls, kind) => nButton({ label: '화면 가득 보여 주기', kind, cls, attrs: { 'data-full': true } });
  return `<div class="nc-menu nc-edit">
    <form class="nc-edit__left" aria-label="${card ? '카드 고치기' : '새 카드 만들기'}" novalidate>
      <h1 class="sr-only">${card ? '카드 편집' : '직접 쓰기'}</h1>
      <div class="nc-edit__top">
        ${corner()}
        <label class="nc-field" data-box><span class="sr-only">보여 줄 말</span><textarea id="nc-text" rows="1" maxlength="120" enterkeyhint="enter" placeholder="보여 줄 말을&#10;적어 주세요">${esc(d.text)}</textarea></label>
        ${card ? nButton({ label: '저장', kind: 'main', cls: 'nc-mob', attrs: { 'data-save': true } }) : full('nc-mob', 'main')}
      </div>
      <div class="nc-edit__where">
        <h2 class="n-t-body-b">어디에 넣을까요?</h2>
        ${placeRow(d.places, { label: '어디에 넣을까요?', many: true })}
        <div class="nc-edit__acts nc-mob">${close('', 'white')}${card ? nButton({ label: '지우기', attrs: { 'data-del': true } }) : nButton({ label: '저장', attrs: { 'data-save': true } })}</div>
        <div class="nc-edit__acts nc-pc">${close('', 'white')}${card ? nButton({ label: '지우기', kind: 'white', attrs: { 'data-del': true } }) : full('is-soft', 'white')}${nButton({ label: '저장', kind: 'main', cls: 'nc-edit__save', attrs: { 'data-save': true } })}</div>
      </div>
    </form>
    ${chooseCol({ selId: card?.id, kind: 'edit' })}
  </div>`;
}

export function mount(root, ctx) {
  const card = target(ctx); const key = card?.id ?? 'new'; const d = startOf(card);
  ui.edit = card ? `id=${encodeURIComponent(card.id)}` : 'new=1';
  const wrap = root.querySelector('.nc-edit'); const form = root.querySelector('form'); const box = root.querySelector('[data-box]');
  const ta = root.querySelector('#nc-text'); const places = new Set(d.places);
  if (card && !drafts.has(key)) ta.value = splitForField(box, card.text);
  const field = bigField(box, ta);
  const clean = () => oneLine(ta.value);
  const keep = () => drafts.set(key, { text: ta.value, places: [...places] });
  const sync = () => {
    form.querySelectorAll('[data-full]').forEach((b) => { b.disabled = !clean(); });
    if (clean()) { box.classList.remove('is-error'); ta.removeAttribute('aria-invalid'); }
  };
  sync(); field.fit();
  ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
  const stopKb = followKeyboard(wrap, field.fit);

  ta.addEventListener('input', () => { keep(); sync(); });
  const leave = (place, id) => { drafts.delete(key); ui.place = place; ui.sel = id; ctx.go('/cards'); };
  const save = () => {
    const text = clean();
    if (!text) { box.classList.add('is-error'); ta.setAttribute('aria-invalid', 'true'); ta.focus(); haptic('err'); return; }
    const at = places.size ? [...places] : ['often'];
    const c = card ?? addCard(text, at);
    if (card) changeCard(card, text, at);
    toast(card ? '고쳤어요' : '카드를 추가했어요'); haptic('ok');
    leave(placesOf(c).includes(ui.place) ? ui.place : placesOf(c)[0], c.id);
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  wrap.addEventListener('click', (e) => {
    const p = e.target.closest('[data-place]'); const item = e.target.closest('[data-card]'); const idea = e.target.closest('[data-idea]');
    if (p && form.contains(p)) {
      const k = p.dataset.place; if (places.has(k)) places.delete(k); else places.add(k);
      p.setAttribute('aria-pressed', String(places.has(k))); keep(); haptic('select');
    } else if (p) {
      ui.place = p.dataset.place;
      p.parentElement.querySelectorAll('[data-place]').forEach((b) => b.setAttribute('aria-pressed', String(b === p)));
      root.querySelector('[data-list]').innerHTML = listHtml(card?.id); haptic('select');
    } else if (item) ctx.go(`/cards/edit?id=${encodeURIComponent(item.dataset.card)}`);
    else if (idea) { const c = addCard(idea.dataset.idea, [ui.place]); toast('카드를 추가했어요'); root.querySelector('[data-list]').innerHTML = listHtml(card?.id); haptic('ok'); ui.sel = c.id; }
    else if (e.target.closest('[data-save]')) save();
    else if (e.target.closest('[data-full]')) ctx.go(`${showHref(clean())}&from=edit`);
    else if (e.target.closest('[data-close-edit]')) drafts.delete(key);
    else if (e.target.closest('[data-del]')) {
      openAsk({
        title: '이 카드를 지울까요?', text: `'${card.text}'`,
        actions: [{ label: '지우기', onClick: () => { removeCard(card); toast('카드를 지웠어요'); leave(ui.place, null); } }, { label: '그대로 두기' }],
      });
    }
  });
  const onKey = (e) => { if (e.key === 'Escape') { drafts.delete(key); (window.liplabBack ? window.liplabBack() : ctx.back()); } };
  document.addEventListener('keydown', onKey);
  return () => { document.removeEventListener('keydown', onKey); stopKb(); field.end(); };
}
