// 커리큘럼 판(연습 탭·놀이 탭·상황 대화가 같이 쓴다) — docs/app/curriculum-ui.md 6·9절
// 세로 줄 사다리: 줄 = 단계 단추(잠금 없음). 고른 줄이 그 자리에서 펼쳐져 그림 · 한 줄 · 이유(최근 답 눈금) · 시작 단추.
// 상황 대화는 장소를 자동으로 고르고 '다른 장소로'만 남긴다.
import { nButton, nIcon, nSoundWave, esc, appear, openPanel } from '../nd.js';
import { doka } from '../mascot.js';
import { TOP_CONFUSED } from './dc3-extra.js';
import {
  ladderOf, relTag, stageHref, startLabel, STATE_WORD, listenPairOf, pickPlace, PLACE_WHY, recentOf, THEMES, GAMES, stageOfUnit, mixPlan,
} from '../curriculum.js';
import { practiceArt } from './nd-practice-art.js';
import STAGES from '../data/listen-stages.json' with { type: 'json' };
import { pairDone } from '../learner.js';
import { PLACES, placeTurns, nextVariant } from './situation-data.js';

const defOf = (key) => THEMES[key] || GAMES[key];
const PAIR_BY_ID = new Map(STAGES.pairs.map((p) => [p.id, p]));
/** 듣기 n단계의 소리 짝(소리가 다 있는 것만) */
const pairsOfStage = (n) => STAGES.pairs.filter((p) => p.ready && stageOfUnit(p.unit) === n);
/** 듣기: 고른 짝(pair id)이 그 단계 것이면 그 짝, 아니면 사다리가 정한 짝 */
const listenPick = (lad, n, pairId) => {
  const mine = pairId ? PAIR_BY_ID.get(pairId) : null;
  return listenPairOf(n, mine && stageOfUnit(mine.unit) === n ? mine : lad.pair);
};
/** 듣기: 자동 섞기인가. 짝이 둘 이상인 단계에서 내가 그 단계 짝을 직접 고르지 않았으면 섞기(기본) */
const listenMix = (n, pairId) => {
  if (pairsOfStage(n).length < 2) return false;
  const mine = pairId && pairId !== 'mix' ? PAIR_BY_ID.get(pairId) : null;
  return !(mine && stageOfUnit(mine.unit) === n);
};

/** 내 헷갈린 소리(자모). 기록이 없으면 빈 목록 */
const weakJamo = () => [...new Set(TOP_CONFUSED.flatMap((c) => [c.a, c.b]).filter((x) => /^[ㄱ-ㅣ]$/.test(x || '')))];
const placeText = (id) => ['short', 'long'].map((len) => placeTurns(id, len, 0).map((t) => t.text).join(' ')).join(' ');
/** 상황 대화 장소 자동 고르기. not: 빼고 고를 장소 */
export function autoPlace(not = []) {
  const p = pickPlace(PLACES.map((x) => ({ id: x.id, text: placeText(x.id) })), { recent: recentOf('talk'), weak: weakJamo(), not });
  const place = p && PLACES.find((x) => x.id === p.id);
  return place ? { id: place.id, name: place.title, why: PLACE_WHY[p.why] } : null;
}

