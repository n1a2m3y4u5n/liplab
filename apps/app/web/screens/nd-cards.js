// 새 디자인 · 카드 화면 다섯 개(T3 · C1 · C2 · C3 · C4)가 같이 쓰는 것
// - 장소(자주 · 병원 …)와 저장한 카드 읽고 쓰기. 저장은 예전 그대로 dc3-extra.js 의 store.cards / store.together
// - 큰 글씨 줄 나누기: 말 덩어리(말씀해 주세요, 있나요 …)가 떨어지지 않게 줄을 나누고 칸에 맞춘다
import { CARDS, QUICK_CARDS, TOGETHER_LINES, USER } from '../data.js';
import { store, newCardId, saveShared } from './dc3-extra.js';
import { nButton, esc } from '../nd.js';
import { isExhibit } from '../exhibit.js';

/* ───────── 장소 ───────── */
export const PLACES = [
  { key: 'often', label: '자주' }, { key: 'hospital', label: '병원' }, { key: 'bank', label: '은행' }, { key: 'restaurant', label: '식당' },
  { key: 'office', label: '관공서' }, { key: 'meeting', label: '회의' }, { key: 'phone', label: '전화' },
];
const KEYS = new Set(PLACES.map((p) => p.key));
/** 카드가 들어간 장소들. places 가 없는 예전 카드는 situation · pinned 로 읽는다 */
export function placesOf(c) {
  if (Array.isArray(c.places) && c.places.length) return c.places;
  const at = KEYS.has(c.situation) ? [c.situation] : ['often'];
  return c.pinned && !at.includes('often') ? ['often', ...at] : at;
}
function setPlaces(c, places) {
  const list = PLACES.map((p) => p.key).filter((k) => places.includes(k));
  c.places = list.length ? list : ['often'];
  c.pinned = c.places.includes('often');
  c.situation = c.places.find((k) => k !== 'often') ?? 'general';
  return c;
}

/* ───────── 저장한 카드 ───────── */
const MARK = 'liplab.cards.nd1';
let ready = false;
/** 예전 카드를 새 장소 나눔으로 한 번만 옮긴다.
    예전 첫 화면의 '자주 쓰는 말' 여섯 개가 '자주'의 카드가 되고, 손대지 않은 예전 '일반' 예시는 빠진다. 사용자가 만든 카드는 모두 남는다 */
export function ensureCards() {
  if (ready) return; ready = true;
  // 실제 모드: 예시 문장을 내 카드로 미리 넣지 않는다. 비어 있으면 '이런 말은 어때요?'에서 골라 저장한다
  if (!isExhibit()) { store.cards.forEach((c) => { if (!c.places) setPlaces(c, placesOf(c)); }); return; }
  let marked = false;
  try { marked = localStorage.getItem(MARK) === '1'; } catch { /* 저장소 없음 */ }
  if (marked && (!store.cards.length || store.cards.some((c) => c.places))) return;
  const seed = new Map(CARDS.map((c) => [c.text, c]));
  const same = (c) => { const s = seed.get(c.text); return !!s && s.situation === c.situation && !!s.pinned === !!c.pinned; };
  const quick = QUICK_CARDS.map((text) => {
    const old = store.cards.find((c) => c.text === text);
    return setPlaces(old ? { ...old } : { id: newCardId(), text }, ['often', ...(old ? placesOf(old) : [])]);
  });
  const rest = store.cards
    .filter((c) => !QUICK_CARDS.includes(c.text) && !(same(c) && c.situation === 'general'))
    .map((c) => setPlaces({ ...c }, same(c) ? [c.situation] : placesOf(c)));
  store.cards = [...quick, ...rest];
  saveShared();
  try { localStorage.setItem(MARK, '1'); } catch { /* 저장소 없음 */ }
}
export const cardsAt = (place) => store.cards.filter((c) => placesOf(c).includes(place));
export const cardById = (id) => store.cards.find((c) => String(c.id) === String(id));
export const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export function addCard(text, places) {
  const c = setPlaces({ id: newCardId(), text: oneLine(text) }, places);
  store.cards.push(c); saveShared();
  return c;
}
export function changeCard(c, text, places) { c.text = oneLine(text); setPlaces(c, places); saveShared(); }
export function removeCard(c) { store.cards = store.cards.filter((x) => x !== c); saveShared(); }
/** 카드가 하나도 없는 장소에서 권하는 말 */
export const ideasFor = (place) => (place === 'often' ? QUICK_CARDS.slice(0, 4) : CARDS.filter((c) => c.situation === place).slice(0, 4).map((c) => c.text));

