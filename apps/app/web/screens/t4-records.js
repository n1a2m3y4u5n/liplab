// T4 · 기록 첫 화면 (피그마 '기록' 확정 시안 '다') + 기록 화면 다섯 개가 같이 쓰는 계산
// 위에서부터 소리 지도 선명도 · 연습 달력 · 주마다 맞힌 개수 · 더 보기 네 줄.
// 상황: 보통 · 기록이 없을 때(?state=empty 또는 ?empty=1) · 일주일 쉬었을 때(?state=rest, 7일 넘게 안 하면 저절로)
import { nButton, nRow, nIcon, esc } from '../nd.js';
import { PHONEMES, OPEN_METRICS } from '../data.js';
import { applyLearning } from '../learn-store.js';
import { store, CAL_MONTH } from './dc3-extra.js';
import { isExhibit } from '../exhibit.js';

export const nd = true;

/* ═════════ 같이 쓰는 계산 (r1~r4 도 가져다 쓴다) ═════════ */
const DAY = 86400000;
export const DOW = ['월', '화', '수', '목', '금', '토', '일'];
export const EFFORT = ['매우 쉬움', '쉬움', '보통', '힘듦', '매우 힘듦'];
export const EFFORT_SAY = ['연습이 매우 쉬웠어요', '연습이 쉬웠어요', '연습이 보통이었어요', '연습이 힘들었어요', '연습이 매우 힘들었어요'];
const FAMILIAR_AT_START = isExhibit() ? new Set(['ㅁ', 'ㄴ', 'ㅇ', 'ㅏ', 'ㅜ', 'ㄹ', 'ㅣ']) : new Set();

// 시안 처음 값: 지난 4주와 이번 주 (월=0 … 일=6). 내가 연습하면 여기에 내 기록이 더해진다.
// 실제 서비스 모드는 처음 값이 없다(전부 비어 있고, 내 연습 기록으로만 채운다)
const BLANK = { count: [null, null, null, null, null], effort: [null, null, null, null, null], days: [[], [], [], [], []] };
const SAMPLE = isExhibit() ? {
  normal: { count: [5, 5, 6, 6, 7], effort: [4, 4, 3, 3, 2], days: [[1, 3, 4], [1, 3, 4], [0, 2, 3, 5], [1, 2, 4], [1, 2, 3]] },
  rest: { count: [5, 6, 6, 7, null], effort: [4, 3, 3, 2, null], days: [[1, 3, 4], [1, 3, 4], [0, 2, 3, 5], [1, 2, 4], []] },
} : { normal: BLANK, rest: BLANK };

/** 받침이 있으면 앞 것, 없으면 뒤 것. 자음 이름(시옷·지읒…)은 모두 받침이 있고 모음은 없다 */
export function josa(word, withEnd, noEnd) {
  const ch = [...String(word || '').replace(/[^가-힣ㄱ-ㅣ0-9]/g, '')].pop() || '';
  const c = ch.charCodeAt(0);
  let end = false;
  if (c >= 0xac00) { const j = (c - 0xac00) % 28; end = withEnd === '으로' ? j !== 0 && j !== 8 : j !== 0; }
  else if (c >= 0x3131 && c <= 0x314e) end = true;
  else if (/[0136780]/.test(ch)) end = !(withEnd === '으로' && /[178]/.test(ch));
  return `${word}${end ? withEnd : noEnd}`;
}
export function learnRaw() {
  try {
    const r = JSON.parse(localStorage.getItem('liplab.r5.learn.v1') || 'null');
    if (r && Array.isArray(r.events)) return { events: r.events, sessions: r.sessions || [], efforts: r.efforts || [] };
  } catch { /* 저장소가 막히면 처음 값만 */ }
  return { events: [], sessions: [], efforts: [] };
}
const keyOf = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const today0 = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };

/** 그날 연습했는지: 내 기록 → 기록 달력(이번 달) → 지난주들의 처음 값 */
function dayChecker(state) {
  const raw = learnRaw();
  const own = state === 'empty' ? new Set() : new Set([...raw.events, ...raw.sessions].map((e) => keyOf(new Date(e.t))));
  const now = today0();
  const monday = addDays(now, -((now.getDay() + 6) % 7));
  const m = /(\d{4})년\s*(\d{1,2})월/.exec(CAL_MONTH.title || '');
  const sample = SAMPLE[state === 'rest' ? 'rest' : 'normal'].days;
  return (d) => {
    if (state === 'empty' || d > now) return false;
    if (state !== 'rest') {
      if (own.has(keyOf(d))) return true;
      if (m && d.getFullYear() === Number(m[1]) && d.getMonth() + 1 === Number(m[2])) return CAL_MONTH.practiced.has(d.getDate());
      if (d.getTime() === now.getTime()) return false;
    }
    const wk = 4 - Math.round((monday - addDays(d, -((d.getDay() + 6) % 7))) / (7 * DAY));
    return wk >= 0 && wk <= 4 ? sample[wk].includes((d.getDay() + 6) % 7) : false;
  };
}
/** ?state=empty|rest|all, ?empty=1. 없으면 마지막 연습이 7일보다 오래됐는지 본다 */
export function recordState(ctx) {
  const q = ctx?.query?.get('state');
  if (q === 'empty' || ctx?.query?.get('empty') === '1') return 'empty';
  if (q) return q;
  if (!isExhibit()) { const r = learnRaw(); if (!r.events.length && !r.sessions.length) return 'empty'; } // 한 번도 연습하지 않았으면 '쉬었어요'가 아니라 처음 화면
  const on = dayChecker('normal'); const now = today0();
  for (let i = 0; i < 7; i += 1) if (on(addDays(now, -i))) return 'normal';
  return 'rest-live';
}
export const isRest = (s) => s === 'rest' || s === 'rest-live';

/** 지난 4주와 이번 주. [{name, start, end, days:[{date,on,today}], on, count, effort}] */
export function weeksData(state) {
  const raw = learnRaw(); const now = today0();
  const monday = addDays(now, -((now.getDay() + 6) % 7));
  const on = dayChecker(state);
  const s = SAMPLE[state === 'rest' ? 'rest' : 'normal'];
  const names = state === 'empty' ? ['이번 주', '다음 주', '2주 뒤', '3주 뒤', '4주 뒤'] : ['4주 전', '3주 전', '2주 전', '지난주', '이번 주'];
  return names.map((name, i) => {
    const start = addDays(monday, (state === 'empty' ? i : i - 4) * 7);
    const days = DOW.map((label, d) => { const date = addDays(start, d); return { label, date, on: on(date), today: date.getTime() === now.getTime() }; });
    const did = days.filter((d) => d.on).length;
    const w = { name, start, end: addDays(start, 6), days, did, count: null, effort: null };
    if (state === 'empty' || !did) return w;
    const inWeek = (e) => e.t >= start.getTime() && e.t < start.getTime() + 7 * DAY;
    const mine = state === 'rest' ? [] : raw.events.filter((e) => (e.kind === 'listen' || e.kind === 'review') && inWeek(e));
    const ok = mine.filter((e) => e.ok).length;
    const base = s.count[i];
    if (base !== null) w.count = Math.round((10 * (base + ok)) / (10 + mine.length));
    else if (mine.length) w.count = Math.round((10 * ok) / mine.length);
    const felt = [s.effort[i], ...(state === 'rest' ? [] : raw.efforts.filter(inWeek).map((e) => Number(e.v)))].filter((v) => v >= 1 && v <= 5);
    if (felt.length) w.effort = Math.round(felt.reduce((a, b) => a + b, 0) / felt.length);
    return w;
  });
}
/** 값이 있는 마지막 주의 자리 (쉬었으면 지난주) */
export const lastWeek = (weeks) => weeks.reduce((a, w, i) => (w.count === null ? a : i), -1);
export const dateSpan = (a, b) => `${a.getMonth() + 1}월 ${a.getDate()}일부터 ${a.getMonth() === b.getMonth() ? '' : `${b.getMonth() + 1}월 `}${b.getDate()}일까지예요`;