/* ───────── 그림 ───────── */
function stagePic(key, n, lad, place, gamePic, lp) {
  if (key === 'listen') {
    const p = lp;
    if (!p) return '';
    return `<div class="ncu-pic is-sounds" aria-hidden="true">${p.set.slice(0, 3).map((w, i) => `<span class="ncu-snd"><span class="ncu-snd__w">${esc(w)}</span>${nSoundWave({ syl: w, tone: i ? 'point' : 'blue', thin: true, label: '' }).replace(/ role="img" aria-label="[^"]*"/, '')}</span>`).join('')}</div>`;
  }
  if (key === 'talk' && place) return `<div class="ncu-pic is-place" aria-hidden="true">${practiceArt('talk')}<span class="ncu-pic__name n-t-title">${esc(place.name)}</span></div>`;
  if (THEMES[key]) return `<div class="ncu-pic" aria-hidden="true">${practiceArt(THEMES[key].art)}</div>`;
  return gamePic ? `<div class="ncu-pic is-game" aria-hidden="true">${gamePic}</div>` : '';
}

/** 자동 섞기 그림: 이번에 많이 섞일 짝 3개에서 낱말 하나씩(파형 셋이 서로 다른 주제) */
function mixPic(n) {
  const top = mixPlan(n).slice(0, 3).map((x) => x.p.set[0]);
  return `<div class="ncu-pic is-sounds is-mix" aria-hidden="true">${top.map((w, i) => `<span class="ncu-snd"><span class="ncu-snd__w">${esc(w)}</span>${nSoundWave({ syl: w, tone: i ? 'point' : 'blue', thin: true, label: '' }).replace(/ role="img" aria-label="[^"]*"/, '')}</span>`).join('')}</div>`;
}

/** 최근 답 눈금(맞음 = 채움, 다시 = 빈 칸). 판 기록은 '한 번 = 한 칸' */
function ticks(lad, n) {
  const st = lad.stages[n - 1]?.stat; if (!st) return '';
  if (st.kind === 'rounds') {
    const total = Math.max(st.tries, lad.stages[n - 1].def.enough);
    return st.tries ? `<span class="ncu-ticks" aria-hidden="true">${Array.from({ length: Math.min(8, total) }, (_, i) => `<i${i < st.tries ? ' class="is-on"' : ''}></i>`).join('')}</span>` : '';
  }
  return st.ticks.length ? `<span class="ncu-ticks" aria-hidden="true">${st.ticks.map((ok) => `<i${ok ? ' class="is-on"' : ''}></i>`).join('')}</span>` : '';
}

/* ───────── 판 ───────── */
/**
 * key: 유형·놀이 열쇠, open: 펼친 단계(없으면 추천), place: 상황 대화 자동 장소, gamePic: 놀이 그림, titleTag: 제목 태그
 * 돌려주는 값: 판 HTML
 */
export function currPanel({ key, open = null, place = null, pair = null, gamePic = '', titleTag = 'h2', uid = 'ncu', split = false }) {
  const lad = ladderOf(key);
  const def = defOf(key);
  const on = open && lad.stages[open - 1] ? open : lad.rec;
  const pos = lad.learning ? '내 단계 찾는 중' : lad.here ? `지금 ${lad.here} / ${lad.total}` : `${lad.total}단계 모두 익혔어요`;
  const rows = lad.stages.map((s) => {
    const isOpen = s.n === on;
    const here = !lad.learning && lad.here === s.n;
    const start = lad.learning && lad.start === s.n;
    const rec = lad.rec === s.n;
    const word = here ? (rec ? '지금 여기 · 추천' : '지금 여기') : start ? (rec ? '시작 위치 · 추천' : '시작 위치') : rec ? '추천' : !s.ready ? STATE_WORD.soon : s.state === 'passed' ? STATE_WORD.passed : s.state === 'tried' ? STATE_WORD.tried : relTag(lad, s.n);
    const mark = here || start ? `<span class="ncu-doka${start ? ' is-start' : ''}" aria-hidden="true">${doka({ size: 30, blink: false, label: '' })}</span>` : '';
    const cls = `ncu-row${isOpen ? ' is-open' : ''}${s.ready ? '' : ' is-soon'}${s.state === 'passed' ? ' is-passed' : ''}${rec ? ' is-rec' : ''}`;
    const btn = `<button type="button" class="ncu-row__btn" data-stage="${s.n}" aria-expanded="${isOpen}" aria-controls="${uid}-d${s.n}"><span class="ncu-n n-num" aria-hidden="true">${s.state === 'passed' ? nIcon('check', { cls: 'ncu-n__ok' }) : s.n}</span><span class="ncu-name"><span class="sr-only">${s.n}단계 </span>${esc(s.name)}</span>${word ? `<span class="ncu-state${rec ? ' is-rec' : ''}">${mark}<span>${esc(word)}</span></span>` : ''}</button>`;
    if (!isOpen || split) return `<li class="${cls}">${btn}</li>`;
    return `<li class="${cls}">${btn}<div class="ncu-detail" id="${uid}-d${s.n}">${detail(key, s, lad, place, gamePic, pair)}</div></li>`;
  }).join('');
  return `<section class="ncu" data-key="${key}" aria-labelledby="${uid}-h">
    <div class="ncu-head"><${titleTag} class="n-t-card" id="${uid}-h">${esc(def.name)}</${titleTag}><span class="ncu-pos n-t-body">${esc(pos)}</span></div>
    ${split ? `<div class="ncu-split"><ol class="ncu-rows">${rows}</ol><div class="ncu-detail ncu-pane" id="${uid}-d${on}">${detail(key, lad.stages[on - 1], lad, place, gamePic, pair)}</div></div>` : `<ol class="ncu-rows">${rows}</ol>`}
  </section>`;
}

function detail(key, s, lad, place, gamePic, pairId) {
  const n = s.n;
  const st = s.def;
  const mix = key === 'listen' && s.ready && listenMix(n, pairId);
  const lp = key === 'listen' && !mix ? listenPick(lad, n, pairId) : null;
  let line = s.line;
  if (key === 'talk' && place && s.ready) line = `${s.line} ${place.why}`;
  const why = n === lad.rec ? lad.why : '';
  const href = !s.ready ? '' : mix ? `#/practice/listen?mix=${n}` : stageHref(key, n, { pair: lp || lad.pair, place: place?.id, variant: place ? nextVariant(place.id, st.len || 'long') : 0 });
  const label = !s.ready ? '곧 열려요' : mix ? `${st.name} 시작` : startLabel(key, n, { pair: lp || lad.pair, placeName: place?.name });
  const start = s.ready
    ? nButton({ label, kind: 'main', href, block: true, cls: 'ncu-go', attrs: { 'data-go': n } })
    : nButton({ label, kind: 'main', block: true, disabled: true, cls: 'ncu-go' });
  const talkActs = key === 'talk' ? `<div class="ncu-acts">${nButton({ label: '다른 장소로', kind: 'white', icon: 'again', attrs: { 'data-reroll': '' } })}${nButton({ label: '내 상황 만들기', kind: 'white', href: '#/practice/my-situation' })}</div>` : '';
  const chips = key === 'listen' && s.ready ? pairChips(n, lp, mix) : '';
  return `${mix ? mixPic(n) : stagePic(key, n, lad, place, gamePic, lp)}${chips}
    <p class="ncu-line n-t-body">${esc(line)}</p>
    ${why ? `<p class="ncu-why n-t-body">${lad.whyN ? ticks(lad, lad.whyN) : ''}<span>${esc(why)}</span></p>` : ''}
    ${start}${talkActs}`;
}

/** 듣기: 이 단계의 다른 소리 짝을 바로 고르는 칩(예전 '듣기 단원' 화면의 짝 고르기를 창 안으로 옮겼다) */
function pairChips(n, lp, mix) {
  const ps = pairsOfStage(n);
  if (ps.length < 2) return '';
  const auto = `<button type="button" class="n-pick__opt ncu-pair is-mix" data-pair="mix" aria-pressed="${mix}">${nIcon('again', { cls: 'ncu-pair__ok' })}<span>자동 섞기</span></button>`;
  return `<div class="ncu-pairs" role="group" aria-label="${n}단계 소리 짝 고르기">${auto}${ps.map((p) => {
    const on = lp?.id === p.id; const done = pairDone(p.id);
    return `<button type="button" class="n-pick__opt ncu-pair${done ? ' is-done' : ''}" data-pair="${p.id}" aria-pressed="${on}"${done ? ` aria-label="${esc(`${p.set.join(', ')}, 익숙해요`)}"` : ''}>${done ? nIcon('check', { cls: 'ncu-pair__ok' }) : ''}<span>${esc(p.set.join('·'))}</span></button>`;
  }).join('')}</div>`;
}

/**
 * 판 동작: 줄 누르면 그 자리에서 펼치기(한 번에 하나), 상황 대화의 '다른 장소로'.
 * host: 판을 담은 요소, get(): 지금 상태 {key, open, place, gamePic}, set(next): 상태 바꾸고 다시 그리기
 */
export function bindCurr(host, { get, set, onGo }) {
  const onClick = (e) => {
    const row = e.target.closest('.ncu-row__btn');
    if (row) {
      const n = Number(row.dataset.stage);
      const cur = get();
      const keep = !!host.querySelector('.ncu-split'); // 두 칸 창: 같은 줄을 다시 눌러도 오른쪽은 그대로
      set({ ...cur, open: !keep && cur.open === n && row.getAttribute('aria-expanded') === 'true' ? -1 : n });
      const again = host.querySelector(`.ncu-row__btn[data-stage="${n}"]`);
      again?.focus({ preventScroll: true });
      const d = host.querySelector('.ncu-detail'); if (d) appear(d, { y: 6, ms: 200 });
      return;
    }
    const chip = e.target.closest('[data-pair]');
    if (chip) {
      set({ ...get(), pair: chip.dataset.pair });
      host.querySelector(`[data-pair="${chip.dataset.pair}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest('[data-reroll]')) {
      const cur = get();
      set({ ...cur, place: autoPlace(cur.place ? [cur.place.id] : []) });
      host.querySelector('[data-reroll]')?.focus({ preventScroll: true });
      const pic = host.querySelector('.ncu-pic'); if (pic) appear(pic, { y: 4, ms: 180 });
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go) onGo?.(get(), Number(go.dataset.go), go.getAttribute('href') || '');
  };
  host.addEventListener('click', onClick);
  return () => host.removeEventListener('click', onClick);
}

/** 놀이 칸 아래 작은 눈금(지금 단계까지 채움). 기록이 적으면 빈 눈금 */
export function gameTicks(total, at) {
  return `<span class="ncu-gtick" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i${i < at ? ' class="is-on"' : ''}></i>`).join('')}</span>`;
}

/**
 * 자세히 창(놀이 탭에서 쓰던 아래에서 올라오는 창을 연습 탭도 같이 쓴다). 폰은 아래 창, 태블릿·PC는 가운데 창(nd-curr.css).
 * key: 유형·놀이 열쇠, state: 처음 상태 {open, place, pair}, gamePic: 놀이 그림, from: 닫으면 돌아갈 단추,
 * onGo(state, n): 시작 단추를 누를 때, onClose(): 닫힐 때. 돌려주는 값 {close}
 */
export function openCurrSheet({ key, title, state = {}, gamePic = '', from = null, onGo, onClose }) {
  let st = { key, open: null, place: null, pair: null, ...state, gamePic };
  const wide = window.matchMedia('(min-width: 1024px)'); // 창이 넓으면(PC·가로 태블릿) 두 칸(왼쪽 단계 목록, 오른쪽 펼친 단계)
  const draw = () => currPanel({ ...st, uid: 'ncu-s', split: wide.matches });
  const o = openPanel({ title, body: `<div class="ncu-sheetbody">${draw()}</div>`, width: 520, dim: true, onClose: () => { off(); wide.removeEventListener('change', onWide); from?.focus({ preventScroll: true }); onClose?.(); } });
  o.over.classList.add('ncu-sheet');
  const body = o.win.querySelector('.ncu-sheetbody');
  const off = bindCurr(body, { get: () => st, set: (next) => { st = next; body.innerHTML = draw(); }, onGo });
  const onWide = () => { body.innerHTML = draw(); }; wide.addEventListener('change', onWide);
  // 칩 줄을 끝까지 밀면 오른쪽 흐림을 걷는다
  body.addEventListener('scroll', (e) => { const r = e.target; if (r.classList?.contains('ncu-pairs')) r.classList.toggle('is-end', r.scrollLeft + r.clientWidth >= r.scrollWidth - 2); }, true);
  // 작은 폰에서도 펼친 단계의 시작 단추가 처음부터 보이게 창 안을 내려 둔다
  const go = body.querySelector('.ncu-go'); if (go) { const w = o.win; const gb = go.getBoundingClientRect(); const wb = w.getBoundingClientRect(); if (gb.bottom > wb.bottom - 16) w.scrollTop += gb.bottom - wb.bottom + 16; }
  return { close: () => o.close(), get: () => st };
}
