// R1 · 소리 지도 (피그마 '기록' 확정 시안 '가. 낮은 소리에서 높은 소리로')
// 듣기·말하기는 낮은 소리에서 높은 소리 차례로, 입 모양은 입 모양 여섯 가지로 묶는다.
// 소리를 누르면 PC·태블릿은 아래 하늘색 칸에, 휴대폰은 아래에서 올라오는 창에 자세히 나온다.
// 주소: ?type=listen|lips|speak · ?j=ㅅ · ?state=empty(기록 없음)
import { nHead, nPick, nRound, nIcon, nSoundWave, openPanel, at, esc } from '../nd.js';
import { PHONEMES } from '../data.js';
import { say, stop as stopTts } from '../tts-play.js';
import { haptic } from '../motion.js';
import { applyLearning } from '../learn-store.js';
import { SPEAK_DONE_SET, TOP_CONFUSED } from './dc3-extra.js';
import { josa, learnRaw, recordState, legend, letterMark, marks, STATE_NAME } from './t4-records.js';

export const nd = true;

const MODES = [{ value: 'listen', label: '듣기' }, { value: 'lips', label: '입 모양' }, { value: 'speak', label: '말하기' }];
const BANDS = [{ id: 'low', name: '낮은 소리', cols: 5, turns: 4.25 }, { id: 'mid', name: '가운데 소리', cols: 4, turns: 9.4 }, { id: 'high', name: '높은 소리', cols: 2, turns: 22.5 }];
/** 높은 소리만 ㅅㅈㅊ 차례(시안), 나머지는 자료에 적힌 낮은 차례 그대로 */
const soundsIn = (band) => { const l = PHONEMES.filter((p) => p.band === band); return band === 'high' ? l.sort((a, b) => 'ㅅㅈㅊ'.indexOf(a.label) - 'ㅅㅈㅊ'.indexOf(b.label)) : l; };