/** 달력 한 줄: 이어서 한 날은 한 줄로 붙는다. cells: [{text, on, today, say} | null] */
export function dayRow(cells, cls = '') {
  return `<div class="nr-days${cls ? ` ${cls}` : ''}">${cells.map((c, i) => {
    if (!c) return '<span class="nr-day"></span>';
    const a = c.on && !!cells[i - 1]?.on; const b = c.on && !!cells[i + 1]?.on;
    const k = c.on ? ` is-on${a ? ' has-prev' : ''}${b ? ' has-next' : ''}` : '';
    return `<span class="nr-day${k}${c.today ? ' is-today' : ''}"><i>${esc(c.text)}</i></span>`;
  }).join('')}</div>`;
}
/** 동그란 맞힌 표시. ok 개는 파란 동그라미, 나머지는 빈 동그라미 */
export const marks = (ok, total = 10) => `<span class="nr-marks" role="img" aria-label="${total}개 중 ${ok}개">${Array.from({ length: total }, (_, i) => `<i${i < ok ? ' class="is-on"' : ''}>${i < ok ? nIcon('check') : ''}</i>`).join('')}</span>`;
export const STATE_NAME = { familiar: '익숙해요', practicing: '연습 중', todo: '아직' };
const STATE_ICON = { familiar: 'check', practicing: 'practice' };
export const letterMark = (st) => (STATE_ICON[st] ? nIcon(STATE_ICON[st], { cls: 'nr-jamo__mark' }) : '');
/** 칸 뜻: 익숙해요 7 · 연습 중 4 · 아직 9 */
export const legend = (items) => `<ul class="nr-legend">${items.map(({ st, label, n }) => `<li><i class="is-${st}">${STATE_ICON[st] ? nIcon(STATE_ICON[st], { size: 14 }) : ''}</i><span>${label} <span class="n-num">${n}</span></span></li>`).join('')}</ul>`;
/** 기록이 없거나 다 비웠을 때의 하늘색 큰 칸 */
export const blankCard = ({ title, text, art, start = true, cls = '' }) => `<section class="nr-blank${cls ? ` ${cls}` : ''}${start ? '' : ' is-mid'}"><div><h2 class="nr-blank__t">${esc(title)}</h2><p class="n-t-body n-c-sub">${text}</p></div>${art}${start ? nButton({ label: '첫 연습 5분 시작', kind: 'main', href: '#/practice/listen', cls: 'nr-blank__go' }) : ''}</section>`;
export const dotLine = () => `<div class="nr-dots" aria-hidden="true">${'<i></i>'.repeat(22)}</div>`;

/* ═════════ 첫 화면 ═════════ */
const ORDER = ['ㅁ', 'ㄴ', 'ㅇ', 'ㅏ', 'ㅜ', 'ㄹ', 'ㅣ', 'ㅅ', 'ㅈ', 'ㅊ', 'ㅍ', 'ㅂ', 'ㄱ', 'ㄷ', 'ㅎ', 'ㅋ', 'ㅌ', 'ㅗ', 'ㅓ', 'ㅡ'];
const RANK = { familiar: 0, practicing: 1, todo: 2 };

function mapPart(state) {
  const empty = state === 'empty';
  const list = ORDER.map((l) => ({ label: l, state: empty ? 'todo' : PHONEMES.find((p) => p.label === l)?.state ?? 'todo' }))
    .sort((a, b) => RANK[a.state] - RANK[b.state]);
  const n = (st) => list.filter((p) => p.state === st).length;
  const grown = [...list.filter((p) => p.state === 'familiar' && !FAMILIAR_AT_START.has(p.label)).map((p) => p.label), ...(isExhibit() ? ['ㅁ', 'ㄹ'] : [])].slice(0, 2);
  const grownText = isExhibit() ? `이번 달에 ${josa(grown[0], '과', '와')} ${josa(grown[1], '이', '가')} 늘었어요.`
    : grown.length > 1 ? `${josa(grown[0], '과', '와')} ${josa(grown[1], '이', '가')} 익숙해졌어요.` : grown.length ? `${josa(grown[0], '이', '가')} 익숙해졌어요.` : '';
  const know = `소리 20개 중 ${n('familiar')}개가 익숙해요`;
  const title = empty ? '첫 연습을 하면 <br class="nr-phone">소리 지도가 채워져요' : `소리 지도가 <br class="nr-phone"><span class="n-num">${OPEN_METRICS.clarity}%</span> 선명해요`;
  const sub = empty ? '<span class="nr-wide">소리 20개가 하나씩 또렷해져요</span>'
    : isRest(state) ? `쉬는 동안에도 그대로 있어요<span class="nr-wide">. ${know}.</span>`
      : `${know}${grownText ? `<span class="nr-wide">. ${grownText}</span>` : ''}`;
  return `<section class="nr-clear">
    <h1 class="n-t-title">${title}</h1><p class="nr-clear__sub n-t-sub n-c-sub${empty ? ' nr-wide' : ''}">${sub}</p>
    <div class="nr-letters" role="img" aria-label="${esc(empty ? '소리 20개, 아직 기록이 없어요' : `익숙해요 ${n('familiar')}개, 연습 중 ${n('practicing')}개, 아직 ${n('todo')}개`)}">${list.map((p) => `<span class="nr-jamo is-${p.state}"><b>${p.label}</b>${letterMark(p.state)}</span>`).join('')}</div>
    ${empty ? nButton({ label: '첫 연습 5분 시작', kind: 'main', block: true, href: '#/practice/listen', cls: 'nr-clear__go' }) : legend(['familiar', 'practicing', 'todo'].map((st) => ({ st, label: STATE_NAME[st], n: n(st) })))}
  </section>`;
}

