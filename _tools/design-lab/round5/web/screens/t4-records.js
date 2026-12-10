// T4 · 기록 — 주인공 큰 숫자 1개(소리 지도 선명도 35% + 원형 링) + 열린 지표 + 20자모 지도 + 내 정도 자세히
import { isExhibit } from '../exhibit.js';
import { appHeader, button, card, list, listRow, progress, icon, esc } from '../components.js';
import { PHONEMES, BAND_LABEL, MAP_STATE_LABEL, RECORD_TOOLS, OPEN_METRICS } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import {
  illustSlot, fillIllust, TOP_CONFUSED, LIP_GROUPS, SPEAK_DONE_SET, PAST_SESSIONS, CAL_MONTH,
} from './dc3-extra.js';
import { applyLearning } from '../learn-store.js';

const STATE_ICON = { familiar: 'check', practicing: 'waveform', todo: '' };
const BANDS = ['low', 'mid', 'high'];
const PITCH_LEVEL = { low: 1, mid: 2, high: 3 };

const MAP_MODES = {
  listen: { title: '듣기 소리 지도', badge: '듣기', icon: 'ear', href: '#/records/sound-map?type=listen' },
  lips: { title: '독화 입모양 지도', badge: '독화', icon: 'lips', href: '#/records/sound-map?type=lips' },
  speak: { title: '말하기 연습 지도', badge: '말하기', icon: 'mic', href: '#/records/sound-map?type=speak' },
};

export function pitchBars(band) {
  const lv = PITCH_LEVEL[band] || 1;
  return `<span class="dc3-pitch-bars" aria-hidden="true">${[1, 2, 3].map((n) => `<span class="dc3-pitch-bar${n <= lv ? ' is-on' : ''}"></span>`).join('')}</span>`;
}

export function mapLegend(mode = 'listen') {
  if (mode === 'speak') {
    const done = PHONEMES.filter((p) => SPEAK_DONE_SET.has(p.label)).length;
    const todo = PHONEMES.length - done;
    return `<div class="dc3-legend">
      <span class="dc3-legend__i is-familiar"><span class="dc3-legend__sw" aria-hidden="true">${icon('check', { size: 'xs' })}</span>연습함 <span class="num">${done}</span></span>
      <span class="dc3-legend__i is-todo"><span class="dc3-legend__sw" aria-hidden="true"></span>아직 <span class="num">${todo}</span></span>
    </div>`;
  }
  const n = (s) => PHONEMES.filter((p) => p.state === s).length;
  return `<div class="dc3-legend">${['familiar', 'practicing', 'todo'].map((s) => `<span class="dc3-legend__i is-${s}"><span class="dc3-legend__sw" aria-hidden="true">${STATE_ICON[s] ? icon(STATE_ICON[s], { size: 'xs' }) : ''}</span>${MAP_STATE_LABEL[s]} <span class="num">${n(s)}</span></span>`).join('')}</div>`;
}

