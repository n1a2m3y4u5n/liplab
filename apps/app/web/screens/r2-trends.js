// R2 · 주간 추이: 이번 주와 지난주를 숫자와 한 문장으로 견주고, 최근 8주를 막대(연습한 날)와 꺾은선(맞힌 비율)으로 보여 준다.
// 내가 한 연습 기록(learn-store 의 events·sessions)만 쓴다. 시안 값·가짜 숫자 없음.
// 주소: ?state=empty(기록 없음 보기)
import { nHead, nButton, esc, at } from '../nd.js';
import { haptic } from '../motion.js';
import { learnRaw, recordState } from './t4-records.js';

export const nd = true;

const WEEKS = 8;
const DAY = 86400000;
const KINDS = [
  { id: 'listen', label: '듣기', href: '#/practice/listen' },
  { id: 'lips', label: '독화', href: '#/practice/lipread' },
  { id: 'speak', label: '말하기', href: '#/practice/speak' },
  { id: 'talk', label: '대화', href: '#/practice/situation' },
];
const kindOf = (e) => (e.kind === 'lips' ? 'lips' : e.kind === 'speak' ? 'speak' : e.kind === 'talk' ? 'talk' : 'listen');
const mondayOf = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime(); };
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const pct = (ok, n) => (n ? Math.round((ok / n) * 100) : null);
const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
const mdKo = (t) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };

/** 최근 8주(오래된 주부터): [{ start, days, items, ok, minutes, rate, kinds:{id:{n,ok}} }] */
export function weeksOf(raw = learnRaw(), now = Date.now(), withPart = true) {
  const cur = mondayOf(now);
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({ start: cur - (WEEKS - 1 - i) * 7 * DAY, dayset: new Set(), items: 0, ok: 0, minutes: 0, kinds: Object.fromEntries(KINDS.map((k) => [k.id, { n: 0, ok: 0 }])) }));
  const at0 = weeks[0].start;
  const slot = (t) => { if (t < at0 || t >= cur + 7 * DAY) return null; return weeks[Math.floor((mondayOf(t) - at0) / (7 * DAY))] || null; };
  for (const e of raw.events) {
    const w = slot(e.t); if (!w) continue;
    w.dayset.add(dayKey(e.t));
    if (e.kind !== 'speak' && e.kind !== 'talk') { w.items += 1; if (e.ok) w.ok += 1; } // 말한 문장·대화는 문항과 단위가 달라 '푼 문항'·맞힌 비율에 넣지 않는다
    const k = w.kinds[kindOf(e)]; k.n += 1; if (e.ok) k.ok += 1;
  }
  for (const s of raw.sessions) { const w = slot(s.t); if (!w) continue; w.dayset.add(dayKey(s.t)); w.minutes += Number(s.minutes) || 0; }
  const out = weeks.map((w) => ({ start: w.start, days: w.dayset.size, items: w.items, ok: w.ok, minutes: w.minutes, rate: pct(w.ok, w.items), kinds: w.kinds }));
  // 이번 주는 아직 진행 중이라 지난주 '전체'가 아니라 지난주 '같은 때까지'와 견준다(월요일에 지난주 일주일치와 견주면 늘 줄어 보인다)
  if (withPart) {
    const cut = now - 7 * DAY; const before = (e) => e.t < cut;
    out.prevSoFar = weeksOf({ events: (raw.events || []).filter(before), sessions: (raw.sessions || []).filter(before) }, now, false)[WEEKS - 2];
  }
  return out;
}

const prevOf = (weeks) => weeks.prevSoFar || weeks[weeks.length - 2];
const active = (w) => w.items > 0 || w.days > 0;
const comparable = (weeks) => weeks.filter(active).length >= 2 && active(weeks[weeks.length - 2]);
const signed = (d, unit) => (d === 0 ? '지난주 이맘때와 같아요' : `지난주 이맘때보다 ${d > 0 ? '+' : '-'}${Math.abs(d)}${unit}`);

