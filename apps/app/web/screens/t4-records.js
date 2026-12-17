// T4 · 기록 첫 화면 (작업 REC, 2026-12-14 다시 짬: 시안 B '달력 일지' + 시안 A 의 소리 지도·주간 막대 타일)
// 위에서부터: 결론 한 문장(+ 오늘 안 했으면 시작 단추 하나) → 이번 달 달력(연습한 날 = 연한 파랑 + 개수) | 고른 날 한 일
// → 소리 지도 · 주간 추이 · 어려웠던 말 타일 셋(실제 그림을 담고, 누르면 자세히).
// 자료는 learn-store 의 내 기록(events·sessions·attempts)만 쓴다. 전시 모드에서 내 기록이 없으면 정해 둔 예시 기록을 쓴다.
// 상황: 보통 · 기록이 없을 때(?state=empty 또는 ?empty=1) · 오래 쉬었을 때(마지막 연습이 7일보다 전)
import { nButton, nIcon, nEmpty, esc, at } from '../nd.js';
import { PHONEMES } from '../data.js';
import { applyLearning, attemptsOfDay, groupAttempts, syncAttempts, migrateReview } from '../learn-store.js';
import { newWhere, reviewStore } from '../review-store.js';
import { say as sayText, stop as stopSay } from '../tts-play.js';
import { haptic } from '../motion.js';
import { store, saveShared } from './dc3-extra.js';
import { isExhibit } from '../exhibit.js';
import { weeksOf } from './r2-trends.js';
import { firstTries } from '../result-stats.js';
import { weekTrend, weekAvg, weekWeak } from '../speak-quant.js';

export const nd = true;

/* ═════════ 같이 쓰는 계산 (r1~r3 도 가져다 쓴다) ═════════ */
const DAY = 86400000;
export const DOW = ['월', '화', '수', '목', '금', '토', '일'];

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

/** 전시 모드 예시 기록: 지난 24일 중 17일, 갈수록 조금씩 잘한다(정해 둔 값이라 매번 같다) */
function exhibitRaw() {
  const J = ['ㅁ', 'ㄴ', 'ㅇ', 'ㅏ', 'ㅜ', 'ㄹ', 'ㅣ', 'ㅅ', 'ㅈ', 'ㅊ', 'ㅍ', 'ㅂ', 'ㄱ', 'ㄷ', 'ㅎ'];
  const W = [['사과', '자과'], ['공', '콩'], ['불', '풀'], ['밤', '맘'], ['소', '조'], ['달', '탈'], ['바다', '파다']];
  const WHERE = { listen: '듣기', lips: '독화', speak: '말하기', review: '복습' };
  const now = new Date(); const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const raw = { events: [], sessions: [], efforts: [], attempts: [] };
  let seed = 7; const r = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const put = (t, kind, n, rate, pool) => {
    let ok = 0; const sid = `ex-${t}`;
    for (let i = 0; i < n; i += 1) {
      const tt = t + i * 25000; const w = W[Math.floor(r() * W.length)]; const good = kind === 'speak' || r() < rate; if (good) ok += 1;
      const jamo = [pool[Math.floor(r() * pool.length)], pool[Math.floor(r() * pool.length)]];
      raw.events.push({ t: tt, kind, item: w[0], ok: good, jamo, ...(good ? {} : { chosen: w[1], pair: jamo }) });
      raw.attempts.push({ v: 1, id: `ex-${tt}`, t: tt, kind, where: WHERE[kind], itemId: w[0], shown: kind === 'speak' ? `${w[0]} 주세요` : w[0], answer: w[0], picked: good ? w[0] : w[1], ok: good, session: sid });
    }
    raw.sessions.push({ t: t + n * 25000, kind, count: n, wrong: n - ok, minutes: Math.max(1, Math.round((n * 25) / 60)), id: sid });
  };
  for (const back of [24, 23, 21, 20, 18, 16, 15, 14, 11, 10, 9, 7, 6, 3, 2, 1]) {
    const base = d0 - back * DAY + 19 * 3600000; const prog = 1 - back / 30; const pool = back > 14 ? J.slice(0, 9) : J;
    put(base, 'listen', 10, 0.55 + 0.3 * prog, pool);
    if (back % 2 === 0) put(base + 900000, 'lips', 6, 0.5 + 0.3 * prog, pool);
    if (back % 3 === 0) put(base + 1800000, 'speak', 5, 1, pool);
  }
  return raw;
}
let exhibitCache = null;
export function learnRaw() {
  try {
    const r = JSON.parse(localStorage.getItem('liplab.r5.learn.v1') || 'null');
    if (r && Array.isArray(r.events) && (r.events.length || r.sessions?.length || r.attempts?.length || !isExhibit())) return { events: firstTries(r.events), sessions: r.sessions || [], efforts: r.efforts || [], attempts: r.attempts || [] }; // 기록 탭·소리 지도·추이 집계는 첫 시도만(③ 소리만 다시 retest 줄은 빼서 판 끝 숫자와 같게, FIXA)
  } catch { /* 저장소가 막히면 빈 기록 */ }
  if (isExhibit()) return (exhibitCache ||= exhibitRaw());
  return { events: [], sessions: [], efforts: [], attempts: [] };
}
const keyOf = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const today0 = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const hasAny = (r) => r.events.length || r.sessions.length || r.attempts.length;

