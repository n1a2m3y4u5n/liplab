// P9-1 · 내 상황 만들기: 어디·누구·무슨 말 세 칸만 큰 문장에 바로 적는다.
// 길이와 어렵기는 '대화 설정', 전에 만든 것은 '전에 만든 상황' 창에 있다.
import { nHead, nRow, nButton, nIcon, nPick, openPanel, esc } from '../nd.js';
import { p9State, getSavedSituations, getPlaceMeta, guessPlaceRole } from './p9-data.js';
import { nkSide, nkCloseX } from './nd-talk-parts.js';

export const nd = true;

const LENGTHS = [{ value: '4', label: '짧게' }, { value: '8', label: '보통' }, { value: '12', label: '길게' }];
const LEVELS = [{ value: 'auto', label: '내 수준' }, { value: 'easy', label: '쉽게' }, { value: 'normal', label: '보통' }, { value: 'hard', label: '어렵게' }];
const BLANKS = [['where', '어디', 20, '어디에서 하는 대화인지'], ['who', '누구', 20, '누구와 하는 대화인지'], ['say', '무슨 말', 60, '하고 싶은 말']];

export const blanks = () => { p9State.blanks ??= { where: '', who: '', say: '' }; return p9State.blanks; };
export const blanksFull = () => BLANKS.every(([k]) => blanks()[k].trim());
const turnsNow = () => { const n = Number(p9State.turns) || 8; return n <= 4 ? '4' : n >= 12 ? '12' : '8'; };
const lengthLabel = () => LENGTHS.find((l) => l.value === turnsNow()).label;

/** 세 칸을 채운 문장. edit: 적을 수 있는 칸인지 */
export function sentence({ edit = false } = {}) {
  const b = blanks();
  const blank = ([key, ph, max, label]) => (edit
    ? `<span class="nk-blank${b[key] ? '' : ' is-empty'}" contenteditable="plaintext-only" role="textbox" aria-label="${label}" data-blank="${key}" data-max="${max}" data-ph="${ph}" spellcheck="false" enterkeyhint="${key === 'say' ? 'done' : 'next'}">${esc(b[key])}</span>`
    : `<span class="nk-blank is-fixed">${esc(b[key])}</span>`);
  return `<div class="nk-sent" data-sent><div class="nk-sent__row"><div class="nk-sent__part n-t-practice">${blank(BLANKS[0])}<span>에서</span></div><div class="nk-sent__part n-t-practice">${blank(BLANKS[1])}<span>에게</span></div></div>
    <div class="nk-sent__part n-t-practice">${blank(BLANKS[2])}</div><p class="n-t-practice">하고 말할래요.</p></div>`;
}
/** 적은 말이 길어 한 줄에 안 들어가면 글자를 한 단계 줄인다 */
export function fitSentence(root) {
  const s = root.querySelector('[data-sent]'); if (!s) return;
  s.classList.remove('is-long');
  const wide = window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches;
  const tall = [...s.querySelectorAll('.nk-blank')].some((b) => b.offsetHeight > parseFloat(getComputedStyle(b).fontSize) * 1.1 * 1.7 + 24);
  const [a, c] = s.querySelectorAll('.nk-sent__row > .nk-sent__part');
  s.classList.toggle('is-long', tall || s.scrollWidth > s.clientWidth + 1 || (wide && c.offsetTop > a.offsetTop + 20));
}

export function render() {
  const n = getSavedSituations().length;
  return `<div class="n-page nk-make">
    ${nHead({ title: '내 상황 만들기', back: '#/practice/situation', side: n ? `<button type="button" class="nk-past n-t-sub-b" data-saved aria-haspopup="dialog">${nIcon('talk')}<span>전에 만든 상황</span></button>` : '' })}
    ${sentence({ edit: true })}
    <div class="nk-make__rows">${nRow({ icon: 'gear', label: '대화 설정', note: `${lengthLabel()} 길이`, attrs: { 'data-set': true, 'aria-haspopup': 'dialog' } })}${n ? nRow({ icon: 'talk', label: '전에 만든 상황', note: `${n}개`, attrs: { 'data-saved': true, 'aria-haspopup': 'dialog' } }) : ''}</div>
    <div class="nk-make__acts">${nButton({ label: '대화 만들기', kind: 'main', id: 'nk-make', attrs: { 'aria-disabled': String(!blanksFull()) } })}${nButton({ label: '대화 설정', icon: 'gear', cls: 'nk-make__set', attrs: { 'data-set': true, 'aria-haspopup': 'dialog' } })}</div>
  </div>`;
}