/* ───────── 입 모양 여섯 가지 (피그마 '입 모양 그림') ───────── */
const INK = 'fill="var(--n-ink)"'; const SOFT = 'fill="var(--n-blue-soft)"'; const LINE = 'stroke="var(--n-ink)" stroke-linecap="round"';
const MOUTHS = [
  { id: 'closed', name: '다문 입', say: '다문 입이에요', chars: ['ㅁ', 'ㅂ', 'ㅍ'], cols: 2, box: [0, 24.8, 73.6, 46.4], w: [44, 80, 74], art: `<path d="M0 43.2C10.88 38.4 17.04 24.8 27.2 24.8C32 24.8 33.36 28.8 36.8 28.8C40.24 28.8 41.6 24.8 46.4 24.8C56.56 24.8 62.72 38.4 73.6 43.2H0Z" ${INK}/><path d="M0 51.2H73.6C66.08 62.24 53.12 71.2 36.8 71.2C20.48 71.2 7.52 62.24 0 51.2Z" ${INK}/>` },
  { id: 'round', name: '둥근 입', say: '둥근 입이에요', chars: ['ㅗ', 'ㅜ'], cols: 1, box: [0, 21.5, 51.2, 53.7], w: [29, 55, 51], art: `<path d="M0 48C1.6 34.4 8.8 22.4 18.4 21.6C21.92 21.28 22.88 24.16 25.6 24.16C28.32 24.16 29.28 21.28 32.8 21.6C42.4 22.4 49.6 34.4 51.2 48C49.6 64.8 39.2 75.2 25.6 75.2C12 75.2 1.6 64.8 0 48Z" ${INK}/><ellipse cx="25.6" cy="48" rx="11.2" ry="13.6" ${SOFT}/>` },
  { id: 'spread', name: '편 입', say: '편 입이에요', chars: ['ㅣ', 'ㅡ'], cols: 1, box: [0, 0.5, 104, 46], w: [44, 80, 80], art: `<path d="M0 20.5C16 14.5 28 0.5 42 0.5C47 0.5 48 4.5 52 4.5C56 4.5 57 0.5 62 0.5C76 0.5 88 14.5 104 20.5C90 38.5 72 46.5 52 46.5C32 46.5 14 38.5 0 20.5Z" ${INK}/><path d="M14 20.5C28 14.5 40 13.5 52 13.5C64 13.5 76 14.5 90 20.5C78 28.5 66 31.5 52 31.5C38 31.5 26 28.5 14 20.5Z" ${SOFT}/>` },
  { id: 'open', name: '벌린 입', say: '벌린 입이에요', chars: ['ㅏ', 'ㅓ'], cols: 1, box: [0, 17.6, 73.6, 62.4], w: [35, 69, 74], art: `<path d="M0 43.2C10.4 36.8 16 17.6 28 17.6C32.4 17.6 33.28 21.12 36.8 21.12C40.32 21.12 41.2 17.6 45.6 17.6C57.6 17.6 63.2 36.8 73.6 43.2C64.8 68 52.56 80 36.8 80C21.04 80 8.8 68 0 43.2Z" ${INK}/><path d="M11.2 43.2C20.8 37.6 28 32 36.8 32C45.6 32 52.8 37.6 62.4 43.2C56 57.6 47.2 68 36.8 68C26.4 68 17.6 57.6 11.2 43.2Z" ${SOFT}/><path d="M20 38.08C26.08 34.4 31.2 32 36.8 32C42.4 32 47.52 34.4 53.6 38.08C48.8 42.4 43.2 43.68 36.8 43.68C30.4 43.68 24.8 42.4 20 38.08Z" fill="var(--n-screen)"/>` },
  { id: 'teeth', name: '이가 보이는 입', say: '이가 보이는 입이에요', chars: ['ㅅ', 'ㅈ', 'ㅊ'], cols: 2, box: [124, 0.5, 100, 60], w: [44, 80, 80], art: `<path d="M124 26.5C138 18.5 148 0.5 164 0.5C169 0.5 170 4.5 174 4.5C178 4.5 179 0.5 184 0.5C200 0.5 210 18.5 224 26.5C212 48.5 194 60.5 174 60.5C154 60.5 136 48.5 124 26.5Z" ${INK}/><path d="M137 26.5C152 17.5 162 15.5 174 15.5C186 15.5 196 17.5 211 26.5C201 39.5 188 45.5 174 45.5C160 45.5 147 39.5 137 26.5Z" fill="var(--n-screen)"/><path d="M139 27.5C162 31.5 186 31.5 209 27.5" stroke-width="3" ${LINE}/><path d="M162 17.5V42.5M174 16.5V44.5M186 17.5V42.5" stroke-width="2" ${LINE}/>` },
  { id: 'hidden', name: '입 안에서 나는 소리', say: '입 안에서 나는 소리예요', chars: ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅎ', 'ㅋ', 'ㅌ', 'ㅇ'], cols: 4, box: [243.5, 0, 93, 59], w: [44, 80, 74], art: '<path d="M245 28.5C261 18.5 264 1.5 278 1.5C284 1.5 285 5.5 290 5.5C295 5.5 296 1.5 302 1.5C316 1.5 319 18.5 335 28.5C325 47.5 310 57.5 290 57.5C270 57.5 255 47.5 245 28.5Z" stroke="var(--n-line-input)" stroke-width="3" stroke-linecap="round" stroke-dasharray="5 6"/>' },
];
const mouthSvg = (m, cls, box = true) => `<svg class="${cls}" viewBox="${m.box.join(' ')}" fill="none" preserveAspectRatio="xMinYMid meet" aria-hidden="true"${box ? ` style="--w0:${m.w[0]}px;--w1:${m.w[1]}px;--w2:${m.w[2]}px;aspect-ratio:${m.box[2]}/${m.box[3]}"` : ''}>${m.art}</svg>`;
const mouthOf = (j) => MOUTHS.find((m) => m.chars.includes(j)) ?? MOUTHS[5];

/* ───────── 소리마다 들려줄 글자와 한마디 ───────── */
const SYL = { ㅇ: '앙', ㅏ: '아', ㅓ: '어', ㅗ: '오', ㅜ: '우', ㅡ: '으', ㅣ: '이', ㄱ: '가', ㄴ: '나', ㄷ: '다', ㄹ: '라', ㅁ: '마', ㅂ: '바', ㅅ: '사', ㅈ: '자', ㅊ: '차', ㅋ: '카', ㅌ: '타', ㅍ: '파', ㅎ: '하' };
const TRAIT = {
  ㅅ: '처음에 길게 새는 소리예요', ㅎ: '처음에 숨이 새는 소리예요', ㅈ: '잠깐 멈췄다 새는 소리예요', ㅊ: '잠깐 멈췄다 세게 새는 소리예요',
  ㄱ: '처음에 짧게 터지는 소리예요', ㄷ: '처음에 짧게 터지는 소리예요', ㅂ: '처음에 짧게 터지는 소리예요',
  ㅋ: '처음에 세게 터지는 소리예요', ㅌ: '처음에 세게 터지는 소리예요', ㅍ: '처음에 세게 터지는 소리예요',
  ㅁ: '처음에 코로 울리는 소리예요', ㄴ: '처음에 코로 울리는 소리예요', ㄹ: '처음에 부드럽게 구르는 소리예요', ㅇ: '끝에서 코로 울리는 소리예요',
};
const traitOf = (j) => TRAIT[j] ?? '길게 이어서 울리는 소리예요';

/* ───────── 상태와 기록: 시안 처음 값 + 내가 한 연습 ───────── */
const LIP_START = { ㅁ: 'familiar', ㅂ: 'familiar', ㅍ: 'familiar', ㅗ: 'familiar', ㅜ: 'familiar', ㅏ: 'familiar', ㅣ: 'practicing', ㅅ: 'practicing', ㅈ: 'practicing', ㅊ: 'practicing' };
const OK_START = { listen: { ㅅ: 6, ㅈ: 6, ㅊ: 5, ㅍ: 6 }, lips: { ㅅ: 7, ㅈ: 6, ㅊ: 5, ㅣ: 6 } }; // 10번 중 맞힌 횟수
const SCORE_START = { ㅁ: 91, ㄴ: 88, ㅇ: 86, ㅏ: 93, ㅗ: 84, ㅜ: 85, ㅣ: 90, ㅅ: 82, ㅈ: 78 };

const eventsOf = (mode, j) => learnRaw().events.filter((e) => (e.jamo || []).includes(j) && (mode === 'speak' ? e.kind === 'speak' : mode === 'lips' ? e.kind === 'lips' : e.kind !== 'speak' && e.kind !== 'lips'));
function stateOf(mode, j, empty) {
  if (empty) return 'todo';
  if (mode === 'speak') return SPEAK_DONE_SET.has(j) ? 'familiar' : 'todo';
  if (mode === 'listen') return PHONEMES.find((p) => p.label === j)?.state ?? 'todo';
  const base = LIP_START[j] ?? 'todo'; const ev = eventsOf('lips', j);
  if (!ev.length) return base;
  const acc = ev.filter((e) => e.ok).length / ev.length;
  if (ev.length >= 3 && acc >= 0.8) return 'familiar';
  return base === 'familiar' && !(ev.length >= 4 && acc < 0.5) ? 'familiar' : 'practicing';
}
/** 최근 10번: 내가 푼 것이 모자라면 처음 값으로 채운다 */
function triesOf(mode, j, empty) {
  if (empty) return null;
  const st = stateOf(mode, j); const ev = eventsOf(mode, j).slice(-10); const ok = ev.filter((e) => e.ok).length;
  const start = OK_START[mode][j] ?? (st === 'familiar' ? 9 : null);
  if (start === null) return ev.length ? { ok, n: ev.length } : null;
  return { ok: Math.min(10, ok + Math.round((start * (10 - ev.length)) / 10)), n: 10 };
}
function confusedWith(j) {
  const c = [...TOP_CONFUSED].sort((x, y) => y.count - x.count).find((x) => x.a === j || x.b === j);
  return c ? (c.a === j ? c.b : c.a) : '';
}
function lastScore(j) {
  const ev = eventsOf('speak', j).filter((e) => Number.isFinite(e.score)).pop();
  return ev ? Math.round(ev.score) : SCORE_START[j] ?? null;
}

/* ───────── 자세히 ───────── */
function detail(mode, j, empty) {
  const vowel = !/[ㄱ-ㅎ]/.test(j);
  const shape = mode === 'lips'
    ? `${mouthSvg(mouthOf(j), 'nr-det__mouth', false)}<p class="n-t-sub n-c-sub">${mouthOf(j).say}</p>`
    : `${nSoundWave({ syl: SYL[j], cls: 'nr-det__wave', label: `${j} 소리 모양` })}<p class="n-t-sub n-c-sub">${mode === 'speak' && !empty && stateOf('speak', j) === 'familiar' ? '내가 말한 소리 모양이에요' : traitOf(j)}</p>`;
  let rec;
  if (mode === 'speak') {
    const score = !empty && stateOf('speak', j) === 'familiar' ? lastScore(j) : null;
    const said = !empty && stateOf('speak', j) === 'familiar';
    rec = score !== null ? `<h2 class="n-t-card">참고 점수 ${score}점</h2><p class="n-t-body n-c-sub">가장 최근에 말한 점수예요</p>`
      : said ? '<h2 class="n-t-card">말해 봤어요</h2><p class="n-t-body n-c-sub">점수는 다음에 말할 때 남아요</p>'
        : '<h2 class="n-t-card">아직 기록이 없어요</h2><p class="n-t-body n-c-sub">연습하면 여기에 쌓여요</p>';
  } else {
    const t = triesOf(mode, j, empty);
    const others = mouthOf(j).chars.filter((c) => c !== j);
    const near = mode === 'lips'
      ? (others.length > 2 ? '입 모양만으로는 잘 보이지 않아요' : `${others.slice(0, -1).map((c) => `${c}, `).join('')}${josa(others[others.length - 1], '과', '와')} 입 모양이 비슷해요`)
      : confusedWith(j) ? `${josa(confusedWith(j), '과', '와')} 가장 자주 헷갈려요` : stateOf('listen', j) === 'familiar' ? '이제 익숙한 소리예요' : '연습 중인 소리예요';
    rec = t ? `<h2 class="n-t-card n-num">${t.n}번 중 ${t.ok}번 맞혔어요</h2>${marks(t.ok, t.n)}<p class="n-t-body n-c-sub">${near}</p>`
      : `<h2 class="n-t-card">아직 기록이 없어요</h2>${marks(0)}<p class="n-t-body n-c-sub">연습하면 여기에 쌓여요</p>`;
  }
  return `<div class="nr-det${vowel ? ' is-vowel' : ''}"><div class="nr-det__sound"><strong class="n-t-practice">${esc(j)}</strong>${nRound({ label: `${j} 들어 보기`, attrs: { 'data-say': SYL[j] } })}</div><div class="nr-det__shape">${shape}</div><div class="nr-det__rec">${rec}</div></div>`;
}

/* ───────── 지도 ───────── */
const cell = (mode, j, sel, empty) => {
  const st = stateOf(mode, j, empty); const name = mode === 'speak' && st === 'familiar' ? '말해 봤어요' : STATE_NAME[st];
  return `<button type="button" class="nr-jamo is-${st}${j === sel ? ' is-sel' : ''}"${at({ 'data-j': j, 'aria-label': `${j} ${name}`, 'aria-pressed': String(j === sel) })}><b>${j}</b>${letterMark(st)}</button>`;
};
/** 왼쪽은 느리게, 오른쪽으로 갈수록 빠르게 떨리는 물결. 고른 소리가 있는 묶음만 파랑 */
function riverSvg(band) {
  const W = 1080; const H = 96; const cut = [0, 0.4454, 0.8176, 1];
  const y = (t) => 48 - 41.5 * Math.sin(2 * Math.PI * 2.81 * (Math.exp(2.2 * t) - 1));
  return `<svg class="nr-river" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" fill="none" aria-hidden="true">${BANDS.map((b, i) => {
    const pts = []; for (let x = cut[i] * W; x < cut[i + 1] * W; x += 1.5) pts.push(x); pts.push(cut[i + 1] * W);
    return `<path${b.id === band ? ' class="is-on"' : ''} d="${pts.map((x, k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y(x / W).toFixed(1)}`).join('')}"/>`;
  }).join('')}</svg>`;
}
const rippleSvg = (turns) => `<svg class="nr-ripple" viewBox="0 0 262 28" preserveAspectRatio="none" fill="none" aria-hidden="true"><path d="${Array.from({ length: 525 }, (_, i) => `${i ? 'L' : 'M'}${(i / 2).toFixed(1)} ${(14 - 12 * Math.sin((i / 524) * 2 * Math.PI * turns)).toFixed(1)}`).join('')}"/></svg>`;

function mapHtml(mode, sel, empty) {
  if (mode === 'lips') {
    return `<div class="nr-lips">${MOUTHS.map((m) => `<section class="nr-lip is-${m.id}" style="--cols:${m.cols}" aria-label="${m.name}"><div class="nr-lip__pic">${mouthSvg(m, 'nr-lip__art')}</div><h2 class="n-t-body-b">${m.name}</h2><div class="nr-lip__cells">${m.chars.map((j) => cell(mode, j, sel, empty)).join('')}</div></section>`).join('')}</div>`;
  }
  const band = PHONEMES.find((p) => p.label === sel)?.band;
  return `${riverSvg(band)}<div class="nr-bands">${BANDS.map((b) => `<section class="nr-band" style="--cols:${b.cols}" aria-label="${b.name}"><div class="nr-band__name"><h2 class="n-t-body-b">${b.name}</h2>${rippleSvg(b.turns)}</div><div class="nr-band__cells">${soundsIn(b.id).map((p) => cell(mode, p.label, sel, empty)).join('')}</div></section>`).join('')}</div>`;
}
function legendHtml(mode, empty) {
  const n = (st) => PHONEMES.filter((p) => stateOf(mode, p.label, empty) === st).length;
  return legend(mode === 'speak'
    ? [{ st: 'familiar', label: '말해 봤어요', n: n('familiar') }, { st: 'todo', label: '아직', n: n('todo') }]
    : ['familiar', 'practicing', 'todo'].map((st) => ({ st, label: STATE_NAME[st], n: n(st) })));
}

const pickOf = (ctx) => ({
  mode: MODES.some((m) => m.value === ctx.query.get('type')) ? ctx.query.get('type') : 'listen',
  sel: PHONEMES.some((p) => p.label === ctx.query.get('j')) ? ctx.query.get('j') : 'ㅅ',
  empty: recordState(ctx) === 'empty',
});

export function render(ctx) {
  applyLearning();
  const { mode, sel, empty } = pickOf(ctx);
  return `<div class="n-page nr-page nr-map">
    <div class="nr-map__top">${nHead({ title: '소리 지도', back: '#/records' })}${nPick({ options: MODES, value: mode, label: '무엇의 지도인지 고르기', id: 'nr-mode' })}</div>
    <div class="nr-map__body" id="nr-map">${mapHtml(mode, sel, empty)}</div>
    <div id="nr-legend">${legendHtml(mode, empty)}</div>
    <section class="nr-map__det" id="nr-det" aria-live="polite" aria-label="고른 소리 자세히">${detail(mode, sel, empty)}</section>
  </div>`;
}

export function mount(root, ctx) {
  let { mode, sel, empty } = pickOf(ctx);
  const phone = window.matchMedia('(max-width: 599.98px)');
  const $ = (s) => root.querySelector(s);
  const paint = () => { $('#nr-map').innerHTML = mapHtml(mode, sel, empty); $('#nr-legend').innerHTML = legendHtml(mode, empty); $('#nr-det').innerHTML = detail(mode, sel, empty); };

  const play = (btn) => {
    if (btn.classList.contains('is-playing')) { stopTts(); btn.classList.remove('is-playing'); return; }
    const off = () => btn.classList.remove('is-playing');
    btn.classList.add('is-playing');
    Promise.resolve(say(btn.dataset.say, { onEnd: off })).then((r) => { if (!r?.played) off(); }, off);
  };
  const openSheet = () => {
    const o = openPanel({ title: `${sel} 자세히`, body: detail(mode, sel, empty), dim: true, onClose: stopTts });
    o.over.classList.add('nr-sheet');
    o.win.querySelector('.n-win__close').outerHTML = `<button type="button" class="n-sq is-quit" data-close aria-label="닫기">${nIcon('close')}</button>`;
    o.win.addEventListener('click', (e) => { const b = e.target.closest('[data-say]'); if (b) play(b); });
  };

  const onPick = (e) => { mode = e.detail.value; haptic('select'); stopTts(); paint(); };
  const onClick = (e) => {
    const b = e.target.closest('[data-say]'); if (b) { play(b); return; }
    const c = e.target.closest('[data-j]'); if (!c) return;
    sel = c.dataset.j; haptic('select'); stopTts();
    paint();
    const again = root.querySelector(`[data-j="${sel}"]`); again?.focus({ preventScroll: true });
    if (phone.matches) openSheet();
  };
  root.addEventListener('n-pick', onPick);
  root.addEventListener('click', onClick);
  if (phone.matches && ctx.query.get('j')) openSheet();
  return () => { root.removeEventListener('n-pick', onPick); root.removeEventListener('click', onClick); stopTts(); };
}
