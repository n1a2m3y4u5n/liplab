// R2 · 주간 추이: 이번 주와 지난주를 숫자와 한 문장으로 견주고, 최근 8주를 막대(푼 문항)와 점선(맞힌 비율)으로 보여 준다.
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
  { id: 'lips', label: '입 모양', href: '#/practice/lipread' },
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

const signed = (d, unit) => (d === 0 ? '지난주 이맘때와 같아요' : `지난주 이맘때보다 ${d > 0 ? '+' : '-'}${Math.abs(d)}${unit}`);
const prevOf = (weeks) => weeks.prevSoFar || weeks[weeks.length - 2];
const active = (w) => w.items > 0 || w.days > 0;

/** 맨 위 한 문장 */
export function sayOf(weeks) {
  const n = weeks.length; const cur = weeks[n - 1]; const prev = prevOf(weeks);
  const seen = weeks.filter(active).length;
  if (!seen) return '';
  if (seen < 2 || !active(weeks[n - 2])) return `이번 주 ${cur.days}일 연습했어요. 두 주 이상 쌓이면 지난주와 견줘서 알려 드려요.`;
  const parts = [`이번 주 ${cur.days}일 연습했어요.`];
  const di = cur.items - prev.items;
  const bits = [];
  if (di) bits.push(`지난주 이맘때보다 문항 ${Math.abs(di)}개 ${di > 0 ? '더' : '덜'} 풀었고`);
  else bits.push('지난주 이맘때와 같은 수의 문항을 풀었고');
  if (cur.rate !== null && prev.rate !== null) {
    const dr = cur.rate - prev.rate;
    bits.push(dr ? `맞힌 비율이 ${Math.abs(dr)}%p ${dr > 0 ? '올랐어요' : '내렸어요'}` : '맞힌 비율은 같아요');
  } else bits.push('맞힌 비율은 기록이 더 쌓이면 견줘 드려요');
  parts.push(`${bits.join(', ')}.`.replace('고, 맞힌', '고 맞힌'));
  return parts.join(' ');
}

function tiles(weeks) {
  const cur = weeks[weeks.length - 1]; const prev = prevOf(weeks);
  const both = active(weeks[weeks.length - 2]);
  const diff = (a, b, unit) => (both && a !== null && b !== null ? signed(a - b, unit) : '지난주 이맘때 기록이 없어요');
  const t = [
    { label: '연습한 날', value: `${cur.days}일`, change: diff(cur.days, prev.days, '일') },
    { label: '푼 문항', value: `${cur.items}개`, change: diff(cur.items, prev.items, '개') },
    { label: '연습 시간', value: `${cur.minutes}분`, change: diff(cur.minutes, prev.minutes, '분') },
    { label: '맞힌 비율', value: cur.rate === null ? '-' : `${cur.rate}%`, change: diff(cur.rate, prev.rate, '%p') },
  ];
  return `<ul class="nr-tiles">${t.map((x) => `<li class="nr-tile"><span class="n-t-body">${x.label}</span><strong class="n-t-title n-num">${x.value}</strong><span class="n-t-body">${esc(x.change)}</span></li>`).join('')}</ul>`;
}

