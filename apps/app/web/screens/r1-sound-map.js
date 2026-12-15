// R1 · 소리 지도: 소리마다 맞힌 비율·시도 수·지난주 대비를 글과 숫자로 보여 주는 목록.
// 내가 한 연습 기록(learn-store 의 events)만 쓴다. 시안 값·가짜 숫자 없음.
// 맨 위 한 문장: 가장 어려운 소리 1개 + 지난주보다 가장 많이 는 소리 1개(시도 10번 이상인 소리만 해석에 넣는다).
// 주소: ?type=listen|lips|speak · ?sort=hard|easy · ?state=empty(기록 없음 보기)
import { nHead, nPick, nButton, nIcon, at, esc } from '../nd.js';
import { PHONEMES } from '../data.js';
import { applyLearning } from '../learn-store.js';
import { josa, learnRaw, recordState, soundList, jamoCell, STATE_NAME } from './t4-records.js';

export const nd = true;

const MODES = [{ value: 'listen', label: '듣기' }, { value: 'lips', label: '입 모양' }, { value: 'speak', label: '말하기' }];
const SORTS = [{ value: 'hard', label: '어려운 순' }, { value: 'easy', label: '잘하는 순' }];
const GO = { listen: '#/practice/listen', lips: '#/practice/lipread', speak: '#/practice/speak' };
const WORD = { listen: '정답', lips: '정답', speak: '잘 된 것' }; // '맞힌 비율'은 어려운 말(페르소나 평가 12-15)
const MIN_TRIES = 10; // 이보다 적게 한 소리는 숫자는 그대로 보이되 해석 문장에서는 뺀다
const MIN_WEEK = 3; // 지난주 대비는 두 주 모두 이만큼 해 봤을 때만 낸다
const DAY = 86400000;

const eventsOf = (mode) => learnRaw().events.filter((e) => (mode === 'speak' ? e.kind === 'speak' : mode === 'lips' ? e.kind === 'lips' : e.kind !== 'speak' && e.kind !== 'lips'));
const weekStart = (now) => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime(); };
const pct = (ok, n) => Math.round((ok / n) * 100);

/** 소리별 기록: [{ j, n, ok, rate, delta|null, pair }] (기록이 있는 소리만). delta: 이번 주 비율 − 지난주 비율(%p) */
export function statsOf(mode, events = eventsOf(mode), now = Date.now()) {
  const ws = weekStart(now);
  const labels = new Set(PHONEMES.map((p) => p.label));
  const by = new Map();
  for (const e of events) {
    for (const j of e.jamo || []) {
      if (!labels.has(j)) continue;
      const s = by.get(j) || { j, n: 0, ok: 0, week: { n: 0, ok: 0 }, last: { n: 0, ok: 0 }, miss: new Map() };
      s.n += 1; if (e.ok) s.ok += 1;
      const w = e.t >= ws ? s.week : e.t >= ws - 7 * DAY ? s.last : null;
      if (w) { w.n += 1; if (e.ok) w.ok += 1; }
      if (!e.ok && Array.isArray(e.pair) && e.pair.includes(j)) { const o = e.pair[0] === j ? e.pair[1] : e.pair[0]; s.miss.set(o, (s.miss.get(o) || 0) + 1); }
      by.set(j, s);
    }
  }
  return [...by.values()].map((s) => {
    const top = [...s.miss.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      j: s.j, n: s.n, ok: s.ok, rate: pct(s.ok, s.n),
      delta: s.week.n >= MIN_WEEK && s.last.n >= MIN_WEEK ? pct(s.week.ok, s.week.n) - pct(s.last.ok, s.last.n) : null,
      pair: top && top[1] >= 2 ? top[0] : '',
    };
  });
}

/** 맨 위 해석(굵은 한 문장 + 있으면 한 문장). 시도 10번 이상인 소리만 쓴다 */
export function sayOf(mode, stats) {
  const ok = stats.filter((s) => s.n >= MIN_TRIES);
  if (!ok.length) return stats.length ? `아직 ${MIN_TRIES}번 넘게 연습한 소리가 없어요. 조금 더 연습하면 어려운 소리를 알려 드릴게요.` : '';
  const hard = [...ok].sort((a, b) => a.rate - b.rate || b.n - a.n)[0];
  const name = hard.pair && mode !== 'speak' ? josa(`${hard.j}·${hard.pair} 구별`, '이', '가') : josa(hard.j, '이', '가');
  const move = hard.delta === null ? '' : hard.delta === 0 ? ', 지난주와 같아요' : `, 지난주보다 ${Math.abs(hard.delta)}%p ${hard.delta > 0 ? '올랐어요' : '내렸어요'}`;
  let t = `${name} 가장 어려워요. ${WORD[mode]} ${hard.rate}%${move}.`;
  const up = ok.filter((s) => s.delta !== null && s.delta > 0 && s.j !== hard.j).sort((a, b) => b.delta - a.delta)[0];
  if (up) t += ` 가장 많이 는 소리는 ${josa(up.j, '이에요', '예요')}(+${up.delta}%p).`;
  return t;
}

