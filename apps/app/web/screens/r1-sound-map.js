// R1 · 소리 지도 (작업 SOUNDMAP 12-18: 예전 LipLab-New 피그마 '기록 / 소리 지도' 모양으로 다시 짬)
// 소리 20개를 낮은·가운데·높은 소리 세 묶음(입 모양은 입 모양 여섯 묶음)으로 놓고, 칸마다 익숙해요·연습 중·아직을 모양으로 보인다.
// 칸을 누르면 큰 글자·재생·그 소리 물결·최근 10번 결과·가장 자주 헷갈린 소리를 본다(PC·태블릿은 지도 아래 판, 폰은 아래에서 올라오는 창).
// 자료는 내가 한 연습 기록(learn-store 의 events, 첫 시도만)만 쓴다. 시안 값·가짜 숫자 없음.
// 상태 판정
//  - 듣기: 앱 규칙 그대로(learn-store applyLearning → PHONEMES.state, 기록 첫 화면 타일과 같은 값).
//    듣기·독화·복습 첫 시도 3번 이상이고 80% 이상 = 익숙해요 / 기록이 있으면 연습 중 / 없으면 아직
//  - 입 모양: 같은 문턱을 독화 기록에만 쓴다
//  - 말하기: 그 소리가 든 최근 10문장 중 채점기가 그 소리를 짚은(tok) 적이 있으면 '짚혔어요', 없으면 '말해 봤어요', 말한 적 없으면 '아직'
// 주소: ?type=listen|lips|speak · ?j=ㅅ(고른 소리) · ?state=empty(기록 없음 보기)
import { nHead, nIcon, nButton, nSoundWave, openPanel, at, esc } from '../nd.js';
import { PHONEMES } from '../data.js';
import { applyLearning } from '../learn-store.js';
import { say, stop as stopSay } from '../tts-play.js';
import { josa, learnRaw, recordState } from './t4-records.js';

export const nd = true;