/** 막대(푼 문항) + 점선(맞힌 비율). 막대를 누르면 그 주 요약이 아래에 나온다. 글자가 늘어나지 않게 SVG 는 비율 그대로 줄인다 */
function chart(weeks, sel) {
  const W = 800; const H = 280; const top = 36; const base = 210; const step = W / weeks.length; const bw = step * 0.56;
  const max = Math.max(1, ...weeks.map((w) => w.items));
  const x = (i) => step * i + step / 2;
  const yBar = (v) => base - ((base - top) * v) / max;
  const yRate = (r) => base - ((base - top) * r) / 100;
  const bars = weeks.map((w, i) => `<rect class="nr-bar${i === sel ? ' is-sel' : ''}" x="${(x(i) - bw / 2).toFixed(1)}" y="${yBar(w.items).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, base - yBar(w.items)).toFixed(1)}" rx="4"/>`).join('');
  const vals = weeks.map((w, i) => `<text class="nr-val" x="${x(i).toFixed(1)}" y="${(base + 22).toFixed(1)}" text-anchor="middle">${w.items}개</text>`).join('');
  const dates = weeks.map((w, i) => `<text class="nr-date${i === sel ? ' is-sel' : ''}" x="${x(i).toFixed(1)}" y="${(base + 56).toFixed(1)}" text-anchor="middle">${md(w.start)}</text>`).join('');
  let d = ''; let pen = false;
  weeks.forEach((w, i) => { if (w.rate === null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${yRate(w.rate).toFixed(1)}`; pen = true; });
  const dots = weeks.map((w, i) => (w.rate === null ? '' : `<circle class="nr-dot${i === sel ? ' is-sel' : ''}" cx="${x(i).toFixed(1)}" cy="${yRate(w.rate).toFixed(1)}" r="${i === sel ? 7 : 5}"/>`)).join('');
  const rates = weeks.map((w, i) => (w.rate === null ? '' : `<text class="nr-rate" x="${x(i).toFixed(1)}" y="${(yRate(w.rate) - 12).toFixed(1)}" text-anchor="middle">${w.rate}%</text>`)).join('');
  return `<div class="nr-chart" role="group" aria-label="최근 8주 푼 문항과 맞힌 비율">
    <svg viewBox="0 0 ${W} ${H}" class="nr-chart__svg" aria-hidden="true">${bars}<path class="nr-line" d="${d}"/>${dots}${rates}${vals}${dates}</svg>
    <div class="nr-chart__weeks" role="group" aria-label="주 고르기">${weeks.map((w, i) => `<button type="button" data-w="${i}" aria-pressed="${i === sel}"${at({ 'aria-label': `${mdKo(w.start)} 주, 문항 ${w.items}개${w.rate === null ? '' : `, 맞힌 비율 ${w.rate}%`}` })}><span class="n-vh">${md(w.start)}</span><i aria-hidden="true"></i></button>`).join('')}</div>
    <p class="nr-chart__key n-t-body"><span class="nr-key nr-key--bar" aria-hidden="true"></span>막대는 푼 문항 수 <span class="nr-key nr-key--line" aria-hidden="true"></span>점선은 맞힌 비율</p>
  </div>`;
}

function weekLine(w, isCur) {
  if (!active(w)) return `${isCur ? '이번 주' : `${mdKo(w.start)} 주`}에는 연습 기록이 없어요.`;
  return `${isCur ? '이번 주' : `${mdKo(w.start)} 주`}: ${w.days}일 연습했고 문항 ${w.items}개를 풀었어요${w.rate === null ? '' : `. 맞힌 비율은 ${w.rate}%예요`}.`;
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

function totals(weeks) {
  const items = weeks.reduce((a, w) => a + w.items, 0); const ok = weeks.reduce((a, w) => a + w.ok, 0); const min = weeks.reduce((a, w) => a + w.minutes, 0);
  const days = weeks.reduce((a, w) => a + w.days, 0);
  return `<p class="n-t-body">지금까지 ${days}일 연습했고 문항 ${items}개를 풀었어요${items ? `. 맞힌 비율은 ${pct(ok, items)}%`: ''}${min ? `, 연습 시간은 ${min}분` : ''}이에요.</p>`;
}

function emptyHtml() {
  return `<section class="nr-first"><h2 class="n-t-card">처음이에요</h2><p class="n-t-body">연습을 하면 주마다 푼 문항과 맞힌 비율이 여기에 쌓여요.</p>${nButton({ label: '첫 연습 시작', kind: 'main', href: '#/practice/listen' })}</section>`;
}

function bodyHtml(weeks, sel) {
  const seen = weeks.filter(active).length;
  if (!seen) return emptyHtml();
  const n = weeks.length;
  const head = `<p class="nr-say n-t-body">${esc(sayOf(weeks))}</p>`;
  if (seen < 2 || !active(weeks[n - 2])) return `${head}${tiles(weeks).replace(/지난주 이맘때 기록이 없어요/g, '두 주 이상 쌓이면 비교해 드려요')}${totals(weeks)}`;
  return `${head}${tiles(weeks)}
    <section class="nr-r2__grid">
      <div class="nr-r2__chart"><h2 class="n-t-card">최근 8주</h2><div id="nr-chart">${chart(weeks, sel)}</div><p class="n-t-body nr-weekline" id="nr-weekline" aria-live="polite">${esc(weekLine(weeks[sel], sel === n - 1))}</p></div>
      <div class="nr-r2__kinds"><h2 class="n-t-card">이번 주 유형별</h2>${kindRows(weeks)}</div>
    </section>`;
}

export function render(ctx) {
  const empty = recordState(ctx) === 'empty';
  const weeks = weeksOf(empty ? { events: [], sessions: [], efforts: [] } : learnRaw());
  return `<div class="n-page nr-page nr-r2">
    ${nHead({ title: '주간 추이', back: '#/records' })}
    <div class="nr-r2__body" id="nr-body">${bodyHtml(weeks, weeks.length - 1)}</div>
  </div>`;
}

export function mount(root, ctx) {
  const empty = recordState(ctx) === 'empty';
  const weeks = weeksOf(empty ? { events: [], sessions: [], efforts: [] } : learnRaw());
  const onClick = (e) => {
    const b = e.target.closest('[data-w]'); if (!b || b.getAttribute('aria-pressed') === 'true') return;
    const i = Number(b.dataset.w); haptic('select');
    root.querySelector('#nr-chart').innerHTML = chart(weeks, i);
    root.querySelector('#nr-weekline').textContent = weekLine(weeks[i], i === weeks.length - 1);
    root.querySelector(`[data-w="${i}"]`)?.focus({ preventScroll: true });
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