/* ───────── 화면을 옮겨 다녀도 남는 것 (고른 장소 · 고른 카드 · 쓰다 만 글) ───────── */
export const ui = { place: 'often', sel: null, edit: 'new=1' };
export const drafts = new Map();
export function picked() {
  const list = cardsAt(ui.place);
  const c = list.find((x) => x.id === ui.sel) ?? list[0] ?? null;
  ui.sel = c?.id ?? null;
  return c;
}

/* ───────── 부품 ───────── */
export const placeRow = (chosen, { label = '장소', many = false } = {}) => `<div class="nc-places${many ? ' is-many' : ''}" role="group" aria-label="${esc(label)}">${PLACES.map((p) => `<button type="button" class="nc-place" data-place="${p.key}" aria-pressed="${chosen.includes(p.key)}">${p.label}</button>`).join('')}</div>`;
export const ideaRow = (text, word, attr) => `<button type="button" class="nc-item is-idea" ${attr}="${esc(text)}"><span>${esc(text)}</span><b>${word}</b></button>`;
/** 말 목록. 자주의 맨 끝에는 함께 카드로 가는 칸이 있다 */
export function listHtml(selId) {
  const list = cardsAt(ui.place);
  if (!list.length) return `<h2 class="n-t-body-b nc-list__title">이런 말은 어때요?</h2>${ideasFor(ui.place).map((t) => ideaRow(t, '저장', 'data-idea')).join('')}`;
  return `${list.map((c) => `<button type="button" class="nc-item" data-card="${esc(c.id)}" aria-pressed="${c.id === selId}"><span>${esc(c.text)}</span></button>`).join('')}${ui.place === 'often' ? '<a class="nc-item" href="#/cards/together"><span>나와 대화하는 법</span></a>' : ''}`;
}
/** 고르는 곳(PC에서는 오른쪽 칸). kind: 메뉴 'menu' | 편집 옆 'edit' */
export const chooseCol = ({ selId, kind = 'menu' }) => `<section class="nc-col${kind === 'edit' ? ' nc-pc' : ''}" aria-label="카드 고르기">
  <${kind === 'edit' ? 'p' : 'h1'} class="n-t-title nc-col__title">카드</${kind === 'edit' ? 'p' : 'h1'}>
  ${placeRow([ui.place])}
  <div class="nc-list" data-list>${listHtml(selId)}${kind === 'menu' ? nButton({ label: '카드 편집', cls: 'nc-mob nc-list__edit', block: true, attrs: { 'data-edit': true } }) : ''}</div>
  <div class="nc-tools">${kind === 'menu' ? nButton({ label: '직접 쓰기', href: '#/cards/edit?new=1', cls: 'nc-mob' }) : ''}${nButton({ label: '새 카드 만들기', kind: kind === 'menu' ? 'main' : 'plain', href: '#/cards/edit?new=1', cls: 'nc-pc nc-tools__new' })}${nButton({ label: '마주 보고 글로', href: '#/cards/across' })}</div>
</section>`;

