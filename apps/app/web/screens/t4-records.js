// T4 · 기록 첫 화면 (피그마 '기록' 확정 시안 '다') + 기록 화면 다섯 개가 같이 쓰는 계산
// 위에서부터 소리 지도 선명도 · 연습 달력 · 주마다 맞힌 개수 · 더 보기 네 줄.
// 상황: 보통 · 기록이 없을 때(?state=empty 또는 ?empty=1) · 일주일 쉬었을 때(?state=rest, 7일 넘게 안 하면 저절로)
import { nButton, nRow, nIcon, esc } from '../nd.js';
import { PHONEMES, OPEN_METRICS } from '../data.js';
import { applyLearning, attemptsOfDay, groupAttempts, syncAttempts } from '../learn-store.js';
import { say as sayText, stop as stopSay } from '../tts-play.js';
import { store, CAL_MONTH, saveShared } from './dc3-extra.js';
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
    if (r && Array.isArray(r.events)) return { events: r.events, sessions: r.sessions || [], efforts: r.efforts || [], attempts: r.attempts || [] };
  } catch { /* 저장소가 막히면 처음 값만 */ }
  return { events: [], sessions: [], efforts: [], attempts: [] };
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
  if (!isExhibit()) { const r = learnRaw(); if (!r.events.length && !r.sessions.length && !r.attempts.length) return 'empty'; } // 한 번도 연습하지 않았으면 '쉬었어요'가 아니라 처음 화면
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

/* ═════════ 기록 달력 잔디: 실제 learn-store 기록만 (시안·가짜 값 없음) ═════════ */
const KIND_SAY = { listen: ['듣기', '문항'], lips: ['입 모양', '문항'], review: ['복습', '문항'], speak: ['말하기', '번'], talk: ['대화', '번'] };
const KIND_ORDER = ['listen', 'lips', 'review', 'speak', 'talk'];
/** 날짜 → { n, kinds:{종류:개수} }. 푼 문항 기록(events)이 우선이고, 오래돼 지워진 날은 회차(sessions) 합으로 채운다 */
export function dayCounts() {
  const raw = learnRaw(); const by = new Map();
  const put = (src, pick) => { const tmp = new Map(); for (const e of src) { const k = keyOf(new Date(e.t)); const o = tmp.get(k) || {}; o[e.kind] = (o[e.kind] || 0) + pick(e); tmp.set(k, o); } return tmp; };
  const ev = put(raw.events, () => 1); const se = put(raw.sessions, (r) => Number(r.count) || 0); const at = put(raw.attempts, () => 1);
  for (const k of new Set([...ev.keys(), ...se.keys(), ...at.keys()])) {
    const kinds = {};
    for (const kind of new Set([...Object.keys(ev.get(k) || {}), ...Object.keys(se.get(k) || {}), ...Object.keys(at.get(k) || {})])) kinds[kind] = Math.max(ev.get(k)?.[kind] || 0, se.get(k)?.[kind] || 0, at.get(k)?.[kind] || 0);
    const n = Object.values(kinds).reduce((a, v) => a + v, 0);
    if (n > 0) by.set(k, { n, kinds });
  }
  return by;
}
/** 0 / 1~9 / 10~29 / 30~59 / 60+ → 0~4 */
export const grassLevel = (n) => (n >= 60 ? 4 : n >= 30 ? 3 : n >= 10 ? 2 : n >= 1 ? 1 : 0);
const dayLine = (d, rec, isToday) => {
  const name = isToday ? '오늘' : `${d.getMonth() + 1}월 ${d.getDate()}일`;
  if (d > today0()) return `${name}은 아직 오지 않았어요`;
  if (!rec) return isToday ? '오늘은 아직 연습하지 않았어요' : `${name}은 연습하지 않았어요`;
  return `${name} ${KIND_ORDER.filter((k) => rec.kinds[k]).map((k) => `${KIND_SAY[k][0]} ${rec.kinds[k]}${KIND_SAY[k][1]}`).join(' · ')}`;
};
const GRASS_STEPS = [0, 1, 2, 3, 4];

