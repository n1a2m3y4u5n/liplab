// R2 · 주간 추이 (피그마 '기록' 확정 시안 '가. 맞힌 개수와 힘든 정도를 같이')
// 주마다 맞힌 개수(파랑)와 힘든 정도(검정)를 위아래로 겹쳐 본다. 주를 누르면 그 주가 자세히 나온다.
// 상황: 보통 · 기록이 없을 때(?state=empty) · 일주일 쉬었을 때(?state=rest)
import { nHead, nButton } from '../nd.js';
import { haptic } from '../motion.js';
import { applyLearning } from '../learn-store.js';
import { EFFORT, EFFORT_SAY, recordState, isRest, weeksData, lastWeek, dateSpan, dayRow, marks } from './t4-records.js';

export const nd = true;

const has = (w) => w.count !== null;
const X = (i) => `${i * 20 + 10}%`;
const strip = (w) => dayRow(w.days.map((d) => ({ text: d.label, on: d.on, today: d.today })), 'is-week');
const daysSay = (w) => `${w.days.filter((d) => d.on).map((d) => `${d.label}요일`).join(', ') || '아직 없어요'}`;

/** 한 그림. kind: 'count' 0~10 | 'effort' 1~5 */
function plot(kind, weeks, sel, state) {
  const top = kind === 'count' ? 10 : 5; const val = (w) => w[kind]; const on = weeks.map((w, i) => [i, val(w)]).filter(([, v]) => v !== null);
  const path = on.map(([i, v], k) => `${k ? 'L' : 'M'}${i + 0.5} ${top - v}`).join('');
  const rest = kind === 'count' ? 5 : 3; const empty = state === 'empty';
  const dot = (i, v) => `<span class="nr-pt${i === sel ? ' is-sel' : ''}" style="left:${X(i)};--v:${v}"><b>${kind === 'count' ? `${v}개` : EFFORT[v - 1]}</b></span>`;
  const gap = (i) => (empty ? `<span class="nr-pt is-empty${i === sel ? ' is-sel' : ''}" style="left:${X(i)};--v:${rest}"></span>`
    : `<span class="nr-pt is-none" style="left:${X(i)};--v:${rest}"><b>${isRest(state) ? '쉼' : '아직'}</b></span>`);
  return `<div class="nr-plot is-${kind}" aria-hidden="true">
    <span class="nr-plot__now" style="left:${sel * 20}%"></span>
    <svg viewBox="0 0 5 ${top}" preserveAspectRatio="none" fill="none">${empty ? `<path class="nr-plot__dash" d="M0.5 ${top - rest}H4.5"/>` : on.length > 1 ? `${kind === 'count' ? `<path class="nr-plot__area" d="${path}L${on[on.length - 1][0] + 0.5} ${top}L${on[0][0] + 0.5} ${top}Z"/>` : ''}<path class="nr-plot__line" d="${path}"/>` : ''}</svg>
    ${weeks.map((w, i) => (val(w) === null ? gap(i) : dot(i, val(w)))).join('')}
  </div>`;
}
function chart(weeks, sel, state) {
  const empty = state === 'empty';
  return `<div class="nr-trend" id="nr-trend">
    <h3 class="nr-trend__t"><span class="n-t-body-b">맞힌 개수</span><span class="n-t-sub n-c-sub">문제 10개 중에서예요</span></h3>${plot('count', weeks, sel, state)}
    <h3 class="nr-trend__t"><span class="n-t-body-b">힘든 정도</span><span class="n-t-sub n-c-sub">연습이 끝나고 내가 골라요</span></h3>${plot('effort', weeks, sel, state)}
    <div class="nr-trend__weeks">${weeks.map((w, i) => {
    const say = empty ? '아직 기록이 없어요' : has(w) ? `10개 중 ${w.count}개${w.effort ? `, ${EFFORT[w.effort - 1]}` : ''}` : isRest(state) ? '쉬었어요' : '아직 기록이 없어요';
    return has(w) ? `<button type="button" data-w="${i}" aria-pressed="${i === sel}" aria-label="${w.name}, ${say}"><span>${w.name}</span></button>` : `<span class="${i === sel ? 'is-sel' : ''}" role="img" aria-label="${w.name}, ${say}"><span>${w.name}</span></span>`;
  }).join('')}</div>
  </div>`;
}
function detail(w, state) {
  const empty = state === 'empty';
  const go = nButton({ label: '첫 연습 5분 시작', kind: 'main', block: true, href: '#/practice/listen' });
  const days = `<div class="nr-wk__days"><h3 class="n-t-body-b"><span class="nr-phone">${empty ? '' : `${w.name}에 `}</span>${empty || !w.did ? '아직 연습하지 않았어요' : `${w.did}일 연습했어요`}</h3><div role="img" aria-label="연습한 요일: ${daysSay(w)}">${strip(w)}</div></div>`;
  const name = `<div class="nr-wk__name"><h2 class="n-t-card">${w.name}</h2><p class="n-t-sub n-c-sub">${dateSpan(w.start, w.end)}</p></div>`;
  if (empty) return `${name}${days}${go}`;
  const e = w.effort ?? 0;
  return `${name}
    <div class="nr-wk__count"><h3 class="n-t-body-b">${w.count === null ? '아직 풀지 않았어요' : `10개 중 ${w.count}개 맞혔어요`}</h3>${marks(w.count ?? 0)}</div>
    <div class="nr-wk__effort"><h3 class="n-t-body-b">${e ? EFFORT_SAY[e - 1] : '아직 고르지 않았어요'}</h3><div class="nr-steps" aria-hidden="true">${EFFORT.map((_, i) => `<i${i < e ? ' class="is-on"' : ''}></i>`).join('')}</div>${e ? `<p class="n-t-sub n-c-sub">힘든 정도 5칸 중 ${e}칸이에요</p>` : ''}</div>
    ${days}`;
}
function headline(weeks, state) {
  if (state === 'empty') return '첫 연습을 하면 여기에 점이 찍혀요';
  if (isRest(state)) return '쉬는 동안에도 그대로 있어요';
  const a = weeks.find(has); const b = weeks[lastWeek(weeks)];
  if (!a || a === b) return '이제 한 주씩 쌓여요';
  const more = b.count > a.count; const easy = a.effort && b.effort && b.effort < a.effort;
  return more && easy ? '더 많이 맞히고, 덜 힘들어졌어요' : more ? '더 많이 맞히고 있어요' : easy ? '덜 힘들어졌어요' : '꾸준히 연습하고 있어요';
}

export function render(ctx) {
  applyLearning();
  const state = recordState(ctx); const weeks = weeksData(state);
  const sel = state === 'empty' ? 0 : Math.max(0, lastWeek(weeks));
  return `<div class="n-page nr-page nr-r2" data-state="${state}">
    ${nHead({ title: '주간 추이', back: '#/records' })}
    <div class="nr-r2__body">
      <section class="nr-r2__main"><h2 class="n-t-card">${headline(weeks, state)}</h2><div id="nr-chart">${chart(weeks, sel, state)}</div></section>
      <section class="nr-wk${state === 'empty' ? ' is-empty' : ''}" id="nr-wk" aria-live="polite">${detail(weeks[sel], state)}</section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const state = recordState(ctx); const weeks = weeksData(state);
  const onClick = (e) => {
    const b = e.target.closest('[data-w]'); if (!b || b.getAttribute('aria-pressed') === 'true') return;
    const i = Number(b.dataset.w); haptic('select');
    root.querySelector('#nr-chart').innerHTML = chart(weeks, i, state);
    root.querySelector('#nr-wk').innerHTML = detail(weeks[i], state);
    root.querySelector(`[data-w="${i}"]`)?.focus({ preventScroll: true });
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