/* ───────── 큰 글씨 ───────── */
const LINE_H = 1.1; const TRACK = -0.02;
let pen = null; const seen = new Map();
/** 글자 크기 1일 때의 너비 */
function wide(s) {
  if (seen.has(s)) return seen.get(s);
  pen ??= document.createElement('canvas').getContext('2d');
  pen.font = '700 100px "Pretendard Variable", sans-serif';
  const w = pen.measureText(s).width / 100 + [...s].length * TRACK;
  seen.set(s, w);
  return w;
}
const fontReady = (document.fonts?.load?.('700 100px "Pretendard Variable"', '가나다') ?? Promise.resolve()).then(() => seen.clear()).catch(() => {});
// 앞말에 붙는 말: 이 말 앞에서는 되도록 줄을 나누지 않는다
const STICK = /^(주(세|시|실|셔|십)|되(세|나|시)|돼요|있(나|을|어|으|습)|없(나|을|어|으|습)|수$|수는$|않|님)/;
/** 줄 나누기. 칸에 들어가지 않으면 null */
export function breakLines(text, W, H, fs) {
  const words = oneLine(text).split(' '); const n = words.length;
  const room = W / fs; const most = Math.floor((H + 3) / (LINE_H * fs));
  if (most < 1 || words.some((w) => wide(w) > room)) return null;
  const gap = wide(' ');
  const span = (a, b) => { let s = 0; for (let i = a; i < b; i += 1) s += wide(words[i]) + (i > a ? gap : 0); return s; };
  const whole = span(0, n);
  const atLeast = n > 2 && most > 1 && whole > room * 0.6 ? 2 : 1; // 한 줄에 겨우 들어가는 말은 두 줄로
  let best = null;
  const walk = (from, lines, cost) => {
    if (best && (lines.length > best.lines.length || (lines.length === best.lines.length && cost >= best.cost)) && best.lines.length >= atLeast) return;
    if (from === n) { if (lines.length >= atLeast || n < atLeast) if (!best || lines.length < best.lines.length || cost < best.cost) best = { lines, cost }; return; }
    if (lines.length >= most) return;
    for (let to = n; to > from; to -= 1) {
      const w = span(from, to); if (w > room) continue;
      walk(to, [...lines, words.slice(from, to).join(' ')], cost + w * w / room + (from && STICK.test(words[from]) ? room * 2 : 0));
    }
  };
  if (n <= 14) walk(0, [], 0);
  if (!best) { // 아주 긴 말: 앞에서부터 채운다
    const lines = []; let a = 0;
    while (a < n) { let b = a + 1; while (b < n && span(a, b + 1) <= room) b += 1; lines.push(words.slice(a, b).join(' ')); a = b; }
    if (lines.length > most) return null;
    best = { lines };
  }
  return best.lines;
}
const cssSize = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 54;
/** 칸(W×H)에 맞는 글자 크기와 줄. grow 면 칸을 가득 채우고, 아니면 size 크기에서 시작해 길면 줄인다 */
export function fitLines(text, W, H, { grow = false, size = '--n-fs-practice', min = 20 } = {}) {
  let hi = grow ? 420 : cssSize(size); let lines = breakLines(text, W, H, hi);
  if (!lines) {
    let lo = min;
    for (let i = 0; i < 12; i += 1) { const mid = (lo + hi) / 2; if (breakLines(text, W, H, mid)) lo = mid; else hi = mid; }
    hi = Math.floor(lo); lines = breakLines(text, W, H, hi);
  }
  if (grow && lines) { hi = Math.max(min, Math.floor(hi * 0.9)); lines = breakLines(text, W, H, hi) ?? lines; }
  return { fs: hi, lines };
}
/** 큰 글씨 한 칸. box 안에서 el 을 맞춘다. room() 은 칸 안의 다른 글이 쓰는 높이 */
export function bigText(box, el, { room = () => 0, ...opt } = {}) {
  let text = ''; let size = opt.size; let on = true;
  const fit = () => {
    if (!on || !text || !box.clientHeight) return;
    const cs = getComputedStyle(box);
    const W = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const H = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - room();
    const r = fitLines(text, W, H, { ...opt, size });
    el.style.fontSize = `${r.fs}px`;
    el.classList.toggle('is-long', !r.lines);
    el.innerHTML = (r.lines ?? [text]).map((l) => `<span>${esc(l)}</span>`).join(' ');
  };
  const ro = new ResizeObserver(fit); ro.observe(box);
  fontReady.then(fit);
  return {
    set(t, o = {}) { text = oneLine(t); if ('size' in o) size = o.size; fit(); },
    clear() { text = ''; el.style.fontSize = ''; el.classList.remove('is-long'); },
    fit,
    end() { on = false; ro.disconnect(); },
  };
}