function calendarPart(state) {
  const now = today0(); const by = state === 'empty' ? new Map() : dayCounts();
  const first = new Date(now.getFullYear(), now.getMonth(), 1); const pad = (first.getDay() + 6) % 7;
  const total = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cells = [...Array(pad).fill(null), ...Array.from({ length: total }, (_, i) => {
    const d = addDays(first, i); const rec = by.get(keyOf(d)); const n = rec?.n || 0;
    return { d, rec, n, lv: grassLevel(n), today: d.getTime() === now.getTime(), future: d > now };
  })];
  while (cells.length % 7) cells.push(null);
  const on = (d) => (by.get(keyOf(d))?.n || 0) > 0;
  const month = cells.filter((c) => c && c.n > 0).length; const did = on(now);
  let run = did ? 1 : 0;
  for (let i = 1; on(addDays(now, -i)); i += 1) run += 1;
  const noRecord = by.size === 0;
  const [big, sub] = noRecord ? ['오늘 첫 칸을 채워 봐요', '연습한 날이 달력에 남아요']
    : run >= 2 ? [`${run}일 이어서 연습했어요`, did ? '오늘도 연습했어요' : `오늘 하면 ${run + 1}일째예요`]
      : [`이번 달에 ${month}일 연습했어요`, did ? '오늘도 연습했어요' : `오늘 하면 ${month + 1}일이 돼요`];
  const cellHtml = (c) => {
    if (!c) return '<span class="nr-g is-pad"></span>';
    const label = `${c.d.getMonth() + 1}월 ${c.d.getDate()}일${c.today ? ' 오늘' : ''}, ${c.future ? '아직 오지 않았어요' : c.n ? `${c.n}문항` : '기록 없음'}`;
    const cls = `nr-g lv${c.lv}${c.today ? ' is-today' : ''}`;
    return c.future ? `<span class="${cls} is-future" role="img" aria-label="${label}">${c.d.getDate()}</span>`
      : `<button type="button" class="${cls}" data-ts="${c.d.getTime()}" aria-pressed="false" aria-label="${label}">${c.d.getDate()}</button>`;
  };
  const rows = []; for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  const todayCell = cells.find((c) => c?.today);
  return `<section class="nr-cal">
    <div class="nr-say"><h2 class="n-t-card">${big}</h2><p class="n-t-body n-c-sub">${sub}</p></div>
    <div class="nr-cal__body">
      <div class="nr-cal__top"><h3 class="n-t-body-b">${now.getMonth() + 1}월</h3><p class="n-t-sub n-c-sub n-num">연습한 날 ${month}일, 목표 ${OPEN_METRICS.monthGoal}일</p></div>
      <div><div class="nr-cal__dow" aria-hidden="true">${DOW.map((d) => `<span>${d}</span>`).join('')}</div>${rows.map((r) => `<div class="nr-gr">${r.map(cellHtml).join('')}</div>`).join('')}</div>
      <div class="nr-grass-key" aria-hidden="true"><span>적음</span>${GRASS_STEPS.map((v) => `<i class="nr-g lv${v}"></i>`).join('')}<span>많음</span></div>
      <div class="nr-grass-say" aria-live="polite"><p class="n-t-body-b">${esc(todayCell ? dayLine(todayCell.d, todayCell.rec, true) : '')}</p></div>
    </div>
  </section>`;
}