const MODES = [{ value: 'listen', label: '듣기' }, { value: 'lips', label: '입 모양' }, { value: 'speak', label: '말하기' }];
const BANDS = [
  { name: '낮은 소리', j: ['ㅜ', 'ㅡ', 'ㅁ', 'ㄴ', 'ㅇ', 'ㅗ', 'ㅓ', 'ㅏ', 'ㄹ'], cols: 5, turns: 5 },
  { name: '가운데 소리', j: ['ㅂ', 'ㅍ', 'ㄱ', 'ㅎ', 'ㅋ', 'ㅣ', 'ㄷ', 'ㅌ'], cols: 4, turns: 11 },
  { name: '높은 소리', j: ['ㅅ', 'ㅈ', 'ㅊ'], cols: 2, turns: 21 },
];
const MOUTHS = [
  { name: '다문 입', mouth: 'closed', j: ['ㅁ', 'ㅂ', 'ㅍ'], cols: 2, say: '입술이 닫혔다 떨어지는 입이에요' },
  { name: '둥근 입', mouth: 'round', j: ['ㅗ', 'ㅜ'], cols: 1, say: '입술을 둥글게 내미는 입이에요' },
  { name: '편 입', mouth: 'spread', j: ['ㅣ', 'ㅡ'], cols: 1, say: '입꼬리를 옆으로 당긴 입이에요' },
  { name: '벌린 입', mouth: 'open', j: ['ㅏ', 'ㅓ'], cols: 1, say: '턱이 내려가 크게 벌린 입이에요' },
  { name: '이가 보이는 입', mouth: 'teeth', j: ['ㅅ', 'ㅈ', 'ㅊ'], cols: 2, say: '이가 보이는 입이에요' },
  { name: '입 안에서 나는 소리', mouth: 'inside', j: ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅎ', 'ㅋ', 'ㅌ', 'ㅇ'], cols: 4, say: '입 안에서 나서 입술로는 잘 안 보여요' },
];
const groupsOf = (mode) => (mode === 'lips' ? MOUTHS : BANDS);
const STATE_WORD = {
  listen: { familiar: '익숙해요', practicing: '연습 중', todo: '아직' },
  lips: { familiar: '익숙해요', practicing: '연습 중', todo: '아직' },
  speak: { familiar: '말해 봤어요', practicing: '짚혔어요', todo: '아직' },
};
const LAST = 10;
/** 판 맨 아래 '이 소리 연습'이 가는 곳(옛 소리 지도의 '줄 누르면 연습' 규칙 그대로) */
const GO = { listen: '#/practice/listen', lips: '#/practice/lipread', speak: '#/practice/speak' };

/* ───────── 소리 모양 ───────── */
const VOWELS = new Set(['ㅏ', 'ㅓ', 'ㅗ', 'ㅜ', 'ㅡ', 'ㅣ']);
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
/** 들려주고 물결로 그릴 한 글자: 자음은 + ㅏ(사), 모음은 ㅇ + 모음(우), ㅇ 은 받침으로(앙) */
export function sylOf(j) {
  if (j === 'ㅇ') return '앙';
  const c = VOWELS.has(j) ? CHO.indexOf('ㅇ') : CHO.indexOf(j);
  const v = VOWELS.has(j) ? JUNG.indexOf(j) : 0;
  return c < 0 || v < 0 ? j : String.fromCharCode(0xac00 + c * 588 + v * 28);
}
const SOUND_SAY = { ㅅ: 's', ㅎ: 's', ㅈ: 'j', ㅊ: 'j', ㄱ: 'k', ㄷ: 'k', ㅂ: 'k', ㅋ: 'k', ㅌ: 'k', ㅍ: 'k', ㄴ: 'n', ㅁ: 'n', ㄹ: 'n' };
const SOUND_LINE = { s: '처음에 길게 새는 소리예요', j: '잠깐 멈췄다가 터지며 새는 소리예요', k: '짧게 터지는 소리예요', n: '코와 입이 부드럽게 울리는 소리예요' };
const soundLine = (j) => (VOWELS.has(j) ? '목이 울리며 길게 이어지는 소리예요' : j === 'ㅇ' ? '목 안쪽에서 울리는 받침 소리예요' : SOUND_LINE[SOUND_SAY[j]]);

/* ───────── 기록 계산 ───────── */
const eventsOf = (mode, raw) => raw.events.filter((e) => (mode === 'speak' ? e.kind === 'speak' && !e.hold : mode === 'lips' ? e.kind === 'lips' : e.kind !== 'speak' && e.kind !== 'lips' && e.kind !== 'talk'));
const tokJamo = (tok) => (typeof tok === 'string' && tok.includes(':') ? tok.split(':')[1] : '');
const has = (mode, e, j) => (e.jamo || []).includes(j) || (mode === 'speak' && tokJamo(e.tok) === j);

/** 한 소리의 기록. listen·lips: {n, last:[ok…], pair} / speak: {n, last:[짚히지 않음…], miss, score} */
export function soundRec(mode, j, events) {
  const mine = events.filter((e) => has(mode, e, j)).sort((a, b) => a.t - b.t);
  const lastEv = mine.slice(-LAST);
  if (mode === 'speak') {
    const last = lastEv.map((e) => tokJamo(e.tok) !== j);
    const scored = mine.filter((e) => typeof e.score === 'number');
    return { n: mine.length, last, miss: last.filter((x) => !x).length, score: scored.length ? Math.round(scored[scored.length - 1].score) : null };
  }
  const miss = new Map();
  for (const e of mine) {
    if (e.ok || !Array.isArray(e.pair) || !e.pair.includes(j)) continue;
    const o = e.pair[0] === j ? e.pair[1] : e.pair[0];
    if (o && o !== j) miss.set(o, (miss.get(o) || 0) + 1);
  }
  const top = [...miss.entries()].sort((a, b) => b[1] - a[1])[0];
  return { n: mine.length, last: lastEv.map((e) => !!e.ok), pair: top && top[1] >= 2 ? top[0] : '' };
}

/** 칸 상태. 듣기는 앱 규칙(PHONEMES.state) 그대로 */
export function stateOf(mode, j, rec) {
  if (mode === 'listen') return PHONEMES.find((p) => p.label === j)?.state ?? 'todo';
  if (!rec.n) return 'todo';
  if (mode === 'speak') return rec.miss ? 'practicing' : 'familiar';
  const ok = rec.last.length ? rec.last.filter(Boolean).length / rec.last.length : 0;
  return rec.n >= 3 && ok >= 0.8 ? 'familiar' : 'practicing';
}

function mapOf(mode, empty) {
  const raw = empty ? { events: [] } : learnRaw();
  const events = eventsOf(mode, raw);
  const out = new Map();
  for (const p of PHONEMES) {
    const rec = soundRec(mode, p.label, events);
    out.set(p.label, { rec, state: empty ? 'todo' : stateOf(mode, p.label, rec) });
  }
  return out;
}

/** 처음 고를 소리: 연습 중 가운데 최근 결과가 가장 낮은 소리, 없으면 ㅅ */
function firstPick(mode, map) {
  const rate = (r) => (r.last.length ? r.last.filter(Boolean).length / r.last.length : 1);
  const prac = [...map.entries()].filter(([, v]) => v.state === 'practicing').sort((a, b) => rate(a[1].rec) - rate(b[1].rec));
  return prac[0]?.[0] ?? 'ㅅ';
}

/* ───────── 그림 ───────── */
/** 낮은 소리 → 높은 소리로 갈수록 촘촘해지는 물결. 높은 쪽(split 뒤)은 파랑 */
function chirp({ w = 1080, h = 96, a = 2, b = 20, split = 0.82 } = {}) {
  const n = 900; const lo = []; const hi = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n; const y = h / 2 - (h / 2 - 4) * Math.sin(2 * Math.PI * (a * x + b * x * x) - Math.PI / 2 + 0.6);
    const pt = `${(x * w).toFixed(1)} ${y.toFixed(1)}`;
    if (x <= split) lo.push(pt);
    if (x >= split) hi.push(pt);
  }
  return `<svg class="sm-chirp" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="M${lo.join('L')}"/><path class="is-hi" d="M${hi.join('L')}"/></svg>`;
}
/** 폰의 묶음 이름 옆 물결(turns 가 클수록 촘촘) */
function bandWave(turns) {
  const w = 260; const h = 28; const n = 400; const pts = [];
  for (let i = 0; i <= n; i += 1) { const x = i / n; pts.push(`${(x * w).toFixed(1)} ${(h / 2 - 11 * Math.sin(2 * Math.PI * turns * x)).toFixed(1)}`); }
  return `<svg class="sm-bandwave" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="M${pts.join('L')}"/></svg>`;
}
/** 입 모양 그림(평면, 잉크 + 연한 파랑) */
export function mouthSvg(kind, cls = '') {
  const S = {
    closed: '<path d="M4 31C14 20 25 13 33 17C36 19 44 19 47 17C55 13 66 20 76 31Z"/><path d="M4 35H76C67 47 53 53 40 53C27 53 13 47 4 35Z"/>',
    round: '<ellipse cx="40" cy="32" rx="19" ry="24"/><ellipse class="is-in" cx="40" cy="32" rx="8.5" ry="12"/>',
    spread: '<path d="M3 32C17 16 63 16 77 32C63 47 17 47 3 32Z"/><path class="is-in" d="M13 32C27 26 53 26 67 32C53 37 27 37 13 32Z"/>',
    open: '<path d="M9 16C21 7 30 10 40 13C50 10 59 7 71 16C69 43 56 60 40 60C24 60 11 43 9 16Z"/><path class="is-in" d="M19 21C29 17 51 17 61 21C58 36 50 44 40 44C30 44 22 36 19 21Z"/>',
    teeth: '<path d="M3 31C15 12 65 12 77 31C65 53 15 53 3 31Z"/><path class="is-white" d="M14 31C27 22 53 22 66 31C53 41 27 41 14 31Z"/><path class="is-line" d="M14 31H66M27 24.5V37.5M35 23V39M45 23V39M53 24.5V37.5"/>',
    inside: '<path class="is-dash" d="M5 32C14 22 22 17 31 19C35 20 45 20 49 19C58 17 66 22 75 32C66 44 54 50 40 50C26 50 14 44 5 32Z"/>',
  };
  return `<svg class="sm-mouth${cls ? ` ${cls}` : ''}" viewBox="0 0 80 64" aria-hidden="true">${S[kind] || ''}</svg>`;
}
const MOUTH_OF = Object.fromEntries(MOUTHS.flatMap((g) => g.j.map((j) => [j, g])));