/** ?state=empty|rest|all, ?empty=1. 없으면 기록이 없을 때 'empty', 마지막 연습이 7일보다 전이면 'rest' */
export function recordState(ctx) {
  const q = ctx?.query?.get('state');
  if (q === 'empty' || ctx?.query?.get('empty') === '1') return 'empty';
  if (q) return q;
  const raw = learnRaw();
  if (!hasAny(raw)) return 'empty';
  const last = Math.max(...[...raw.events, ...raw.sessions, ...raw.attempts].map((e) => e.t));
  return last < addDays(today0(), -7).getTime() ? 'rest' : 'normal';
}
export const isRest = (s) => s === 'rest' || s === 'rest-live';

/** 기록이 없을 때 쓰는 큰 칸(어려웠던 말 등). art 는 실제 그림 */
export const blankCard = ({ title, text, start = true, cls = '' }) => nEmpty({ title, subHtml: text, cls, action: start ? nButton({ label: '첫 연습 5분 시작', kind: 'main', href: '#/practice/listen' }) : '' });
export const dotLine = () => '';

/* ═════════ 날마다 한 일 ═════════ */
const QUIZ = new Set(['listen', 'lips', 'review']);
/** 날짜 → { n, q, ok, s, talk, kinds }. q 는 문항(듣기·입 모양·복습), s 는 말한 문장, talk 는 대화 */
/** 보류된 말하기(다른 문장·무음 등, events 의 hold)의 문항 id — '문장 N개를 말했어요' 셈에서 뺀다(메인 운영 검수 12-17) */
export const heldIds = (raw = learnRaw()) => new Set((raw.events || []).filter((e) => e.kind === 'speak' && e.hold && e.aid).map((e) => e.aid));
export function dayCounts(raw = learnRaw()) {
  const by = new Map(); const held = heldIds(raw);
  const put = (src, pick) => { const tmp = new Map(); for (const e of src) { const k = keyOf(new Date(e.t)); const o = tmp.get(k) || {}; const c = o[e.kind] || (o[e.kind] = { n: 0, ok: 0 }); c.n += pick(e); if (e.ok) c.ok += 1; tmp.set(k, o); } return tmp; };
  const ev = put(raw.events, (e) => (e.hold ? 0 : 1)); const se = put(raw.sessions, (r) => Number(r.count) || 0); const atp = put(raw.attempts || [], (a) => (held.has(a.id) ? 0 : 1));
  for (const k of new Set([...ev.keys(), ...se.keys(), ...atp.keys()])) {
    const kinds = {}; let q = 0; let ok = 0; let s = 0; let talk = 0;
    for (const kind of new Set([...Object.keys(ev.get(k) || {}), ...Object.keys(se.get(k) || {}), ...Object.keys(atp.get(k) || {})])) {
      const cands = [ev.get(k)?.[kind], atp.get(k)?.[kind], se.get(k)?.[kind]].filter(Boolean);
      const best = cands.sort((a, b) => b.n - a.n)[0];
      const okN = Math.max(ev.get(k)?.[kind]?.ok || 0, atp.get(k)?.[kind]?.ok || 0);
      kinds[kind] = best.n;
      if (QUIZ.has(kind)) { q += best.n; ok += Math.min(okN, best.n); } else if (kind === 'speak') s += best.n; else talk += best.n;
    }
    const n = q + s + talk;
    if (n > 0) by.set(k, { n, q, ok, s, talk, kinds });
  }
  return by;
}
const minutesOn = (d0) => learnRaw().sessions.filter((r) => r.t >= d0 && r.t < d0 + DAY).reduce((a, r) => a + (Number(r.minutes) || 0), 0);
/** '문항 16개 · 문장 5개 · 대화 2번 · 9분' */
function amount(rec, min = 0) {
  if (!rec) return '';
  return [rec.q ? `문항 ${rec.q}개` : '', rec.s ? `문장 ${rec.s}개` : '', rec.talk ? `대화 ${rec.talk}번` : '', min ? `${min}분` : ''].filter(Boolean).join(' · ');
}
const dayName = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`;

/* ═════════ 1. 결론 한 문장 ═════════ */
function streakOf(by) {
  const now = today0(); const on = (d) => by.has(keyOf(d));
  let run = on(now) ? 1 : 0;
  for (let i = 1; on(addDays(now, -i)); i += 1) run += 1;
  return run;
}
function heroPart(state, by) {
  const now = today0(); const rec = by.get(keyOf(now));
  const month = [...by.keys()].filter((k) => k.startsWith(`${now.getFullYear()}-${now.getMonth() + 1}-`)).length;
  const run = streakOf(by);
  let big; let line; let go = null;
  if (state === 'empty') {
    big = '첫 연습을 하면 여기에 쌓여요'; line = '연습한 날, 익숙해진 소리, 놓친 말이 저절로 모여요';
    go = { label: '첫 연습 5분 시작', href: '#/practice/listen' };
  } else if (isRest(state)) {
    const lastT = Math.max(...[...by.keys()].map((k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }));
    const last = new Date(lastT);
    big = `마지막 연습은 ${last.getMonth() + 1}월 ${last.getDate()}일이에요`; line = '다시 시작하면 기록이 그대로 이어져요';
    go = { label: '오늘 연습 5분 시작', href: '#/practice' };
  } else {
    const first = by.size === 1 && rec;
    const said = rec?.s ? `문장 ${rec.s}개를 말했` : ''; const got = rec?.q ? `문항 ${rec.q}개 중 ${rec.ok}개 맞혔` : '';
    big = first ? '오늘 첫 연습을 했어요' : run >= 2 ? `${run}일 이어서 연습했어요` : `이번 달에 ${month}일 연습했어요`;
    if (rec) line = `오늘 ${said && got ? `${said}고 ${got}어요` : said || got ? `${said || got}어요` : amount(rec)}`;
    else { line = run ? `오늘 하면 ${run + 1}일 이어서예요` : '오늘은 아직 연습하지 않았어요'; go = { label: '오늘 연습 5분 시작', href: '#/practice' }; }
  }
  return `<header class="nr-hero"><div class="nr-hero__say"><h1 class="n-t-title">${esc(big)}</h1><p class="nr-hero__line n-t-body-b">${esc(line)}</p></div>${go ? nButton({ label: go.label, kind: 'main', href: go.href, cls: 'nr-hero__go' }) : ''}</header>`;
}

/* ═════════ 2. 달력: 연습한 날 = 연한 파랑 + 개수. 안 온 날·기록 시작 전 날은 칸 없이 흐린 숫자 ═════════ */
function firstDay(by) {
  let t = Infinity;
  for (const k of by.keys()) { const [y, m, d] = k.split('-').map(Number); t = Math.min(t, new Date(y, m - 1, d).getTime()); }
  return Number.isFinite(t) ? new Date(t) : today0();
}
function calendarPart(by, ym, selTs) {
  const now = today0(); const first = new Date(ym.y, ym.m, 1);
  const pad = (first.getDay() + 6) % 7; const total = new Date(ym.y, ym.m + 1, 0).getDate();
  const start = firstDay(by);
  const cells = [...Array(pad).fill(null), ...Array.from({ length: total }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  const days = cells.filter((d) => d && by.has(keyOf(d))).length;
  const isNow = ym.y === now.getFullYear() && ym.m === now.getMonth();
  const prevOk = new Date(ym.y, ym.m, 1) > new Date(start.getFullYear(), start.getMonth(), 1);
  const cell = (d) => {
    if (!d) return '<span class="nr-c is-pad" aria-hidden="true"></span>';
    const rec = by.get(keyOf(d)); const isToday = d.getTime() === now.getTime();
    const off = d > now || (d < start && !rec);
    const label = `${d.getMonth() + 1}월 ${d.getDate()}일${isToday ? ' 오늘' : ''}, ${d > now ? '아직 오지 않은 날' : rec ? amount(rec) : d < start ? '기록 시작 전' : '쉰 날'}`;
    const cls = `nr-c${rec ? ' is-on' : off ? '' : ' is-rest'}${isToday ? ' is-today' : ''}${off ? ' is-off' : ''}${d > now ? ' is-future' : d < now ? ' is-past' : ''}`;
    const unit = rec ? (rec.q ? `${rec.q}문항` : rec.s ? `${rec.s}문장` : `${rec.talk}번`) : '';
    const inner = `<b class="n-num">${d.getDate()}</b>${rec ? `<small class="n-num">${unit}</small>` : ''}`;
    if (off) return `<span class="${cls}" role="img"${at({ 'aria-label': label })}>${inner}</span>`;
    return `<button type="button" class="${cls}" data-ts="${d.getTime()}" aria-pressed="${d.getTime() === selTs}"${at({ 'aria-label': label })}>${inner}</button>`;
  };
  return `<section class="nr-cal" aria-label="연습 달력">
    <div class="nr-cal__top">
      <button type="button" class="nr-cal__nav" data-month="-1" aria-label="지난달"${prevOk ? '' : ' disabled'}>${nIcon('back', { size: 22 })}</button>
      <button type="button" class="nr-cal__nav" data-month="1" aria-label="다음 달"${isNow ? ' disabled' : ''}>${nIcon('more', { size: 22 })}</button>
      <div class="nr-cal__sum n-num"><h2 class="nr-cal__month">${ym.y === now.getFullYear() ? '' : `${ym.y}년 `}${ym.m + 1}월</h2>${days ? `<p class="n-t-body-b">연습한 날 ${days}일</p>` : ''}</div>
    </div>
    <div class="nr-cal__dow" aria-hidden="true">${DOW.map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="nr-cal__grid">${cells.map(cell).join('')}</div>
  </section>`;
}

/* ═════════ 3. 고른 날 한 일: 회차마다 유형·시각·결과 점·놓친 말. 펼치면 문항마다 ═════════ */
const clock = (t) => { const d = new Date(t); const h = d.getHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; };
const KIND_NAME = { listen: '듣기', lips: '독화', speak: '말하기', talk: '상황 대화', review: '복습' };
function attemptRow(a, i) {
  const quiz = a.kind !== 'talk' && a.kind !== 'speak';
  const hear = a.kind === 'listen' || a.kind === 'review' ? `<button type="button" class="nr-q__btn is-icon" data-hear="${esc(a.answer)}" aria-label="${esc(a.answer)} 다시 듣기">${nIcon('sound', { size: 22 })}</button>` : '';
  const keep = a.ok || !quiz ? '' : `<button type="button" class="nr-q__btn" data-keep="${esc(`${a.answer} / ${a.picked}`)}">복습에 담기</button>`;
  let text;
  if (a.kind === 'talk') text = (a.turns || []).filter((x) => x.who === 'me').map((x) => x.text).join(' / ') || a.shown;
  else if (a.kind === 'speak') text = `${a.shown}${a.heard ? ` → ${a.heard}` : ''}`;
  else text = a.ok ? a.shown : `${a.answer} · 내 답 ${a.picked || '-'}`;
  return `<li class="nr-q${quiz && !a.ok ? ' is-no' : ''}"><span class="nr-q__n n-num">${i + 1}</span>${quiz ? `<span class="nr-q__mark ${a.ok ? 'is-ok' : 'is-no'}" role="img" aria-label="${a.ok ? '맞았어요' : '다시 해 봐요'}">${nIcon(a.ok ? 'check' : 'again', { size: 16 })}</span>` : ''}<span class="nr-q__line">${esc(text)}</span>${hear}${keep}</li>`;
}
/** 맞힘 점: 12개까지는 점, 더 많으면 비율 막대 */
function okMarks(ok, n) {
  if (n > 12) return `<span class="nr-okbar" aria-hidden="true"><i style="width:${Math.round((ok / n) * 100)}%"></i></span>`;
  return `<span class="nr-okdots" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i${i < ok ? ' class="is-on"' : ''}></i>`).join('')}</span>`;
}
let HELD = new Set(); // sessionHtml 이 쓰는 보류 문항 id(그리는 때마다 새로)
function sessionHtml(g) {
  const name = KIND_NAME[g.kind] || g.kind;
  const gw = newWhere(g.where);
  const where = [gw && gw !== name ? gw : '', g.step].filter(Boolean).join(' · ');
  const n = g.kind === 'speak' ? g.items.filter((x) => !HELD.has(x.id)).length : g.items.length; const okN = g.items.filter((x) => x.ok).length;
  const res = g.kind === 'speak' ? (g.step === '길이와 박자' ? `박자 ${n}개를 해 봤어요` : g.step === '모음 만들기' ? `모음 ${n}개를 내 봤어요` : `문장 ${n}개를 말했어요`) : g.kind === 'talk' ? `대화 ${n}번을 주고받았어요` : `${n}문항 중 ${okN}개 맞혔어요`;
  const verb = g.kind === 'lips' ? '봤어요' : '들었어요';
  const miss = QUIZ.has(g.kind) ? [...new Map(g.items.filter((x) => !x.ok && x.picked && x.picked !== x.answer).map((x) => [`${x.answer}/${x.picked}`, x])).values()].slice(0, 3) : [];
  return `<details class="nr-ses"><summary>
    <span class="nr-ses__top"><span class="nr-ses__kind">${esc(name)}</span><span class="nr-ses__t n-num">${clock(g.t)}</span>${where ? `<span class="nr-ses__w">${esc(where)}</span>` : ''}${nIcon('more', { cls: 'nr-ses__more' })}</span>
    <span class="nr-ses__res">${QUIZ.has(g.kind) ? okMarks(okN, n) : ''}<span class="n-num">${res}</span></span>
    ${miss.length ? `<span class="nr-ses__miss">${miss.map((x) => `<span><b>${esc(x.answer)}</b>${esc(josa(x.answer, '을', '를').slice(x.answer.length))} ${esc(josa(x.picked, '으로', '로'))} ${verb}</span>`).join('')}</span>` : ''}
  </summary><ol class="nr-ses__list">${g.items.map(attemptRow).join('')}</ol></details>`;
}
const PRACTICE = [
  { label: '소리 듣고 고르기', icon: 'listen', href: '#/practice/listen' },
  { label: '독화 낱말 고르기', icon: 'lips', href: '#/practice/lipread' },
  { label: '문장 따라 말하기', icon: 'mic', href: '#/practice/speak' },
];
const practiceRows = (big = false) => `<nav class="nr-go${big ? ' is-big' : ''}" aria-label="연습 고르기">${PRACTICE.map((p) => `<a class="nr-go__row" href="${p.href}">${nIcon(p.icon)}<span>${p.label}</span>${nIcon('more', { cls: 'nr-go__more' })}</a>`).join('')}</nav>`;

