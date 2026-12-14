// 커리큘럼 판(연습 탭·놀이 탭·상황 대화가 같이 쓴다) — docs/app/curriculum-ui.md 6·9절
// 세로 줄 사다리: 줄 = 단계 단추(잠금 없음). 고른 줄이 그 자리에서 펼쳐져 그림 · 한 줄 · 이유(최근 답 눈금) · 시작 단추.
// 상황 대화는 장소를 자동으로 고르고 '다른 장소로'만 남긴다.
import { nButton, nIcon, nSoundWave, esc, appear } from '../nd.js';
import { doka } from '../mascot.js';
import { TOP_CONFUSED } from './dc3-extra.js';
import {
  ladderOf, pickNote, stageHref, startLabel, STATE_WORD, listenPairOf, pickPlace, PLACE_WHY, recentOf, THEMES, GAMES,
} from '../curriculum.js';
import { practiceArt } from './nd-practice-art.js';
import { PLACES, placeTurns, nextVariant } from './situation-data.js';

const defOf = (key) => THEMES[key] || GAMES[key];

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
function stagePic(key, n, lad, place, gamePic) {
  if (key === 'listen') {
    const p = listenPairOf(n, lad.pair);
    if (!p) return '';
    return `<div class="ncu-pic is-sounds" aria-hidden="true">${p.set.slice(0, 3).map((w, i) => `<span class="ncu-snd"><span class="ncu-snd__w">${esc(w)}</span>${nSoundWave({ syl: w, tone: i ? 'point' : 'blue', thin: true, label: '' }).replace(/ role="img" aria-label="[^"]*"/, '')}</span>`).join('')}</div>`;
  }
  if (key === 'talk' && place) return `<div class="ncu-pic is-place" aria-hidden="true">${practiceArt('talk')}<span class="ncu-pic__name n-t-title">${esc(place.name)}</span></div>`;
  if (THEMES[key]) return `<div class="ncu-pic" aria-hidden="true">${practiceArt(THEMES[key].art)}</div>`;
  return gamePic ? `<div class="ncu-pic is-game" aria-hidden="true">${gamePic}</div>` : '';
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
export function currPanel({ key, open = null, place = null, gamePic = '', titleTag = 'h2', uid = 'ncu' }) {
  const lad = ladderOf(key);
  const def = defOf(key);
  const on = open && lad.stages[open - 1] ? open : lad.rec;
  const pos = lad.learning ? '아직 알아보는 중' : lad.here ? `지금 ${lad.here} / ${lad.total}` : `${lad.total}단계 모두 익혔어요`;
  const rows = lad.stages.map((s) => {
    const isOpen = s.n === on;
    const here = !lad.learning && lad.here === s.n;
    const start = lad.learning && lad.start === s.n;
    const rec = lad.rec === s.n;
    const word = here ? (rec ? '지금 여기 · 추천' : '지금 여기') : start ? (rec ? '시작 위치 · 추천' : '시작 위치') : rec ? '추천' : STATE_WORD[s.state];
    const mark = here || start ? `<span class="ncu-doka${start ? ' is-start' : ''}" aria-hidden="true">${doka({ size: 30, blink: false, label: '' })}</span>` : '';
    const cls = `ncu-row${isOpen ? ' is-open' : ''}${s.ready ? '' : ' is-soon'}${s.state === 'passed' ? ' is-passed' : ''}${rec ? ' is-rec' : ''}`;
    const btn = `<button type="button" class="ncu-row__btn" data-stage="${s.n}" aria-expanded="${isOpen}" aria-controls="${uid}-d${s.n}"><span class="ncu-n n-num" aria-hidden="true">${s.state === 'passed' ? nIcon('check', { cls: 'ncu-n__ok' }) : s.n}</span><span class="ncu-name"><span class="sr-only">${s.n}단계 </span>${esc(s.name)}</span>${word ? `<span class="ncu-state${rec ? ' is-rec' : ''}">${mark}<span>${esc(word)}</span></span>` : ''}</button>`;
    if (!isOpen) return `<li class="${cls}">${btn}</li>`;
    return `<li class="${cls}">${btn}<div class="ncu-detail" id="${uid}-d${s.n}">${detail(key, s, lad, place, gamePic)}</div></li>`;
  }).join('');
  return `<section class="ncu" data-key="${key}" aria-labelledby="${uid}-h">
    <div class="ncu-head"><${titleTag} class="n-t-card" id="${uid}-h">${esc(def.name)}</${titleTag}><span class="ncu-pos n-t-body">${esc(pos)}</span></div>
    <ol class="ncu-rows">${rows}</ol>
  </section>`;
}

function detail(key, s, lad, place, gamePic) {
  const n = s.n;
  const note = pickNote(lad, n);
  const st = s.def;
  const extra = [];
  if (st.noise) extra.push('소리는 편한 크기로 맞춰요.');
  if (st.mask) extra.push('입 모양 대신 소리와 글을 봐요.');
  let line = s.line;
  if (key === 'talk' && place && s.ready) line = `${s.line} ${place.why}`;
  const why = n === lad.rec ? lad.why : '';
  const href = s.ready ? stageHref(key, n, { pair: lad.pair, place: place?.id, variant: place ? nextVariant(place.id, st.len || 'long') : 0 }) : '';
  const label = s.ready ? startLabel(key, n, { pair: lad.pair, placeName: place?.name }) : '곧 열려요';
  const start = s.ready
    ? nButton({ label, kind: 'main', href, block: true, cls: 'ncu-go', attrs: { 'data-go': n } })
    : nButton({ label, kind: 'main', block: true, disabled: true, cls: 'ncu-go' });
  const talkActs = key === 'talk' ? `<div class="ncu-acts">${nButton({ label: '다른 장소로', kind: 'white', icon: 'again', attrs: { 'data-reroll': '' } })}${nButton({ label: '내 상황 만들기', kind: 'white', href: '#/practice/my-situation' })}</div>` : '';
  return `${stagePic(key, n, lad, place, gamePic)}
    <p class="ncu-line n-t-body">${esc([line, ...extra].join(' '))}</p>
    ${why ? `<p class="ncu-why n-t-body">${lad.whyN ? ticks(lad, lad.whyN) : ''}<span>${esc(why)}</span></p>` : ''}
    ${note ? `<p class="ncu-note n-t-body">${esc(note)}</p>` : ''}
    ${start}${talkActs}`;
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
      set({ ...cur, open: cur.open === n && row.getAttribute('aria-expanded') === 'true' ? -1 : n });
      const again = host.querySelector(`.ncu-row__btn[data-stage="${n}"]`);
      again?.focus({ preventScroll: true });
      const d = host.querySelector('.ncu-detail'); if (d) appear(d, { y: 6, ms: 200 });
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
    if (go) onGo?.(get(), Number(go.dataset.go));
  };
  host.addEventListener('click', onClick);
  return () => host.removeEventListener('click', onClick);
}

/** 놀이 칸 아래 작은 눈금(지금 단계까지 채움). 기록이 적으면 빈 눈금 */
export function gameTicks(total, at) {
  return `<span class="ncu-gtick" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i${i < at ? ' class="is-on"' : ''}></i>`).join('')}</span>`;
}