/** 칸 하나: 익숙해요 = 연한 파랑 + 체크 / 연습 중 = 흰 바탕 파란 테두리 + 소리 막대 / 아직 = 흰 바탕 옅은 테두리. 고른 칸 = 진한 파랑 */
function cellHtml(mode, j, v, sel) {
  const word = STATE_WORD[mode][v.state];
  const mark = v.state === 'familiar' ? nIcon('check', { cls: 'sm-cell__mark' }) : v.state === 'practicing' ? nIcon('practice', { cls: 'sm-cell__mark' }) : '';
  return `<button type="button" class="sm-cell is-${v.state}${sel ? ' is-sel' : ''}"${at({ 'data-j': j, 'aria-pressed': String(!!sel), 'aria-label': `${j}, ${word}. 누르면 자세히 봐요` })}><b>${esc(j)}</b>${mark}</button>`;
}

function groupsHtml(mode, map, sel) {
  const groups = groupsOf(mode);
  return `<div class="sm-groups is-${mode}" style="--sm-cols:${groups.map((g) => `${g.cols}fr`).join(' ')}">${groups.map((g) => `
    <section class="sm-group" style="--c:${g.cols}" aria-label="${esc(g.name)}">
      ${g.mouth ? mouthSvg(g.mouth, 'sm-group__mouth') : ''}
      <h2 class="sm-group__name">${g.mouth ? mouthSvg(g.mouth, 'sm-group__mini') : ''}<span>${esc(g.name)}</span>${g.turns ? bandWave(g.turns) : ''}</h2>
      <div class="sm-group__cells">${g.j.map((j) => cellHtml(mode, j, map.get(j), j === sel)).join('')}</div>
    </section>`).join('')}</div>`;
}