/** 큰 글씨에 바로 쓰는 칸(textarea). 글이 길어지면 글자가 작아진다 */
export function bigField(box, ta, { size = '--n-fs-practice', min = 24 } = {}) {
  const fit = () => {
    const cs = getComputedStyle(box);
    const H = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (H <= 0) return;
    let fs = cssSize(size);
    ta.style.height = '0px'; ta.style.fontSize = `${fs}px`;
    const need = () => { if (ta.value) return ta.scrollHeight; const v = ta.placeholder; ta.value = v; const h = ta.scrollHeight; ta.value = ''; return h; };
    let h = need();
    while (h > H + 3 && fs > min) { fs -= 2; ta.style.fontSize = `${fs}px`; h = need(); }
    ta.style.height = `${Math.min(h, H + 3)}px`;
  };
  const ro = new ResizeObserver(fit); ro.observe(box);
  ta.addEventListener('input', fit);
  fontReady.then(fit);
  return { fit, end: () => ro.disconnect() };
}
/** 처음 보여 줄 때 줄을 말 덩어리대로 나눠 둔다(저장할 때 oneLine 으로 다시 한 줄이 된다) */
export function splitForField(box, text, size = '--n-fs-practice') {
  const cs = getComputedStyle(box);
  const r = fitLines(text, box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 6, box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), { size, min: 24 });
  return r.lines ? r.lines.join('\n') : text;
}

/** 휴대폰 글자판이 올라오면 보이는 높이에 맞춘다. el 에 --nc-vh 와 is-kb 를 넣는다 */
export function followKeyboard(el, onChange) {
  const vv = window.visualViewport; if (!vv) return () => {};
  let tall = 0; let wideNow = 0; let kb = false;
  const sync = () => {
    if (vv.scale > 1.05) return; // 손가락으로 확대해서 보는 중
    if (wideNow !== window.innerWidth) { wideNow = window.innerWidth; tall = 0; }
    tall = Math.max(tall, vv.height, window.innerHeight);
    const now = tall - vv.height > 120 && !!document.activeElement?.matches?.('input, textarea');
    if (now) { el.style.setProperty('--nc-vh', `${vv.height}px`); el.style.setProperty('--nc-vt', `${vv.offsetTop}px`); } else { el.style.removeProperty('--nc-vh'); el.style.removeProperty('--nc-vt'); }
    el.classList.toggle('is-kb', now);
    if (kb !== now) { kb = now; onChange?.(now); }
  };
  vv.addEventListener('resize', sync); vv.addEventListener('scroll', sync); sync();
  return () => { vv.removeEventListener('resize', sync); vv.removeEventListener('scroll', sync); };
}

/* ───────── 함께 카드 ───────── */
// 예전 시안 문장을 짧게 줄인 글 (피그마 확정). 사용자가 고친 줄은 건드리지 않는다
const SHORT = ['말을 걸기 전에 손짓해 주세요', '얼굴을 보며 말해 주세요', '제가 잘 들리는 쪽에서 말해 주세요', '천천히, 또박또박 말해 주세요', '못 알아들으면 다른 말로 바꿔 주세요', '숫자와 이름은 글로 보여 주세요'];
export const MORE_LINES = ['마스크를 잠깐 내려 주세요', '시끄러운 곳에서는 글로 적어 주세요', '여럿이면 한 사람씩 말해 주세요', '이야기가 바뀌면 먼저 알려 주세요'];
export function togetherLines() {
  store.together.forEach((l) => { const i = TOGETHER_LINES.indexOf(l.text); if (i >= 0) l.text = SHORT[i]; });
  return store.together.filter((l) => l.on !== false);
}
/** 카드에 없는 말: 권하는 네 줄 + 뺀 줄 */
export function moreLines(now) {
  const inCard = new Set(now.map((l) => l.text));
  const off = store.together.map((l) => l.text);
  return [...new Set([...MORE_LINES, ...off])].filter((t) => t && !inCard.has(t));
}
/** 카드에 넣은 줄을 저장한다. 빠진 줄은 꺼 둔 채로 남아 '더 넣을 수 있는 말'에 다시 나온다 */
export function saveTogether(lines) {
  const inCard = new Set(lines.map((l) => l.text)); const ids = new Set(lines.map((l) => l.id));
  const off = store.together.filter((l) => !ids.has(l.id) && !inCard.has(l.text) && !MORE_LINES.includes(l.text)).map((l) => ({ ...l, on: false }));
  store.together = [...lines.map((l) => ({ ...l, on: true })), ...off];
  saveShared();
}
export const newLine = (text = '') => ({ id: newCardId(), text, on: true });
/** 카드 주인의 이름. 예약 카드에 적힌 온 이름이 있으면 그 이름 */
export function ownerName() {
  const full = /예약자 이름은 (.+?)입니다/.exec(QUICK_CARDS.join('\n'))?.[1] ?? '';
  return USER.name && full.endsWith(USER.name) ? full : USER.name;
}