/** 그래프 아래 한 줄. 견줄 수 있으면 이번 주를 지난주 이맘때와 견준 문장, 아니면 안내 한 번 */
export function sayOf(weeks) {
  const n = weeks.length; const cur = weeks[n - 1]; const prev = prevOf(weeks);
  if (!weeks.some(active)) return '';
  if (!comparable(weeks)) return '두 주 이상 쌓이면 지난주와 견줘 알려 드려요.';
  const bits = [];
  const di = cur.items - prev.items;
  bits.push(di ? `지난주 이맘때보다 문항 ${Math.abs(di)}개 ${di > 0 ? '더' : '덜'} 풀었고` : '지난주 이맘때와 같은 수의 문항을 풀었고');
  if (cur.rate !== null && prev.rate !== null) {
    const dr = cur.rate - prev.rate;
    bits.push(dr ? `맞힌 비율이 ${Math.abs(dr)}%p ${dr > 0 ? '올랐어요' : '내렸어요'}` : '맞힌 비율은 같아요');
  } else bits.push('맞힌 비율은 기록이 더 쌓이면 견줘 드려요');
  return `이번 주 ${cur.days}일 연습했어요. ${bits.join(', ')}.`.replace('고, 맞힌', '고 맞힌');
}

/** 이번 주 숫자 네 개를 2×2 큰 타일로. 지난주 이맘때와 견줄 수 있을 때만 ↑↓ */
function mini(weeks) {
  const cur = weeks[weeks.length - 1]; const prev = prevOf(weeks); const both = comparable(weeks);
  const t = [
    { label: '연습한 날', value: `${cur.days}일`, a: cur.days, b: prev.days, u: '일' },
    { label: '푼 문항', value: `${cur.items}개`, a: cur.items, b: prev.items, u: '개' },
    { label: '연습 시간', value: `${cur.minutes}분`, a: cur.minutes, b: prev.minutes, u: '분' },
    { label: '맞힌 비율', value: cur.rate === null ? '-' : `${cur.rate}%`, a: cur.rate, b: prev.rate, u: '%p' },
  ];
  return `<ul class="nr-mini">${t.map((x) => {
    const d = both && x.a !== null && x.b !== null ? x.a - x.b : null;
    const arrow = d === null || d === 0 ? '' : `<span class="nr-mini__d" role="img" aria-label="${esc(signed(d, x.u))}">${d > 0 ? '↑' : '↓'}${Math.abs(d)}${x.u}</span>`;
    return `<li><span class="nr-mini__l">${x.label}</span><strong class="n-num">${x.value}</strong>${arrow}</li>`;
  }).join('')}</ul>`;
}

const DAYS_KO = ['월', '화', '수', '목', '금', '토', '일'];
/** 이번 주 요일별(월~일): [{ label, items, ok, rate, future, today }] */
export function daysOf(raw = learnRaw(), now = Date.now()) {
  const mon = mondayOf(now); const today = dayKey(now);
  const out = DAYS_KO.map((label, i) => ({ label, t: mon + i * DAY, items: 0, ok: 0, rate: null, future: mon + i * DAY > now, today: dayKey(mon + i * DAY) === today }));
  for (const e of raw.events || []) {
    if (e.t < mon || e.t >= mon + 7 * DAY || e.kind === 'speak' || e.kind === 'talk') continue;
    const d = out[Math.floor((e.t - mon) / DAY)]; d.items += 1; if (e.ok) d.ok += 1;
  }
  for (const d of out) d.rate = pct(d.ok, d.items);
  return out;
}