function calendarPart(state) {
  const now = today0(); const on = dayChecker(state);
  const first = new Date(now.getFullYear(), now.getMonth(), 1); const pad = (first.getDay() + 6) % 7;
  const total = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cells = [...Array(pad).fill(null), ...Array.from({ length: total }, (_, i) => { const d = addDays(first, i); const t = d.getTime() === now.getTime(); return { text: t ? '오늘' : String(i + 1), on: on(d), today: t }; })];
  while (cells.length % 7) cells.push(null);
  const month = cells.filter((c) => c?.on).length; const did = on(now);
  let run = did ? 1 : 0;
  for (let i = 1; on(addDays(now, -i)); i += 1) run += 1;
  const [big, sub] = !month && run < 2 ? ['오늘 하면 1일째예요', '연습한 날이 달력에 남아요']
    : run >= 2 ? [`${run}일 이어서 연습했어요`, did ? '오늘도 연습했어요' : `오늘 하면 ${run + 1}일째예요`]
      : [`이번 달에 ${month}일 연습했어요`, did ? '오늘도 연습했어요' : `오늘 하면 ${month + 1}일이 돼요`];
  const rows = []; for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return `<section class="nr-cal">
    <div class="nr-say"><h2 class="n-t-card">${big}</h2><p class="n-t-body n-c-sub">${sub}</p></div>
    <div class="nr-cal__body">
      <div class="nr-cal__top"><h3 class="n-t-body-b">${now.getMonth() + 1}월</h3><p class="n-t-sub n-c-sub n-num"><i aria-hidden="true"></i>연습한 날 ${month}일, 목표 ${OPEN_METRICS.monthGoal}일</p></div>
      <div aria-hidden="true"><div class="nr-cal__dow">${DOW.map((d) => `<span>${d}</span>`).join('')}</div>${rows.map((r) => dayRow(r)).join('')}</div>
    </div>
  </section>`;
}

function weeksPart(state, weeks) {
  const empty = state === 'empty'; const last = lastWeek(weeks);
  const firstW = weeks.find((w) => w.count !== null);
  const diff = last >= 0 ? weeks[last].count - firstW.count : 0;
  const title = empty || last < 0 ? '맞힌 개수가 주마다 쌓여요'
    : last === 4 && diff > 0 && firstW !== weeks[4] ? `${firstW.name}보다 ${diff}개 더 맞혔어요`
      : last === 4 ? `이번 주에 ${weeks[4].count}개 맞혔어요` : `${weeks[last].name}에 ${weeks[last].count}개 맞혔어요`;
  const none = isRest(state) ? '쉼' : '아직';
  return `<section class="nr-weeks">
    <div class="nr-say"><h2 class="n-t-card">${title}</h2><p class="n-t-sub n-c-sub">듣기 문제 10개를 풀 때 맞힌 개수예요</p></div>
    <div class="nr-stacks">${weeks.map((w, i) => `<div class="nr-stack${(empty ? i === 0 : i === 4) ? ' is-now' : ''}" role="img" aria-label="${w.name} ${w.count === null ? none : `${w.count}개`}">${empty ? '' : `<span>${w.count === null ? none : `${w.count}개`}</span>`}<div>${Array.from({ length: 10 }, (_, k) => `<i${w.count !== null && 10 - k <= w.count ? ' class="is-on"' : ''}></i>`).join('')}</div><span>${w.name}</span></div>`).join('')}</div>
  </section>`;
}

function morePart(state, weeks) {
  const empty = state === 'empty'; const last = lastWeek(weeks);
  const wk = isRest(state) && last >= 0 ? weeks[last] : weeks[empty ? 0 : 4];
  const none = '아직 없어요'; const hard = store.hardWords.length;
  return `<nav class="nr-more" aria-label="더 보기">${[
    { icon: 'listen', label: '소리 지도', note: '자세히', href: '#/records/sound-map' },
    { icon: 'records', label: '주간 추이', note: empty ? none : `${wk.name} ${wk.did}일`, href: '#/records/trends' },
    { icon: 'hard', label: '어려웠던 말', note: empty || !hard ? none : `${hard}개`, href: '#/records/hard-words' },
    { icon: 'report', label: '병원 보고서', note: empty ? none : '최근 4주', href: '#/records/report' },
  ].map((r) => nRow({ ...r, href: empty ? `${r.href}?state=empty` : state === 'rest' ? `${r.href}?state=rest` : r.href })).join('')}</nav>`;
}

export function render(ctx) {
  applyLearning();
  const state = recordState(ctx);
  const weeks = weeksData(state);
  return `<div class="n-page nr-page nr-home" data-state="${state}">
    ${mapPart(state)}
    <div class="nr-side">${calendarPart(state)}${morePart(state, weeks)}</div>
    ${weeksPart(state, weeks)}
  </div>`;
}