/** 그날 한 일 (달력 옆·아래 칸). 새 화면이 아니다 */
export function dayDetail(d, state = 'normal') {
  const d0 = d.getTime(); const isToday = d0 === today0().getTime();
  const head = (line) => `<div class="nr-day__head"><h2 class="n-t-card">${isToday ? '오늘' : esc(dayName(d))}</h2>${line ? `<p class="n-t-body-b n-num">${esc(line)}</p>` : ''}</div>`;
  if (state === 'empty') return `${head('')}<p class="nr-day__none n-t-body-b">무엇부터 해 볼까요?</p>${practiceRows(true)}`;
  const rec = dayCounts().get(keyOf(d)); const list = attemptsOfDay(d0);
  if (!rec && !list.length) return `${head('')}<p class="nr-day__none n-t-body-b">${isToday ? '오늘은 아직 연습하지 않았어요' : '이날은 쉬었어요'}</p>${practiceRows(true)}`;
  if (!list.length) return `${head(amount(rec, minutesOn(d0)))}<p class="nr-day__none n-t-body">문항마다의 기록은 이 기기에서 새로 연습한 날부터 보여요</p>`;
  HELD = heldIds(); const groups = groupAttempts(list);
  const more = isToday && groups.length < 3 ? `<p class="nr-day__next n-t-body-b">이어서 해 볼 연습</p>${practiceRows()}` : '';
  return `${head(amount(rec || dayCounts({ events: learnRaw().events, sessions: [], attempts: list }).get(keyOf(d)), minutesOn(d0)))}<div class="nr-day__list">${groups.map(sessionHtml).join('')}</div>${more}`;
}