export function mount(root, ctx) {
  const b = blanks();
  const make = root.querySelector('#nk-make');
  const els = [...root.querySelectorAll('[data-blank]')];
  const sync = () => { make.setAttribute('aria-disabled', String(!blanksFull())); fitSentence(root); };
  const clean = (s) => s.replace(/\s+/g, ' ').replace(/^\s/, '');
  const put = (el, text) => { b[el.dataset.blank] = text; el.classList.toggle('is-empty', !text); sync(); };
  const trimTo = (el) => { // 너무 길면 끝을 자르고 커서는 맨 뒤로
    const max = Number(el.dataset.max); const t = clean(el.textContent);
    if (t.length > max || /\n/.test(el.textContent)) {
      el.textContent = t.slice(0, max);
      const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    }
    put(el, clean(el.textContent).trimEnd());
  };
  els.forEach((el, i) => {
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'; // 이 값을 모르는 브라우저
    el.addEventListener('input', (e) => { if (e.isComposing) { put(el, clean(el.textContent).trimEnd()); return; } trimTo(el); });
    el.addEventListener('compositionend', () => trimTo(el));
    el.addEventListener('blur', () => { if (!b[el.dataset.blank]) el.textContent = ''; });
    el.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, clean(e.clipboardData.getData('text/plain'))); });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (els[i + 1]) els[i + 1].focus(); else { el.blur(); make.focus(); }
    });
  });

  make.addEventListener('click', () => {
    if (!blanksFull()) { els.find((el) => !b[el.dataset.blank])?.focus(); return; }
    const { where, who, say } = b;
    p9State.prompt = `${where}에서 ${who}에게 "${say}" 하고 말할래요.`;
    p9State.otherRole = who;
    p9State.myRole = '';
    const g = guessPlaceRole(`${where} ${who}`); p9State.place = g.place; p9State.role = who;
    p9State.swapped = {}; p9State.completedOnce = false; p9State.customTurns = null; p9State.genPromise = null;
    ctx.go('#/practice/my-situation/loading');
  });

  const openSet = (anchor) => {
    const phone = window.matchMedia('(max-width: 599.98px)').matches;
    const o = openPanel({
      title: '대화 설정', anchor, width: 480,
      body: `<div class="n-win__group"><span class="n-win__label">길이</span>${nPick({ id: 'nk-len', options: LENGTHS, value: turnsNow(), label: '길이' })}</div><div class="n-win__group"><span class="n-win__label">어렵기</span>${nPick({ id: 'nk-lev', options: LEVELS, value: p9State.level || 'auto', label: '어렵기' })}</div>`,
    });
    o.over.classList.add('nk-set'); nkCloseX(o);
    if (!phone) { // 단추 바로 위, 왼쪽을 맞춘다
      const r = anchor.getBoundingClientRect(); const w = o.win.getBoundingClientRect();
      o.win.style.left = `${Math.max(20, Math.min(r.left, innerWidth - w.width - 20))}px`;
      o.win.style.top = `${Math.max(20, r.top - 12 - w.height)}px`;
    }
    o.win.querySelector('#nk-len').addEventListener('n-pick', (e) => {
      p9State.turns = Number(e.detail.value); p9State.length = p9State.turns <= 4 ? 'short' : 'normal';
      const note = root.querySelector('.nk-make__rows [data-set] .n-row__note'); if (note) note.textContent = `${lengthLabel()} 길이`;
    });
    o.win.querySelector('#nk-lev').addEventListener('n-pick', (e) => { p9State.level = e.detail.value; });
  };
  root.querySelectorAll('[data-set]').forEach((x) => x.addEventListener('click', () => openSet(x)));

  const openSaved = (anchor) => {
    const list = getSavedSituations();
    const o = nkSide({ title: '전에 만든 상황', anchor, body: `<div class="n-rows nk-saved">${list.map((s, i) => nRow({ icon: 'talk', label: s.title, attrs: { 'data-i': i } })).join('')}</div>` });
    o.win.querySelector('.nk-saved').addEventListener('click', (e) => {
      const row = e.target.closest('[data-i]'); if (!row) return;
      const s = list[Number(row.dataset.i)];
      Object.assign(b, s.blanks ?? { where: getPlaceMeta(s.place).label, who: s.role || '직원', say: s.title || '' });
      if (s.turns) p9State.turns = s.turns;
      els.forEach((el) => { el.textContent = b[el.dataset.blank]; el.classList.toggle('is-empty', !b[el.dataset.blank]); });
      const note = root.querySelector('.nk-make__rows [data-set] .n-row__note'); if (note) note.textContent = `${lengthLabel()} 길이`;
      o.close(); sync();
    });
  };
  root.querySelectorAll('[data-saved]').forEach((x) => x.addEventListener('click', () => openSaved(x)));

  sync();
  document.fonts?.ready.then(() => { if (root.isConnected) fitSentence(root); });
  const onResize = () => fitSentence(root);
  window.addEventListener('resize', onResize);
  return () => window.removeEventListener('resize', onResize);
}