function keyHtml(mode, map) {
  const n = (st) => [...map.values()].filter((v) => v.state === st).length;
  const box = { familiar: nIcon('check'), practicing: nIcon('practice'), todo: '' };
  return `<p class="sm-key">${['familiar', 'practicing', 'todo'].map((st) => `<span><i class="sm-key__box is-${st}" aria-hidden="true">${box[st]}</i>${STATE_WORD[mode][st]} <span class="n-num">${n(st)}</span></span>`).join('')}</p>`;
}

/** 동그라미 10개: 맞힘(말하기는 안 짚힘) = 파랑 체크 / 틀림(짚힘) = 빈 동그라미 / 아직 안 한 자리 = 옅은 동그라미 */
function dotsHtml(last) {
  const good = last.filter(Boolean).length; const bad = last.length - good;
  const dots = [...Array(good).fill('ok'), ...Array(bad).fill('no'), ...Array(Math.max(0, LAST - last.length)).fill('none')];
  return `<span class="sm-dots" aria-hidden="true">${dots.map((d) => `<i class="is-${d}">${d === 'ok' ? nIcon('check') : ''}</i>`).join('')}</span>`;
}

function detailParts(mode, j, v, empty) {
  const r = v.rec;
  const look = mode === 'lips'
    ? `<div class="sm-detail__look is-mouth">${mouthSvg(MOUTH_OF[j].mouth)}</div><p class="sm-detail__line">${esc(MOUTH_OF[j].say)}</p>`
    : `<div class="sm-detail__look">${nSoundWave({ syl: sylOf(j), label: `${j} 소리 모양` })}</div><p class="sm-detail__line">${esc(mode === 'speak' ? `본보기 '${sylOf(j)}' 소리 모양이에요` : soundLine(j))}</p>`;
  let title; let line;
  if (empty || !r.n) {
    title = mode === 'speak' ? '아직 말해 본 적 없어요' : '아직 기록이 없어요';
    line = '연습하면 여기에 쌓여요';
  } else if (mode === 'speak') {
    title = r.score === null ? `${r.last.length}문장 말해 봤어요` : `참고 점수 ${r.score}점`;
    line = r.miss ? `최근 ${r.last.length}문장 중 ${r.miss}번 짚혔어요` : `최근 ${r.last.length}문장에서 짚힌 적 없어요`;
  } else {
    title = `${r.last.length}번 중 ${r.last.filter(Boolean).length}번 맞혔어요`;
    const like = mode === 'lips' ? MOUTH_OF[j].j.filter((x) => x !== j) : [];
    line = r.pair ? `${josa(r.pair, '과', '와')} 가장 자주 헷갈려요`
      : like.length && MOUTH_OF[j].mouth !== 'inside' ? `${josa(like.join(', '), '과', '와')} 입 모양이 비슷해요`
        : '자주 헷갈린 소리는 아직 없어요';
  }
  const dots = empty || !r.n ? [] : r.last;
  return { look, title, line, dots };
}

function detailHtml(mode, j, v, empty, { sheet = false } = {}) {
  const d = detailParts(mode, j, v, empty);
  return `<div class="sm-detail${sheet ? ' is-sheet' : ''}" data-j="${esc(j)}">
    <div class="sm-detail__top"><b class="sm-detail__j" aria-hidden="true">${esc(j)}</b>
    <button type="button" class="sm-play"${at({ 'data-play': sylOf(j), 'aria-label': `${j} 소리 듣기` })}>${nIcon('start', { cls: 'sm-play__go' })}${nIcon('stop', { cls: 'sm-play__stop' })}</button></div>
    <div class="sm-detail__sound">${d.look}</div>
    <div class="sm-detail__stats"><p class="sm-detail__title">${esc(d.title)}</p>${dotsHtml(d.dots)}<p class="sm-detail__line">${esc(d.line)}</p></div>
    <div class="sm-detail__go">${nButton({ label: '이 소리 연습', kind: 'main', href: GO[mode], block: true })}</div>
  </div>`;
}