/* ═════════ 그날 한 일 자세히 (달력 아래·옆 칸에 펼침. 새 화면이 아니다) ═════════ */
const clock = (t) => { const d = new Date(t); const h = d.getHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; };
const minutesOn = (d0) => learnRaw().sessions.filter((r) => r.t >= d0 && r.t < d0 + DAY).reduce((a, r) => a + (Number(r.minutes) || 0), 0);
const MARK = { ok: ['check', '맞았어요'], no: ['again', '다시 해 봐요'] };
const mark = (ok) => `<span class="nr-q__mark ${ok ? 'is-ok' : 'is-no'}">${nIcon(MARK[ok ? 'ok' : 'no'][0], { size: 16 })}<span>${MARK[ok ? 'ok' : 'no'][1]}</span></span>`;
function attemptRow(a, i) {
  const hear = a.kind === 'listen' || a.kind === 'review' ? `<button type="button" class="nr-q__btn" data-hear="${esc(a.answer)}">${nIcon('listen', { size: 18 })}<span>다시 듣기</span></button>` : '';
  const redo = a.ok ? '' : `<button type="button" class="nr-q__btn" data-keep="${esc(`${a.answer} / ${a.picked}`)}" data-kind="${esc(a.where)}">복습에 담기</button><a class="nr-q__btn" href="#/practice/review">다시 풀기</a>`;
  let body;
  if (a.kind === 'talk') body = (a.turns || []).map((x) => `<p class="nr-q__line"><b>${x.who === 'me' ? '나' : '상대'}</b> ${esc(x.text)}</p>`).join('') || `<p class="nr-q__line">${esc(a.shown)}</p>`;
  else if (a.kind === 'speak') body = `<p class="nr-q__line">${esc(a.shown)}</p>${a.heard ? `<p class="nr-q__line n-c-sub">이렇게 들렸어요: ${esc(a.heard)}</p>` : ''}`;
  else body = `<p class="nr-q__line">${esc(a.shown)}</p><p class="nr-q__line n-c-sub">내 답 ${esc(a.picked || '-')}${a.ok ? '' : ` · 정답 ${esc(a.answer)}`}</p>`;
  return `<li class="nr-q"><div class="nr-q__head"><span class="nr-q__n n-num">${i + 1}</span>${a.kind === 'talk' || a.kind === 'speak' ? '' : mark(a.ok)}</div>${body}${hear || redo ? `<div class="nr-q__acts">${hear}${redo}</div>` : ''}</li>`;
}
/** 그날 한 일: 요약 한 줄 → 연습 묶음(시각·유형·어디서) → 펼치면 문항마다 */
export function dayDetail(d) {
  const d0 = d.getTime(); const list = attemptsOfDay(d0); const isToday = d0 === today0().getTime();
  const name = isToday ? '오늘' : `${d.getMonth() + 1}월 ${d.getDate()}일`;
  if (d > today0()) return `<p class="n-t-body-b">${name}은 아직 오지 않았어요</p>`;
  const rec = dayCounts().get(keyOf(d));
  if (!list.length) return `<p class="n-t-body-b">${rec ? dayLine(d, rec, isToday) : (isToday ? '오늘은 아직 연습하지 않았어요' : '이날은 쉬었어요')}</p>${rec ? '<p class="n-t-sub n-c-sub">문항별 기록은 이 기기에서 새로 연습한 날부터 보여요</p>' : ''}`;
  const groups = groupAttempts(list); const min = minutesOn(d0);
  return `<p class="n-t-body-b nr-day__sum">${name} 연습 ${groups.length}번 · 문항 ${list.length}개${min ? ` · ${min}분` : ''}</p>
  <div class="nr-day__groups">${groups.map((g) => {
    const okN = g.items.filter((x) => x.ok).length; const tail = g.kind === 'speak' || g.kind === 'talk' ? `${g.items.length}번` : `${g.items.length}문항 중 ${okN}개 맞힘`;
    return `<details class="nr-grp"><summary><span class="nr-grp__t n-num">${clock(g.t)}</span><span class="nr-grp__w">${esc(KIND_NAME[g.kind] || g.kind)} &gt; ${esc(g.where)}${g.step ? ` · ${esc(g.step)}` : ''}</span><span class="nr-grp__n">${tail}</span>${nIcon('more', { cls: 'nr-grp__more' })}</summary><ol class="nr-grp__list">${g.items.map(attemptRow).join('')}</ol></details>`;
  }).join('')}</div>`;
}
const KIND_NAME = { listen: '듣기', lips: '입 모양', speak: '말하기', talk: '상황 대화', review: '복습' };

/** 칸을 누르면 그날 한 일 (달력이 있는 화면에서만 쓴다) */
export function mount(root, ctx) {
  const paint = (b) => {
    const d = new Date(Number(b.dataset.ts));
    root.querySelectorAll('.nr-g[aria-pressed="true"]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', 'true');
    const box = root.querySelector('.nr-grass-say');
    if (box) box.innerHTML = root.querySelector('.nr-home')?.dataset.state === 'empty' ? '<p class="n-t-body-b">이날은 쉬었어요</p>' : dayDetail(d);
  };
  const onClick = (e) => {
    const b = e.target.closest('.nr-g[data-ts]');
    if (b && root.contains(b)) { stopSay(); paint(b); return; }
    const hear = e.target.closest('[data-hear]');
    if (hear) { sayText(hear.dataset.hear); return; }
    const keep = e.target.closest('[data-keep]');
    if (keep) {
      if (!store.hardWords.some((w) => w.text === keep.dataset.keep)) { store.hardWords.unshift({ id: Date.now() % 1e9, text: keep.dataset.keep, kind: '듣기', note: '다시 들어 보기' }); saveShared(); }
      keep.disabled = true; keep.textContent = '담았어요';
    }
  };
  const first = root.querySelector('.nr-g.is-today[data-ts]'); if (first) paint(first);
  // 로그인했으면 다른 기기에서 한 문항 기록도 받아 와 달력에 합친다(받은 게 있을 때만 다시 그린다)
  let alive = true; const n0 = learnRaw().attempts?.length ?? 0;
  syncAttempts().then(() => { if (alive && (learnRaw().attempts?.length ?? 0) !== n0) { root.innerHTML = render(ctx); const t = root.querySelector('.nr-g.is-today[data-ts]'); if (t) paint(t); } });
  root.addEventListener('click', onClick);
  return () => { alive = false; root.removeEventListener('click', onClick); stopSay(); };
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