const phone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 599.98px)').matches;
/** 그래프 크기: 폰은 화면의 약 40%(300px 안팎), 넓은 화면은 낮고 넓게 */
const wide = () => typeof matchMedia === 'function' && matchMedia('(min-width: 1024px)').matches;
function dims() {
  if (phone()) return { W: 800, H: 700, left: 12, right: 100, top: 120, base: 560, dateY: 62 };
  // PC: 높이 제한(최대 380px)에 걸려 그래프가 칸 폭보다 좁아지지 않게 가로로 더 길게(12-16 RECFIX)
  return wide() ? { W: 1200, H: 340, left: 12, right: 84, top: 70, base: 268, dateY: 40 } : { W: 800, H: 340, left: 12, right: 84, top: 70, base: 268, dateY: 40 };
}
/** 그래프 머리줄: 막대·선이 무엇인지 그래프 안에 적는다(따로 범례 줄 없음) */
function legend(d, barName) {
  const lx = phone() ? 330 : 270;
  return `<rect class="nr-bar is-cur" x="${d.left}" y="8" width="26" height="26" rx="6"/><text class="nr-leg" x="${d.left + 38}" y="31">${barName}</text><line class="nr-legline" x1="${lx}" x2="${lx + 40}" y1="21" y2="21"/><text class="nr-leg" x="${lx + 52}" y="31">맞힌 비율</text>`;
}
/** 막대 값: 막대가 충분히 크면 막대 안쪽 아래에, 작으면 위에(맞힌 비율 점과 겹치지 않게) */
function valLabel(cx, yTop, base, cur, v) {
  const inside = base - yTop >= 56;
  return `<text class="nr-val${cur ? ' is-cur' : ''}${inside ? ' is-in' : ''}" x="${cx.toFixed(1)}" y="${(inside ? base - 16 : yTop - 12).toFixed(1)}" text-anchor="middle">${v}</text>`;
}
const SR = (cap, head, rows) => `<table class="n-vh"><caption>${cap}</caption><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** 기록이 두 주 미만일 때: 이번 주 요일별 막대(푼 문항 수) + 맞힌 비율 선 */
function dayChart(days) {
  const d = dims(); const { W, H, left, right, top, base } = d;
  const n = days.length; const step = (W - left - right) / n; const bw = Math.min(step * 0.64, 72);
  const max = Math.max(5, ...days.map((x) => x.items));
  const x = (i) => left + step * i + step / 2;
  const yItem = (v) => base - ((base - top) * v) / max;
  const yRate = (r) => base - ((base - top) * r) / 100;
  const grid = [0, 50, 100].map((v) => `<line class="nr-grid${v === 0 ? ' is-base' : ''}" x1="${left}" x2="${W - right}" y1="${yRate(v)}" y2="${yRate(v)}"/><text class="nr-axis" x="${W - right + 10}" y="${yRate(v) + 7}">${v}%</text>`).join('');
  const bars = days.map((v, i) => (v.items ? `<rect class="nr-bar${v.today ? ' is-cur' : ''}" x="${(x(i) - bw / 2).toFixed(1)}" y="${yItem(v.items).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - yItem(v.items)).toFixed(1)}" rx="6"/>` : '')).join('');
  const vals = days.map((v, i) => (v.items ? valLabel(x(i), yItem(v.items), base, v.today, v.items) : '')).join('');
  const labels = days.map((v, i) => `<text class="nr-date${v.today ? ' is-sel' : ''}${v.future ? ' is-future' : ''}" x="${x(i).toFixed(1)}" y="${base + d.dateY}" text-anchor="middle">${v.label}</text>`).join('');
  let path = ''; let pen = false;
  days.forEach((v, i) => { if (v.rate === null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${yRate(v.rate).toFixed(1)}`; pen = true; });
  const dots = days.map((v, i) => (v.rate === null ? '' : `<circle class="nr-dot${v.today ? ' is-sel' : ''}" cx="${x(i).toFixed(1)}" cy="${yRate(v.rate).toFixed(1)}" r="7"/>`)).join('');
  return `<div class="nr-chart" role="group" aria-label="이번 주 요일별 그래프">
    <svg viewBox="0 0 ${W} ${H}" class="nr-chart__svg" aria-hidden="true">${legend(d, '푼 문항')}${grid}${bars}${vals}<path class="nr-line" d="${path}"/>${dots}${labels}</svg>
    ${SR('이번 주 요일별 기록', ['요일', '푼 문항', '맞힌 비율'], days.map((v) => [`${v.label}요일`, `${v.items}개`, v.rate === null ? '기록 없음' : `${v.rate}%`]))}
  </div>`;
}