/* ═════════ 4. 타일 셋: 실제 그림 + 한 줄 ═════════ */
const ORDER = ['ㅁ', 'ㄴ', 'ㅇ', 'ㅏ', 'ㅜ', 'ㄹ', 'ㅣ', 'ㅅ', 'ㅈ', 'ㅊ', 'ㅍ', 'ㅂ', 'ㄱ', 'ㄷ', 'ㅎ', 'ㅋ', 'ㅌ', 'ㅗ', 'ㅓ', 'ㅡ'];
const RANK = { familiar: 0, practicing: 1, todo: 2 };
export const STATE_NAME = { familiar: '익숙해요', practicing: '연습 중', todo: '아직' };
export function soundList(empty) {
  return ORDER.map((l) => ({ label: l, state: empty ? 'todo' : PHONEMES.find((p) => p.label === l)?.state ?? 'todo' })).sort((a, b) => RANK[a.state] - RANK[b.state]);
}
/** 자모 칸(소리 지도와 같은 모양, SOUNDMAP 12-18): 익숙해요 = 연한 파랑 + ✓, 연습 중 = 흰 바탕 파란 테두리 + 소리 막대, 아직 = 옅은 테두리만 (색만으로 나누지 않게 모양도 다르다) */
export const jamoCell = (p) => `<span class="nr-j is-${p.state}"><b>${esc(p.label)}</b>${p.state === 'familiar' ? nIcon('check', { cls: 'nr-j__ok' }) : p.state === 'practicing' ? nIcon('practice', { cls: 'nr-j__ok' }) : ''}</span>`;