const change = (d) => (d === null ? '' : d === 0 ? '지난주와 같아요' : `지난주보다 ${d > 0 ? '+' : '-'}${Math.abs(d)}%p`);

function rowHtml(mode, s) {
  const label = `${s.j}, ${WORD[mode]} ${s.rate}%, ${s.n}번 해 봤어요${change(s.delta) ? `, ${change(s.delta)}` : ''}. 누르면 연습으로 가요`;
  return `<li><a class="nr-srow" href="${GO[mode]}"${at({ 'aria-label': label, 'data-j': s.j })}>
    <b class="nr-srow__j">${esc(s.j)}</b>
    <span class="nr-srow__rate n-num">${s.rate}%</span>
    <span class="nr-srow__bar" aria-hidden="true"><i style="width:${s.rate}%"></i></span>
    <span class="nr-srow__meta n-num" aria-hidden="true">${s.n}번${change(s.delta) ? ` · ${esc(change(s.delta))}` : ''}</span>
    <span class="nr-srow__go" aria-hidden="true">${nIcon('start', { size: 20 })}</span>
  </a></li>`;
}

function emptyHtml(mode) {
  const what = { listen: '듣기', lips: '입 모양', speak: '말하기' }[mode];
  return `<section class="nr-first"><h2 class="n-t-card">처음이에요</h2><p class="n-t-body">${what} 연습을 하면 소리마다 맞힌 비율이 여기에 쌓여요.</p>${nButton({ label: '첫 연습 시작', kind: 'main', href: GO[mode] })}</section>`;
}

function bodyHtml(mode, sort, stats) {
  if (!stats.length) return emptyHtml(mode);
  const sorted = [...stats].sort((a, b) => (sort === 'easy' ? b.rate - a.rate : a.rate - b.rate) || b.n - a.n);
  const seen = new Set(stats.map((s) => s.j));
  const rest = PHONEMES.map((p) => p.label).filter((j) => !seen.has(j));
  return `<p class="nr-say n-t-body">${esc(sayOf(mode, stats))}</p>
    <ul class="nr-srows">${sorted.map((s) => rowHtml(mode, s)).join('')}</ul>
    ${rest.length ? `<p class="n-t-body nr-rest">아직 연습하지 않은 소리: ${rest.join(', ')}</p>` : ''}`;
}

const pickOf = (ctx) => ({
  mode: MODES.some((m) => m.value === ctx.query.get('type')) ? ctx.query.get('type') : 'listen',
  sort: ctx.query.get('sort') === 'easy' ? 'easy' : 'hard',
  empty: recordState(ctx) === 'empty',
});
const statsFor = (mode, empty) => (empty ? [] : statsOf(mode));

/** 소리 20개 그림(첫 화면 타일과 같은 칸) + 한 줄 뜻 */
function gridHtml(empty) {
  const list = soundList(empty); const n = (st) => list.filter((p) => p.state === st).length;
  return `<section class="nr-map__all" aria-label="소리 20개">
    <div class="nr-map__grid" role="img" aria-label="${empty ? '소리 20개, 아직 기록이 없어요' : `익숙해요 ${n('familiar')}개, 연습 중 ${n('practicing')}개, 아직 ${n('todo')}개`}">${list.map(jamoCell).join('')}</div>
    <p class="nr-map__key n-t-sub-b">${['familiar', 'practicing', 'todo'].map((st) => `<span><i class="nr-j is-${st}" aria-hidden="true"></i>${STATE_NAME[st]} <span class="n-num">${n(st)}</span></span>`).join('')}</p>
  </section>`;
}

export function render(ctx) {
  applyLearning();
  const { mode, sort, empty } = pickOf(ctx);
  const stats = statsFor(mode, empty);
  return `<div class="n-page nr-page nr-map">
    <div class="nr-map__top">${nHead({ title: '소리 지도', back: '#/records' })}${nPick({ options: MODES, value: mode, label: '무엇의 지도인지 고르기', id: 'nr-mode' })}</div>
    <div class="nr-map__cols">${gridHtml(empty)}
    <div class="nr-map__side"><div class="nr-map__sort"${stats.length ? '' : ' hidden'}>${nPick({ options: SORTS, value: sort, label: '정렬 바꾸기', id: 'nr-sort' })}</div>
    <div class="nr-map__body" id="nr-map" aria-live="polite">${bodyHtml(mode, sort, stats)}</div></div></div>
  </div>`;
}

export function mount(root, ctx) {
  let { mode, sort, empty } = pickOf(ctx);
  const onPick = (e) => {
    if (e.target.id === 'nr-sort') sort = e.detail.value; else if (e.target.id === 'nr-mode') mode = e.detail.value; else return;
    const stats = statsFor(mode, empty);
    root.querySelector('#nr-map').innerHTML = bodyHtml(mode, sort, stats);
    root.querySelector('.nr-map__sort').hidden = !stats.length;
  };
  root.addEventListener('n-pick', onPick);
  return () => root.removeEventListener('n-pick', onPick);
}