export function jamoMap(mode = 'listen') {
  if (mode === 'lips') {
    return `<div class="dc3-jbands" aria-label="입 모양별 독화 지도">${LIP_GROUPS.map((g) => {
      const items = g.chars.map((c) => PHONEMES.find((p) => p.label === c)).filter(Boolean);
      return `<div class="dc3-jband">
        <h3 class="dc3-jband__t"><span>${esc(g.label)}</span></h3>
        <div class="dc3-jmap" role="list">${items.map((p) => `
          <a class="dc3-jamo is-${p.state}" role="listitem" href="#/records/sound-map?type=lips&j=${encodeURIComponent(p.label)}" data-ripple>
            <span class="dc3-jamo__c">${esc(p.label)}</span>
            <span class="dc3-jamo__m" aria-hidden="true">${STATE_ICON[p.state] ? icon(STATE_ICON[p.state], { size: 'xs' }) : ''}</span>
          </a>`).join('')}</div>
      </div>`;
    }).join('')}</div>`;
  }
  if (mode === 'speak') {
    return `<div class="dc3-jbands" aria-label="말하기 연습 지도">
      <div class="dc3-jmap is-flat" role="list">${PHONEMES.map((p) => {
        const done = SPEAK_DONE_SET.has(p.label);
        return `<a class="dc3-jamo is-${done ? 'familiar' : 'todo'}" role="listitem" href="#/records/sound-map?type=speak&j=${encodeURIComponent(p.label)}" data-ripple>
          <span class="dc3-jamo__c">${esc(p.label)}</span>
          <span class="dc3-jamo__m" aria-hidden="true">${done ? icon('check', { size: 'xs' }) : ''}</span>
        </a>`;
      }).join('')}</div>
    </div>`;
  }
  return `<div class="dc3-jbands" aria-label="소리 높이별 20자모 듣기 소리 지도">${BANDS.map((b) => {
    const items = PHONEMES.filter((p) => p.band === b);
    return `<div class="dc3-jband" data-band="${b}">
      <h3 class="dc3-jband__t">${pitchBars(b)}<span>${BAND_LABEL[b]}</span></h3>
      <div class="dc3-jmap" role="list">${items.map((p) => `
        <a class="dc3-jamo is-${p.state}" role="listitem" href="#/records/sound-map?type=listen&j=${encodeURIComponent(p.label)}" data-ripple>
          <span class="dc3-jamo__c">${esc(p.label)}</span>
          <span class="dc3-jamo__m" aria-hidden="true">${STATE_ICON[p.state] ? icon(STATE_ICON[p.state], { size: 'xs' }) : ''}</span>
        </a>`).join('')}</div>
    </div>`;
  }).join('')}</div>`;
}

function renderMapInner(mode) {
  const m = MAP_MODES[mode] || MAP_MODES.listen;
  const fam = mode === 'speak' ? PHONEMES.filter((p) => SPEAK_DONE_SET.has(p.label)).length : PHONEMES.filter((p) => p.state === 'familiar').length;
  const prac = mode === 'speak' ? 0 : PHONEMES.filter((p) => p.state === 'practicing').length;
  const todo = PHONEMES.length - fam - prac;
  const famPct = Math.round((fam / PHONEMES.length) * 100);
  const pracPct = Math.round((prac / PHONEMES.length) * 100);
  const highlightJamo = mode === 'speak'
    ? PHONEMES.filter((p) => SPEAK_DONE_SET.has(p.label)).slice(0, 6)
    : [...PHONEMES.filter((p) => p.state === 'practicing'), ...PHONEMES.filter((p) => p.state === 'familiar').slice(0, 4)];

  return `<div class="card-head dc3-map-head">
      <h2 class="card-title">${esc(m.title)}</h2>
      <a class="btn btn-head-link" href="${m.href}"><span>20자모 전체</span>${icon('caret-right', { size: 'xs' })}</a>
    </div>
    ${mapLegend(mode)}
    <p class="v4-map-bar__caption num">익숙 ${fam} · 연습 ${prac} · 남음 ${todo}</p>
    <div class="v4-map-bar" role="img" aria-label="익숙함 ${fam}개, 연습 중 ${prac}개, 아직 안 함 ${todo}개">
      <span class="v4-map-bar__seg is-familiar" style="width:${famPct}%"></span>
      ${pracPct > 0 ? `<span class="v4-map-bar__seg is-practicing" style="width:${pracPct}%"></span>` : ''}
    </div>
    <div class="v4-map-preview-chips" aria-label="주요 자모 미리보기">
      ${highlightJamo.map((p) => `<a class="v4-map-chip${p.state === 'familiar' ? ' is-familiar' : ''}" href="${m.href}&j=${encodeURIComponent(p.label)}" data-ripple>${esc(p.label)}</a>`).join('')}
    </div>`;
}