/** 막대(주별 연습한 날 0~7, 이번 주 진한 파랑) + 꺾은선(맞힌 비율, 오른쪽 축). 두 주 이상 쌓였을 때 */
function chart(weeks, sel) {
  const d = dims(); const { W, H, left, right, top, base } = d;
  const step = (W - left - right) / weeks.length; const bw = Math.min(step * 0.64, 72); const n = weeks.length;
  const x = (i) => left + step * i + step / 2;
  const yDay = (v) => base - ((base - top) * v) / 7;
  const yRate = (r) => base - ((base - top) * r) / 100;
  const grid = [0, 50, 100].map((v) => `<line class="nr-grid${v === 0 ? ' is-base' : ''}" x1="${left}" x2="${W - right}" y1="${yRate(v)}" y2="${yRate(v)}"/><text class="nr-axis" x="${W - right + 10}" y="${yRate(v) + 7}">${v}%</text>`).join('');
  const bars = weeks.map((w, i) => (w.days ? `<rect class="nr-bar${i === n - 1 ? ' is-cur' : ''}${i === sel ? ' is-sel' : ''}" x="${(x(i) - bw / 2).toFixed(1)}" y="${yDay(w.days).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - yDay(w.days)).toFixed(1)}" rx="6"/>` : '')).join('');
  const vals = weeks.map((w, i) => (w.days ? valLabel(x(i), yDay(w.days), base, i === n - 1, w.days) : '')).join('');
  const dates = weeks.map((w, i) => `<text class="nr-date${i === sel ? ' is-sel' : ''}" x="${x(i).toFixed(1)}" y="${base + d.dateY}" text-anchor="middle">${i === n - 1 ? '이번 주' : md(w.start)}</text>`).join('');
  let path = ''; let pen = false;
  weeks.forEach((w, i) => { if (w.rate === null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${yRate(w.rate).toFixed(1)}`; pen = true; });
  const dots = weeks.map((w, i) => (w.rate === null ? '' : `<circle class="nr-dot${i === sel ? ' is-sel' : ''}" cx="${x(i).toFixed(1)}" cy="${yRate(w.rate).toFixed(1)}" r="${i === sel ? 9 : 7}"/>`)).join('');
  return `<div class="nr-chart" role="group" aria-label="최근 8주 그래프">
    <div class="nr-chart__plot">
      <svg viewBox="0 0 ${W} ${H}" class="nr-chart__svg" aria-hidden="true">${legend(d, '연습한 날')}${grid}${bars}${vals}<path class="nr-line" d="${path}"/>${dots}${dates}</svg>
      <div class="nr-chart__weeks" style="left:${(left / W) * 100}%;right:${(right / W) * 100}%;top:${(top / H) * 100}%">${weeks.map((w, i) => `<button type="button" data-w="${i}" aria-pressed="${i === sel}" aria-label="${esc(weekLine(w, i === n - 1))}"></button>`).join('')}</div>
    </div>
    ${SR('최근 8주 주별 기록', ['주', '연습한 날', '푼 문항', '연습 시간', '맞힌 비율'], weeks.map((w) => [`${mdKo(w.start)} 주`, `${w.days}일`, `${w.items}개`, `${w.minutes}분`, w.rate === null ? '기록 없음' : `${w.rate}%`]))}
  </div>`;
}

function weekLine(w, isCur) {
  const name = isCur ? '이번 주' : `${mdKo(w.start)} 주`;
  if (!active(w)) return `${name}에는 연습 기록이 없어요.`;
  return `${name}: ${w.days}일 연습, 문항 ${w.items}개, 연습 시간 ${w.minutes}분${w.rate === null ? '' : `, 맞힌 비율 ${w.rate}%`}.`;
}

function kindRows(weeks) {
  const cur = weeks[weeks.length - 1]; const prev = prevOf(weeks);
  return `<ul class="nr-kinds">${KINDS.map((k) => {
    const c = cur.kinds[k.id]; const p = prev.kinds[k.id];
    const rate = pct(c.ok, c.n); const pr = pct(p.ok, p.n);
    const ch = c.n >= 3 && p.n >= 3 && rate !== null && pr !== null ? signed(rate - pr, '%p') : '';
    const say = k.id === 'speak';
    const main = !c.n ? '이번 주는 아직이에요' : say ? `문장 ${c.n}개` : `문항 ${c.n}개 · ${rate}%`;
    return `<li><a class="nr-kind" href="${k.href}"${at({ 'aria-label': `${k.label}, ${c.n ? (say ? `문장 ${c.n}개` : `문항 ${c.n}개, 맞힌 비율 ${rate}%`) : '이번 주는 아직 안 했어요'}${ch && !say ? `, ${ch}` : ''}. 누르면 연습으로 가요` })}><b class="nr-kind__n">${k.label}</b><span class="nr-kind__v n-num">${main}</span>${ch && !say ? `<span class="nr-kind__c n-num">${esc(ch)}</span>` : ''}</a></li>`;
  }).join('')}</ul>`;
}

function emptyHtml() {
  return `<section class="nr-first"><h2 class="n-t-card">처음이에요</h2><p class="n-t-body">연습을 하면 주마다 푼 문항과 맞힌 비율이 여기에 쌓여요.</p>${nButton({ label: '첫 연습 시작', kind: 'main', href: '#/practice/listen' })}</section>`;
}

function bodyHtml(weeks, sel, raw) {
  if (!weeks.some(active)) return emptyHtml();
  const n = weeks.length;
  if (!comparable(weeks)) {
    return `<section class="nr-r2__chart"><h2 class="n-t-card">이번 주 요일별</h2>${dayChart(daysOf(raw))}</section>
    ${mini(weeks)}
    <p class="nr-say n-t-body">${esc(sayOf(weeks))}</p>`;
  }
  return `<section class="nr-r2__chart"><h2 class="n-t-card">최근 8주</h2><div id="nr-chart">${chart(weeks, sel)}</div><p class="n-t-body nr-weekline" id="nr-weekline" aria-live="polite">${sel === n - 1 ? '' : esc(weekLine(weeks[sel], false))}</p></section>
    ${mini(weeks)}
    <p class="nr-say n-t-body">${esc(sayOf(weeks))}</p><div class="nr-r2__kinds"><h2 class="n-t-card">이번 주 유형별</h2>${kindRows(weeks)}</div>`;
}

export function render(ctx) {
  const empty = recordState(ctx) === 'empty';
  const raw = empty ? { events: [], sessions: [], efforts: [] } : learnRaw();
  const weeks = weeksOf(raw);
  return `<div class="n-page nr-page nr-r2">
    ${nHead({ title: '주간 추이', back: '#/records' })}
    <div class="nr-r2__body" id="nr-body">${bodyHtml(weeks, weeks.length - 1, raw)}</div>
  </div>`;
}

export function mount(root, ctx) {
  const empty = recordState(ctx) === 'empty';
  const weeks = weeksOf(empty ? { events: [], sessions: [], efforts: [] } : learnRaw());
  const onClick = (e) => {
    const b = e.target.closest('[data-w]'); if (!b || b.getAttribute('aria-pressed') === 'true') return;
    const i = Number(b.dataset.w); haptic('select');
    root.querySelector('#nr-chart').innerHTML = chart(weeks, i);
    root.querySelector('#nr-weekline').textContent = i === weeks.length - 1 ? '' : weekLine(weeks[i], false);
    root.querySelector(`[data-w="${i}"]`)?.focus({ preventScroll: true });
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
