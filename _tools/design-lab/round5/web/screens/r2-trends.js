// R2 · 주간·전이 추이 — 힘듦 추이, 조건별 기록(속도·소음·목소리), 4주 다시 체크 비교, 내 목소리 변화(참고)
// 숫자는 시안 예시 값이다 (실제 기록 연동 전). 화면 위에 그렇게 밝힌다.
import { appHeader, banner, button, card, heroStage, doka, notice, segmented, icon, esc, enhance } from '../components.js';
import { NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import './dc3-extra.js';
import { applyLearning, effortWeeks, conditionGroups, getChecks, getVoice } from '../learn-store.js';

const WEEKS = [
  { w: '4주 전', v: 4 },
  { w: '3주 전', v: 4 },
  { w: '2주 전', v: 3 },
  { w: '지난주', v: 3 },
];
const EFFORT = ['매우 쉬움', '쉬움', '보통', '힘듦', '매우 힘듦'];
let curWeeks = WEEKS;
let curGroups = null; // render 때 채움

const COND_GROUPS = [
  {
    group: '말하는 속도',
    rows: [
      { name: '0.75배', ok: 11, of: 12 },
      { name: '보통', ok: 9, of: 12 },
    ],
  },
  {
    group: '주변 소리',
    rows: [
      { name: '조용한 곳', ok: 10, of: 12 },
      { name: '소음 단계', ok: 6, of: 12 },
    ],
  },
  {
    group: '기계 생성 목소리',
    rows: [
      { name: '자주 들은 목소리', ok: 10, of: 12 },
      { name: '처음 듣는 목소리', ok: 8, of: 12 },
    ],
  },
];

const RECHECK_PAIRS = [
  { label: '소리 알아차리기', first: '4/6', now: '6/6', delta: '+2' },
  { label: '낱말 구별', first: '6/10', now: '8/10', delta: '+2' },
  { label: '소음 속 숫자', first: '3/8', now: '5/8', delta: '+2' },
];

function smooth(xs, ys) {
  let d = `M${xs[0]} ${ys[0]}`;
  for (let i = 1; i < xs.length; i++) {
    const mx = Math.round((xs[i - 1] + xs[i]) / 2);
    d += ` C ${mx} ${ys[i - 1]}, ${mx} ${ys[i]}, ${xs[i]} ${ys[i]}`;
  }
  return d;
}

function effortChart() {
  const n = curWeeks.length;
  const xs = curWeeks.map((_, i) => Math.round(78 + (i * 300) / Math.max(1, n - 1)));
  const baseY = 202;
  const maxH = 136;
  const ys = curWeeks.map((x) => Math.round(baseY - (x.v / 5) * maxH));
  const linePath = smooth(xs, ys);
  const areaPath = `M${xs[0]} ${baseY} L${xs[0]} ${ys[0]} ${linePath.slice(linePath.indexOf('C'))} L${xs[n - 1]} ${baseY} Z`;
  const a = curWeeks[0].v;
  const b = curWeeks[n - 1].v;
  const sum = b < a ? `힘듦이 ${a}에서 ${b}으로 내려왔어요.` : b > a ? `힘듦이 ${a}에서 ${b}으로 올라갔어요. 천천히 해도 괜찮아요.` : `힘듦이 ${b}로 이어지고 있어요.`;
  const delta = b < a ? `${a - b}단계 편해졌어요` : b > a ? `${b - a}단계 올랐어요` : '그대로예요';
  return `<div class="vis-eff-chart" role="img" aria-label="주별 힘듦: ${curWeeks.map((x) => `${x.w} ${EFFORT[x.v - 1]}`).join(', ')}">
    <svg viewBox="0 0 450 244" fill="none">
      <defs>
        <linearGradient id="eff-bar-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--c-brand)" stop-opacity="0.95"/>
          <stop offset="100%" stop-color="var(--c-brand)" stop-opacity="0.48"/>
        </linearGradient>
        <linearGradient id="eff-area-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--c-brand)" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="var(--c-brand)" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      ${[1, 2, 3, 4, 5].map((lv) => {
        const y = Math.round(baseY - (lv / 5) * maxH);
        return `<line x1="34" y1="${y}" x2="434" y2="${y}" stroke="var(--c-line-soft)" stroke-width="1.2" stroke-dasharray="${lv === 3 ? '0' : '4 4'}"/>
          <text x="16" y="${y + 5}" font-size="15" font-weight="700" fill="var(--c-ink-2)" text-anchor="middle">${lv}</text>`;
      }).join('')}
      <path d="${areaPath}" fill="url(#eff-area-g)"/>
      ${curWeeks.map((x, i) => {
        const h = Math.round((x.v / 5) * maxH);
        const y = baseY - h;
        return `<rect x="${xs[i] - 24}" y="${y}" width="48" height="${h}" rx="12" fill="url(#eff-bar-g)"/>
          <text x="${xs[i]}" y="${y - 16}" font-size="18" font-weight="700" fill="var(--c-ink)" text-anchor="middle">${x.v}</text>
          <text x="${xs[i]}" y="${baseY + 28}" font-size="16" font-weight="600" fill="var(--c-ink-body)" text-anchor="middle">${esc(x.w)}</text>`;
      }).join('')}
      <path d="${linePath}" stroke="var(--c-brand)" stroke-width="3.2" stroke-linecap="round"/>
      ${xs.map((cx, i) => `<circle cx="${cx}" cy="${ys[i]}" r="6.5" fill="#FFFFFF" stroke="var(--c-brand)" stroke-width="3.2"/>`).join('')}
    </svg>
  </div>
  <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
    <p class="dc3-trend__sum">${sum}</p>
    <strong class="vis-eff-delta">${delta}</strong>
  </div>`;
}

function conditionList(mode) {
  return `<div class="dc3-conds">${(curGroups || COND_GROUPS).map((g) => `
    <div class="dc3-cond-group">
      <h3 class="dc3-cond-group__t">${esc(g.group)}</h3>
      <div class="dc3-tr">${g.rows.map((t) => `<div class="dc3-tr__row">
        <span class="dc3-tr__name">${esc(t.name)}</span>
        <span class="dc3-tr__bar" style="--p:${t.ok / t.of}"><span class="dc3-tr__fill"></span></span>
        <span class="dc3-tr__val num">${mode === 'pct' ? `${Math.round((t.ok / t.of) * 100)}%` : `${t.ok}/${t.of}`}</span>
      </div>`).join('')}</div>
    </div>`).join('')}</div>`;
}

const kDay = (t) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
function recheckCompare() {
  const cs = getChecks();
  let pairs = RECHECK_PAIRS;
  let d1 = '11월 12일';
  let d2 = '12월 10일';
  let empty = '';
  if (cs.length) {
    const a = cs[0];
    const b = cs[cs.length - 1];
    d1 = kDay(a.t); d2 = kDay(b.t);
    const f = (r, k, max, skipIdx) => (r.skip && r.skip[skipIdx] ? null : r[k]);
    const rows = [['소리 알아차리기', 'heard', 6, 0], ['낱말 구별', 'pairs', 3, 1], ['낱말 듣기', 'words', 3, 2], ['소음 속 숫자', 'digits', 3, 3]];
    pairs = rows.map(([label, k, max, si]) => {
      const x = f(a, k, max, si); const y = f(b, k, max, si);
      if (x == null || y == null) return null;
      const dl = y - x;
      return { label, first: `${x}/${max}`, now: `${y}/${max}`, delta: dl > 0 ? `+${dl}` : dl < 0 ? `${dl}` : '같음' };
    }).filter(Boolean);
  }
  return `<div class="dc3-recheck">
    <div class="dc3-recheck__cols">
      <div class="dc3-recheck__col">
        <p class="dc3-recheck__head">첫날 <span class="num">${d1}</span></p>
        <dl class="dc3-recheck__dl">${pairs.map((r) => `<div><dt>${esc(r.label)}</dt><dd class="num">${esc(r.first)}</dd></div>`).join('')}</dl>
      </div>
      <div class="dc3-recheck__col is-now">
        <p class="dc3-recheck__head">지금 <span class="num">${d2}</span></p>
        <dl class="dc3-recheck__dl">${pairs.map((r) => `<div><dt>${esc(r.label)}</dt><dd class="num">${esc(r.now)}<span class="vis-delta-chip">${esc(r.delta)}</span></dd></div>`).join('')}</dl>
      </div>
    </div>${empty}
  </div>`;
}

function pitchSvg(kind, real) {
  const path = real?.path || (kind === 'first'
    ? 'M8 46 Q 42 42, 74 44 T 140 38 T 208 42'
    : 'M8 48 Q 42 20, 74 34 T 140 18 T 208 30');
  const area = real?.path ? 'M0 0' : `${path} L 208 58 L 8 58 Z`;
  const gid = `vp-${kind}`;
  const endY = real?.path ? real.endY : (kind === 'first' ? 42 : 30);
  return `<svg class="dc3-voice__svg" viewBox="0 0 216 64" aria-hidden="true">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${kind === 'now' ? 'var(--c-brand)' : 'var(--c-ink-2)'}" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="${kind === 'now' ? 'var(--c-brand)' : 'var(--c-ink-2)'}" stop-opacity="0.01"/>
      </linearGradient>
    </defs>
    <line x1="8" y1="32" x2="208" y2="32" class="dc3-voice__base"/>
    <path d="${area}" fill="url(#${gid})"/>
    <path d="${path}" class="dc3-voice__line${kind === 'now' ? ' is-now' : ''}"/>
    <circle cx="208" cy="${endY}" r="4.5" fill="${kind === 'now' ? 'var(--c-brand)' : 'var(--c-ink-2)'}"/>
    <line x1="8" y1="8" x2="8" y2="56" class="dc3-voice__cursor"/>
  </svg>`;
}

function voiceCompare() {
  const v = getVoice();
  const first = v?.first;
  const last = v?.last;
  const sps = (x, dflt) => `초당 ${x?.sps ?? dflt}음절`;
  const note = '';
  return `<div class="dc3-voice">
    <div class="dc3-voice__grid">
      <div class="dc3-voice__box" data-voice="first">
        <div class="dc3-voice__top">
          <span class="dc3-voice__when">첫 녹음${first ? ` · ${kDay(first.t)}` : ''}</span>
          <span class="dc3-voice__speed num">${first ? (first.sps ? sps(first) : '') : '초당 3.2음절'}</span>
        </div>
        ${pitchSvg('first', first)}
        <button type="button" class="btn btn-chip is-line dc3-voice__play" data-vplay="first" aria-label="첫 녹음 높낮이 움직임 보기">
          ${icon('play-fill', { size: 'xs' })}<span>움직임 보기</span>
        </button>
      </div>
      <div class="dc3-voice__box is-now" data-voice="now">
        <div class="dc3-voice__top">
          <span class="dc3-voice__when">${last ? `가장 최근 · ${kDay(last.t)}` : '오늘 녹음'}</span>
          <span class="dc3-voice__speed num">${last ? (last.sps ? sps(last) : '') : '초당 3.8음절'}</span>
        </div>
        ${pitchSvg('now', last)}
        <button type="button" class="btn btn-chip is-line dc3-voice__play" data-vplay="now" aria-label="오늘 녹음 높낮이 움직임 보기">
          ${icon('play-fill', { size: 'xs' })}<span>움직임 보기</span>
        </button>
      </div>
    </div>
    ${note}
    <p class="dc3-recheck__notice">${icon('lock', { size: 'xs' })} 기기 안에서만 처리해요.</p>
  </div>`;
}

export function render() {
  applyLearning();
  curWeeks = effortWeeks(WEEKS).weeks;
  curGroups = conditionGroups(COND_GROUPS).groups;
  const wa = curWeeks[0].v;
  const wb = curWeeks[curWeeks.length - 1].v;
  const heroT = wb < wa ? `듣기 힘듦이 ${wa}에서 ${wb}으로 내려왔어요` : wb > wa ? `듣기 힘듦이 ${wa}에서 ${wb}으로 올라갔어요` : `듣기 힘듦이 ${wb}로 이어지고 있어요`;
  const lastWk = curWeeks[curWeeks.length - 1];
  const cks = getChecks();
  const eff = effortWeeks(WEEKS);
  const cond = conditionGroups(COND_GROUPS);
  const realAll = eff.real && cond.real && cks.length > 0 && !!getVoice();
  const realAny = eff.real || cond.real || cks.length > 0 || !!getVoice();
  const sampleNote = realAll ? '' : `<p class="demo-note">${realAny ? '일부 값은 아직 예시예요. 연습하고 체크하면 내 값으로 바뀌어요.' : '시안 예시 값이에요. 연습 기록이 쌓이면 내 값으로 바뀌어요.'}</p>`;
  const recheckStat = cks.length ? `${cks.length}번 체크` : '체크 전';
  return `<div class="page">
    ${appHeader({ title: '주간·전이 추이', back: '#/records', settings: false })}
    <section class="v4-t4-hero" aria-label="최근 4주 변화 요약" data-stagger>
      <div>
        <span class="v4-kicker">최근 4주 변화</span>
        <h2 class="v4-h1" style="margin-top:8px">${heroT}</h2>
        <p class="v4-t1-hero__sub">연습이 끝날 때 매긴 ‘오늘은 어땠나요’ 값으로 그려요</p>
      </div>
      <div class="v4-t4-hero__substats">
        <div class="v4-t4-stat"><span class="v4-t4-stat__k">${esc(curWeeks[0].w)}</span><span class="v4-t4-stat__v num">${wa} · ${EFFORT[wa - 1]}</span></div>
        <div class="v4-t4-stat" style="background:var(--c-brand-tint)"><span class="v4-t4-stat__k">${esc(lastWk.w)}</span><span class="v4-t4-stat__v num" style="color:var(--c-brand-ink)">${wb} · ${EFFORT[wb - 1]}</span></div>
        <div class="v4-t4-stat"><span class="v4-t4-stat__k">소리 체크</span><span class="v4-t4-stat__v num" style="color:var(--c-ok-ink);white-space:nowrap">${recheckStat}</span></div>
      </div>
    </section>
    <div class="dc3-r2">
      <div data-stagger>${card({
        title: '힘듦 추이',
        meta: `최근 ${curWeeks.length}주`,
        cls: 'dc3-trend',
        label: '주별 힘듦 추이',
        body: effortChart(),
      })}</div>
      <div data-stagger>${card({
        title: '조건별 기록',
        meta: '<span id="r2-seg"></span>',
        cls: 'dc3-trend',
        label: '속도·소음·목소리 조건별 기록',
        body: `<div id="r2-tr">${conditionList('n')}</div>`,
      })}</div>
      <div data-stagger>${card({
        title: '4주 다시 체크 비교',
        meta: `<a class="btn btn-head-link" href="#/settings/profile"><span>다시 체크</span>${icon('caret-right', { size: 'xs' })}</a>`,
        cls: 'dc3-trend',
        label: '4주 다시 체크 첫날과 지금 비교',
        body: recheckCompare(),
      })}</div>
      <div data-stagger>${card({
        title: '내 목소리 변화',
        meta: '참고',
        cls: 'dc3-trend',
        label: '내 목소리 변화 참고',
        body: voiceCompare(),
      })}</div>
    </div>
    ${sampleNote}
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  const host = root.querySelector('#r2-seg');
  host.innerHTML = segmented({
    label: '표시 방식',
    value: 'n',
    options: [{ value: 'n', label: '문항' }, { value: 'pct', label: '퍼센트' }],
  });
  enhance(host);
  host.querySelector('[data-seg]').addEventListener('seg:change', (e) => {
    root.querySelector('#r2-tr').innerHTML = conditionList(e.detail.value);
  });

  const timers = new Set();
  root.querySelectorAll('[data-vplay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const box = btn.closest('.dc3-voice__box');
      if (!box) return;
      box.classList.remove('is-playing');
      void box.offsetWidth;
      box.classList.add('is-playing');
      haptic('select');
      const t = setTimeout(() => {
        box.classList.remove('is-playing');
        timers.delete(t);
      }, 1200);
      timers.add(t);
    });
  });

  return () => {
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
  };
}