function tilesPart(state) {
  const empty = state === 'empty';
  const list = soundList(empty); const n = (st) => list.filter((p) => p.state === st).length;
  const mapVal = empty ? '소리 20개' : `익숙해요 ${n('familiar')} · 연습 중 ${n('practicing')}`;
  const mapTile = `<a class="nr-t nr-t--map" href="#/records/sound-map${empty ? '?state=empty' : ''}"${at({ 'aria-label': `소리 지도, ${empty ? '소리 20개, 아직 기록이 없어요' : `익숙해요 ${n('familiar')}개, 연습 중 ${n('practicing')}개, 아직 ${n('todo')}개`}. 누르면 자세히 봐요` })}>
    <span class="nr-t__name"><b>소리 지도</b><span class="n-num">${mapVal}</span>${nIcon('more', { cls: 'nr-t__more' })}</span>
    <span class="nr-t__map" aria-hidden="true">${list.map(jamoCell).join('')}</span></a>`;

  // 주간 추이 막대(12-16 RECFIX): 기록이 시작된 주부터만(최소 4주, 최대 8주) 보여 빈 주가 한쪽에 몰리지 않게.
  // 가장 많은 주가 칸 높이를 거의 채우고(숫자 자리 20px 빼고), 막대 폭은 칸에 맞추되 너무 뚱뚱해지지 않게(CSS 최대 폭).
  const all = weeksOf(empty ? { events: [], sessions: [] } : learnRaw());
  const firstOn = all.findIndex((w) => w.items > 0 || w.days > 0);
  const weeks = all.slice(Math.min(firstOn < 0 ? all.length : firstOn, all.length - 4));
  const cur = weeks[weeks.length - 1]; const seen = weeks.filter((w) => w.items > 0).length;
  const top = Math.max(1, ...weeks.map((w) => w.items));
  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const bars = weeks.map((w, i) => {
    const last = i === weeks.length - 1;
    const h = Math.max(0.1, w.items / top);
    return `<span class="nr-wk${last ? ' is-now' : ''}"><span class="nr-wk__col">${w.items ? `<em class="n-num">${w.items}</em><i style="height:calc((100% - 20px) * ${h.toFixed(3)})"></i>` : '<i class="is-none"></i>'}</span><small class="n-num">${last ? '이번 주' : i === 0 ? md(w.start) : ''}</small></span>`;
  }).join('');
  const wkVal = empty || !seen ? '첫 주' : `이번 주 ${cur.items}문항`;
  const trendTile = `<a class="nr-t nr-t--trend" href="#/records/trends${empty ? '?state=empty' : ''}"${at({ 'aria-label': `주간 추이, ${empty || !seen ? '아직 기록이 없어요' : `최근 ${weeks.length}주 푼 문항 ${weeks.map((w) => w.items).join(', ')}개`}. 누르면 자세히 봐요` })}>
    <span class="nr-t__name"><b>주간 추이</b><span class="n-num">${wkVal}</span>${nIcon('more', { cls: 'nr-t__more' })}</span>
    <span class="nr-t__bars" aria-hidden="true">${bars}</span>
    ${seen < 2 ? '<span class="nr-t__note n-t-sub-b">두 주가 쌓이면 지난주와 견줘 봐요</span>' : ''}</a>`;

  // 어려웠던 말은 복습 한 곳으로 합쳤다(12-15). 같은 말은 한 줄, 틀린 횟수로
  if (!empty) migrateReview();
  const words = empty ? [] : reviewStore().list({ status: 'open', sort: 'many' });
  const chips = words.slice(0, 6).map((w) => `<span class="nr-chip"><b>${esc(w.item)}</b><span class="n-num">${w.wrong}번 틀림</span></span>`).join('');
  const hardTile = `<a class="nr-t nr-t--hard" href="#/practice/review${empty ? '?empty=1' : ''}"${at({ 'aria-label': `복습, ${words.length ? `${words.length}개` : '아직 없어요'}. 누르면 복습으로 가요` })}>
    <span class="nr-t__name"><b>복습</b><span class="n-num">${words.length ? `${words.length}개` : '없어요'}</span>${nIcon('more', { cls: 'nr-t__more' })}</span>
    ${words.length ? `<span class="nr-t__chips" aria-hidden="true">${chips}</span>` : `<span class="nr-t__empty n-t-body-b">${nIcon('check', { size: 20 })}연습에서 놓친 말이 여기 모여요</span>`}</a>`;
  return `<nav class="nr-hub" aria-label="기록 자세히">${mapTile}${trendTile}${speakTile(empty)}${hardTile}</nav>`;
}