function renderCalendar() {
  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
  const cells = [];
  for (let i = 0; i < CAL_MONTH.startOffset; i++) cells.push('<span class="dc3-cal__cell is-empty" aria-hidden="true"></span>');
  for (let d = 1; d <= CAL_MONTH.daysInMonth; d++) {
    const done = CAL_MONTH.practiced.has(d);
    const today = d === CAL_MONTH.today;
    cells.push(`<span class="dc3-cal__cell num${done ? ' is-done' : ''}${today ? ' is-today' : ''}">${d}</span>`);
  }
  return `<div class="dc3-cal">
    <div class="dc3-cal__wd">${weekdays.map((w) => `<span>${w}</span>`).join('')}</div>
    <div class="dc3-cal__grid">${cells.join('')}</div>
  </div>`;
}

export function render(ctx) {
  applyLearning();
  if (ctx.query.get('empty') === '1') {
    return `<div class="page">
      ${appHeader({ title: '기록', settings: true })}
      <div class="empty dc3-empty">
        ${illustSlot('app-empty-history', 'is-lg')}
        <p class="empty__title">첫 5분 연습을 하면 내 소리 지도가 채워져요</p>
        ${button({ label: '첫 연습 시작하기', variant: 'primary', icon: 'play', href: '#/practice/listen' })}
      </div>
    </div>`;
  }

  const r = 46;
  const c = 2 * Math.PI * r;
  const off = c * (1 - OPEN_METRICS.clarity / 100);

  const hero = `<section class="v4-t4-hero" aria-label="내 열린 성장 지표" data-stagger>
    <div class="v4-t4-hero__left">
      <div class="v4-t4-ring" aria-hidden="true">
        <svg viewBox="0 0 112 112">
          <circle cx="56" cy="56" r="${r}" fill="none" stroke="#E6ECF5" stroke-width="10"/>
          <circle cx="56" cy="56" r="${r}" fill="none" stroke="var(--c-brand)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
        </svg>
        <div class="v4-t4-ring__center">
          <span class="v4-t4-ring__pct num">${OPEN_METRICS.clarity}%</span>
        </div>
      </div>
      <div>
        <span class="v4-kicker">소리 지도 선명도</span>
        <h2 class="v4-h1" style="margin-top:8px">다음 목표 ${OPEN_METRICS.clarityNext}%</h2>
        <p class="v4-t1-hero__sub">익숙해진 소리가 쌓일수록 지도가 또렷해져요</p>
      </div>
    </div>

    <div class="v4-t4-hero__substats">
      <div class="v4-t4-stat">
        <span class="v4-t4-stat__k">실전 등급</span>
        <span class="v4-t4-stat__v">${esc(OPEN_METRICS.realTier)}</span>
      </div>
      <div class="v4-t4-stat">
        <span class="v4-t4-stat__k">이번 달 목표</span>
        <span class="v4-t4-stat__v num">${OPEN_METRICS.monthDays} / ${OPEN_METRICS.monthGoal}일</span>
      </div>
      <a class="v4-t4-stat" href="#/records/trends" data-ripple>
        <span class="v4-t4-stat__k">4주 힘듦 추이</span>
        <span class="v4-t4-stat__v" style="color:var(--c-brand-ink)">4 → 3 ›</span>
      </a>
    </div>
  </section>`;

  const mapModeBtns = ['listen', 'lips', 'speak'].map((k) => {
    const m = MAP_MODES[k];
    return `<button type="button" class="dc3-map-tab" data-map-mode="${k}" data-type="${k}" aria-pressed="${k === 'listen'}" data-ripple>
      ${icon(m.icon, { size: 'sm' })}<span>${esc(m.badge)}</span>
    </button>`;
  }).join('');

  const mapSection = `<section class="card dc3-map-card" aria-label="소리·입모양·말하기 지도">
    <div class="dc3-map-tabs" role="group" aria-label="지도 유형 고르기">${mapModeBtns}</div>
    <div id="t4-map-body">${renderMapInner('listen')}</div>
  </section>`;

  const confusedCard = card({
    title: '헷갈린 짝 상위 3',
    meta: '<a class="btn btn-head-link" href="#/records/sound-map"><span>짝 지도</span>' + icon('caret-right', { size: 'xs' }) + '</a>',
    cls: 'dc3-review',
    label: '헷갈린 짝 상위 3',
    body: `<div class="dc3-confused-list">${TOP_CONFUSED.map((c) => `
      <a class="dc3-confused-row" href="${c.href}" data-ripple>
        <span class="dc3-confused-row__pair">${esc(c.pair)}</span>
        <span class="dc3-confused-row__right">
          <span class="dc3-conf-meter">
            <span class="dc3-conf-bar" aria-hidden="true"><i style="width:${c.acc}%"></i></span>
            <span class="dc3-confused-row__acc num">${c.acc}%</span>
          </span>
          <span class="dc3-confused-row__go">복습 ${icon('caret-right', { size: 'xs' })}</span>
        </span>
      </a>`).join('')}</div>
      ${button({ label: '모두 복습', variant: 'secondary', icon: 'play', href: '#/practice/review', block: true, cls: 'dc3-confused-all' })}`,
  });

  const calCard = card({
    title: `연습 달력 · ${CAL_MONTH.title}`,
    meta: `<span class="num">${CAL_MONTH.practiced.size}일 연습</span>`,
    cls: 'dc3-cal-card',
    label: '월간 연습 달력',
    body: `${progress({ value: CAL_MONTH.practiced.size, max: OPEN_METRICS.monthGoal, size: 'thin', label: '이번 달 목표' })}${renderCalendar()}`,
  });

  const pastCard = card({
    title: '지난 연습',
    meta: '<a class="btn btn-head-link" href="#/records/trends"><span>추이 보기</span>' + icon('caret-right', { size: 'xs' }) + '</a>',
    cls: 'dc3-past-card',
    label: '지난 연습 목록',
    body: `<div class="dc3-past-list">${PAST_SESSIONS.map((s) => `
      <div class="dc3-past-row">
        <div class="dc3-past-row__info">
          <span class="dc3-past-row__date num">${esc(s.date)}</span>
          <span class="dc3-type-badge is-sm" data-type="${s.typeKey}">${esc(s.type)}</span>
          <span class="dc3-past-row__cnt num">${s.count}문항</span>
        </div>
        <a class="btn btn-head-link" href="${s.href}"><span>${s.wrong > 0 ? '틀린 문항' : '다시 풀기'}</span>${icon('caret-right', { size: 'xs' })}</a>
      </div>`).join('')}</div>`,
  });

  const tools = list([
    ...RECORD_TOOLS.map((t) => listRow({ title: t.title, icon: t.icon, value: t.value, href: t.to })),
    listRow({ title: '주간·전이 추이', icon: 'chart', value: '조건별·목소리', href: '#/records/trends' }),
    listRow(isExhibit() ? { title: '놀이 최근 활동', icon: 'play-hub', value: '놀이 7종', href: '#/play' } : { title: '스토리·놀이 최근 활동', icon: 'play-hub', value: '시즌 1 · 놀이 7종', href: '#/play' }),
    listRow({ title: '내 듣기 프로필 (체크 다시)', icon: 'ear', value: '열기', href: '#/settings/profile' }),
  ], { label: '기록 도구' });

  return `<div class="page">
    ${appHeader({ title: '기록', settings: true })}
    ${hero}
    <div class="dc3-t4">
      <div class="dc3-t4__main">
        <div data-stagger>${mapSection}</div>
        <div data-stagger>${pastCard}</div>
      </div>
      <div class="dc3-t4__side">
        <div data-stagger>${confusedCard}</div>
        <div data-stagger>${calCard}</div>
        <div data-stagger>${tools}</div>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  fillIllust(root);
  const mapBody = root.querySelector('#t4-map-body');
  const btns = [...root.querySelectorAll('[data-map-mode]')];
  btns.forEach((b) => b.addEventListener('click', () => {
    const mode = b.dataset.mapMode;
    btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (mapBody) mapBody.innerHTML = renderMapInner(mode);
    haptic('select');
  }));
}