/* ───────── 화면 ───────── */
const modeOf = (ctx) => (MODES.some((m) => m.value === ctx.query.get('type')) ? ctx.query.get('type') : 'listen');
const isPhone = () => window.matchMedia('(max-width: 599.98px)').matches;

function bodyHtml(mode, map, sel, empty) {
  return `${mode === 'lips' ? '' : chirp()}${groupsHtml(mode, map, sel)}${keyHtml(mode, map)}
    <div class="sm-panel" id="sm-panel" aria-live="polite">${sel ? detailHtml(mode, sel, map.get(sel), empty) : ''}</div>`;
}

export function render(ctx) {
  applyLearning();
  const mode = modeOf(ctx); const empty = recordState(ctx) === 'empty';
  const map = mapOf(mode, empty);
  const q = ctx.query.get('j');
  const sel = map.has(q) ? q : firstPick(mode, map);
  return `<div class="n-page nr-page sm-page">
    <div class="sm-top">${nHead({ title: '소리 지도', back: '#/records' })}
      <div class="sm-modes" role="group" aria-label="무엇의 지도인지 고르기">${MODES.map((m) => `<button type="button"${at({ 'data-mode': m.value, 'aria-pressed': String(m.value === mode) })}>${m.label}</button>`).join('')}</div></div>
    <div class="sm-body is-${mode}" id="sm-body" data-sel="${esc(sel)}">${bodyHtml(mode, map, sel, empty)}</div>
  </div>`;
}

export function mount(root, ctx) {
  let mode = modeOf(ctx); const empty = recordState(ctx) === 'empty';
  let map = mapOf(mode, empty);
  const body = root.querySelector('#sm-body');
  let sel = body.dataset.sel; let sheet = null; let playing = null;

  const keepUrl = () => {
    try { const u = new URL(location.href); const q = new URLSearchParams(u.hash.split('?')[1] || ''); q.set('type', mode); q.set('j', sel); if (empty) q.set('state', 'empty'); history.replaceState(history.state, '', `${u.pathname}${u.search}#/records/sound-map?${q}`); } catch { /* 주소를 못 바꿔도 화면은 그대로 */ }
  };
  const stopPlay = () => { if (playing) { playing.classList.remove('is-playing'); playing = null; } stopSay(); };
  const markSel = () => body.querySelectorAll('.sm-cell').forEach((c) => { const on = !!sel && c.dataset.j === sel && (!isPhone() || !!sheet); c.classList.toggle('is-sel', on); c.setAttribute('aria-pressed', String(on)); });
  const paintPanel = () => {
    const p = body.querySelector('#sm-panel'); if (!p) return;
    p.innerHTML = sel ? detailHtml(mode, sel, map.get(sel), empty) : '';
    p.firstElementChild?.classList.add('is-in');
  };
  const paint = () => { body.className = `sm-body is-${mode}`; body.innerHTML = bodyHtml(mode, map, sel, empty); markSel(); };

  const openSheet = (cell) => {
    sheet?.close(true);
    sheet = openPanel({ title: `${sel} 소리`, body: detailHtml(mode, sel, map.get(sel), empty, { sheet: true }), cls: 'sm-sheet', onClose: () => { sheet = null; stopPlay(); markSel(); cell?.focus?.({ preventScroll: true }); } });
    sheet.win.addEventListener('click', onClick);
    markSel();
  };

  function onClick(e) {
    const play = e.target.closest('[data-play]');
    if (play) {
      if (playing === play) { stopPlay(); return; }
      stopPlay(); playing = play; play.classList.add('is-playing');
      say(play.dataset.play, { onEnd: () => { if (playing === play) { play.classList.remove('is-playing'); playing = null; } } });
      return;
    }
    const m = e.target.closest('[data-mode]');
    if (m && root.contains(m)) {
      if (m.dataset.mode === mode) return;
      stopPlay(); mode = m.dataset.mode; map = mapOf(mode, empty);
      if (!isPhone()) sel = firstPick(mode, map);
      root.querySelectorAll('.sm-modes [data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
      paint(); keepUrl(); return;
    }
    const c = e.target.closest('.sm-cell');
    if (c && root.contains(c)) {
      stopPlay(); sel = c.dataset.j; keepUrl();
      if (isPhone()) openSheet(c); else { markSel(); paintPanel(); }
    }
  }
  root.addEventListener('click', onClick);
  markSel();
  return () => { root.removeEventListener('click', onClick); stopPlay(); sheet?.close(true); };
}