/* 말하기 점수 타일(SPEAKQ 12-17): 최근 7일 날짜별 평균 참고 점수(점 + 선 + 숫자), 소리별 정확도 약한 소리 3개.
   이 기기 기록(events 의 score·tok)에서만. 점수가 하나도 없으면 그림 대신 한 줄. 누르면 문장 읽기 */
function speakTile(empty) {
  const ev = empty ? [] : learnRaw().events;
  const now = Date.now(); const t0 = today0().getTime();
  const trend = weekTrend(ev, now); const avg = weekAvg(ev, now); const weak = weekWeak(ev, now);
  const days = Array.from({ length: 7 }, (_, i) => t0 - (6 - i) * DAY);
  const pts = days.map((t, i) => { const d = trend.find((x) => x.t === t); return d ? { i, v: d.avg } : null; }).filter(Boolean);
  const lo = pts.length ? Math.max(0, Math.min(...pts.map((p) => p.v)) - 15) : 0; const hi = pts.length ? Math.min(100, Math.max(...pts.map((p) => p.v)) + 5) : 100;
  const y = (v) => (hi > lo ? 1 - (v - lo) / (hi - lo) : 0.5); // 0 위 ~ 1 아래
  const x = (i) => (i + 0.5) / 7;
  const line = pts.length > 1 ? `<svg class="nr-sp__line" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map((p) => `${x(p.i).toFixed(4)},${y(p.v).toFixed(4)}`).join(' ')}" vector-effect="non-scaling-stroke"/></svg>` : '';
  const dots = pts.map((p) => `<span class="nr-sp__dot" style="left:${(x(p.i) * 100).toFixed(2)}%;top:${(y(p.v) * 100).toFixed(2)}%;--i:${p.i}"><em class="n-num">${p.v}</em></span>`).join('');
  const labels = days.map((t, i) => `<small class="n-num">${i === 6 ? '오늘' : DOW[(new Date(t).getDay() + 6) % 7]}</small>`).join('');
  const chips = weak.map((w) => `<span class="nr-chip"><b>${esc(w.name)}</b><span class="n-num">${w.miss}번</span></span>`).join(''); // 짚힌 횟수(%는 늘 90%대라 뺌, 메인 검수)
  const aria = avg == null ? '말하기 점수, 최근 7일 기록이 없어요'
    : `말하기 점수, 최근 7일 평균 참고 ${avg}점, 날짜별 ${trend.map((d) => `${new Date(d.t).getMonth() + 1}월 ${new Date(d.t).getDate()}일 ${d.avg}점`).join(', ')}${weak.length ? `, 많이 짚힌 소리 ${weak.map((w) => `${w.label} ${w.miss}번`).join(', ')}` : ''}. 누르면 문장 읽기로 가요`;
  const body = avg == null
    ? `<span class="nr-t__empty n-t-body-b">${nIcon('mic', { size: 20 })}문장을 말하면 참고 점수가 쌓여요</span>`
    : `<span class="nr-sp" aria-hidden="true"><span class="nr-sp__plot">${line}${dots}</span><span class="nr-sp__days">${labels}</span></span>${chips ? `<span class="nr-t__chips" aria-hidden="true">${chips}</span>` : ''}`;
  return `<a class="nr-t nr-t--speak" href="#/practice/speak"${at({ 'aria-label': aria })}>
    <span class="nr-t__name"><b>말하기</b><span class="n-num">${avg == null ? '참고' : `7일 평균 ${avg}점 참고`}</span>${nIcon('more', { cls: 'nr-t__more' })}</span>${body}</a>`;
}

/* ═════════ 화면 ═════════ */
function bodyHtml(state, ym, selTs) {
  const by = state === 'empty' ? new Map() : dayCounts();
  return `${heroPart(state, by)}
    ${calendarPart(by, ym, selTs)}
    <section class="nr-day" id="nr-day" aria-live="polite">${dayDetail(new Date(selTs), state)}</section>
    ${tilesPart(state)}`;
}
const nowYm = () => { const n = today0(); return { y: n.getFullYear(), m: n.getMonth() }; };

export function render(ctx) {
  applyLearning();
  const state = recordState(ctx);
  return `<div class="n-page nr-page nr-home" data-state="${state}">${bodyHtml(state, nowYm(), today0().getTime())}</div>`;
}

/** 칸을 누르면 그날 한 일, 화살표로 다른 달 */
export function mount(root, ctx) {
  const state = recordState(ctx);
  let ym = nowYm(); let sel = today0().getTime();
  const home = () => root.querySelector('.nr-home');
  const paintCal = () => {
    const by = state === 'empty' ? new Map() : dayCounts();
    const old = root.querySelector('.nr-cal'); if (!old) return;
    const tmp = document.createElement('div'); tmp.innerHTML = calendarPart(by, ym, sel);
    old.replaceWith(tmp.firstElementChild);
  };
  const pick = (ts) => {
    sel = ts;
    root.querySelectorAll('.nr-c[aria-pressed]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.ts) === ts)));
    const box = root.querySelector('#nr-day'); if (box) box.innerHTML = dayDetail(new Date(ts), state);
  };
  const onClick = (e) => {
    const c = e.target.closest('.nr-c[data-ts]');
    if (c && root.contains(c)) { stopSay(); haptic('select'); pick(Number(c.dataset.ts)); return; }
    const nav = e.target.closest('[data-month]');
    if (nav && !nav.disabled) {
      const d = new Date(ym.y, ym.m + Number(nav.dataset.month), 1); ym = { y: d.getFullYear(), m: d.getMonth() };
      haptic('select');
      const by = state === 'empty' ? new Map() : dayCounts(); const last = new Date(ym.y, ym.m + 1, 0).getDate();
      let pickTs = null; for (let dd = last; dd >= 1; dd -= 1) { const d = new Date(ym.y, ym.m, dd); if (d <= today0() && by.has(keyOf(d))) { pickTs = d.getTime(); break; } }
      if (pickTs === null) pickTs = (ym.y === today0().getFullYear() && ym.m === today0().getMonth() ? today0() : new Date(ym.y, ym.m, 1)).getTime();
      sel = pickTs; paintCal(); pick(sel); root.querySelector(`[data-month="${nav.dataset.month}"]`)?.focus({ preventScroll: true }); return;
    }
    const hear = e.target.closest('[data-hear]');
    if (hear) { sayText(hear.dataset.hear); return; }
    const keep = e.target.closest('[data-keep]');
    if (keep) {
      if (!store.hardWords.some((w) => w.text === keep.dataset.keep)) { store.hardWords.unshift({ id: Date.now() % 1e9, text: keep.dataset.keep, kind: '듣기', note: '다시 들어 보기' }); saveShared(); }
      keep.disabled = true; keep.textContent = '담았어요';
    }
  };
  // 로그인했으면 다른 기기에서 한 문항 기록도 받아 와 합친다(받은 게 있을 때만 다시 그린다)
  let alive = true; const n0 = learnRaw().attempts?.length ?? 0;
  syncAttempts().then(() => { if (alive && home() && (learnRaw().attempts?.length ?? 0) !== n0) { applyLearning(); home().innerHTML = bodyHtml(recordState(ctx), ym, sel); } });
  root.addEventListener('click', onClick);
  return () => { alive = false; root.removeEventListener('click', onClick); stopSay(); };
}
