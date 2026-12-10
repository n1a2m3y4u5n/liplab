// T4 · 기록 (1층 탭) — 네 유형 진척, 연습 달력, 듣기/독화/말하기 지도, 헷갈린 짝 상위 3, 지난 연습, 모음·보고서
import { appHeader, banner, button, card, list, listRow, metric, progress, heroStage, notice, icon, esc } from '../components.js';
import { USER, PHONEMES, BAND_LABEL, MAP_STATE_LABEL, NOTICE, RECORD_TOOLS } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import {
  illustSlot, fillIllust, TYPE_PROGRESS, TOP_CONFUSED, LIP_GROUPS, SPEAK_DONE_SET, PAST_SESSIONS, CAL_MONTH,
} from './dc3-extra.js';

const STATE_ICON = { familiar: 'check', practicing: 'waveform', todo: '' };
const BANDS = ['low', 'mid', 'high'];
const PITCH_LEVEL = { low: 1, mid: 2, high: 3 };

const MAP_MODES = {
  listen: {
    title: '듣기 소리 지도',
    badge: '듣기',
    icon: 'ear',
    lead: '귀로 구별한 소리 20개',
    href: '#/records/sound-map?type=listen',
  },
  lips: {
    title: '독화 입모양 지도',
    badge: '독화',
    icon: 'lips',
    lead: '입 모양으로 구별한 소리 20개',
    href: '#/records/sound-map?type=lips',
  },
  speak: {
    title: '말하기 연습 지도',
    badge: '말하기',
    icon: 'mic',
    lead: '발음 연습한 소리 20개 (참고)',
    href: '#/records/sound-map?type=speak',
  },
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
        <div class="dc3-jmap" role="list" aria-label="${esc(g.label)}">${items.map((p) => `
          <a class="dc3-jamo is-${p.state}" role="listitem" href="#/records/sound-map?type=lips&j=${encodeURIComponent(p.label)}" aria-label="${esc(p.label)} ${esc(g.label)} ${MAP_STATE_LABEL[p.state]}" data-ripple>
            <span class="dc3-jamo__c">${esc(p.label)}</span>
            <span class="dc3-jamo__m" aria-hidden="true">${STATE_ICON[p.state] ? icon(STATE_ICON[p.state], { size: 'xs' }) : ''}</span>
          </a>`).join('')}</div>
      </div>`;
    }).join('')}</div>`;
  }

  if (mode === 'speak') {
    return `<div class="dc3-jbands" aria-label="말하기 연습 지도">
      <div class="dc3-jmap is-flat" role="list" aria-label="발음 연습한 자모">${PHONEMES.map((p) => {
        const done = SPEAK_DONE_SET.has(p.label);
        const st = done ? 'familiar' : 'todo';
        return `<a class="dc3-jamo is-${st}" role="listitem" href="#/records/sound-map?type=speak&j=${encodeURIComponent(p.label)}" aria-label="${esc(p.label)} ${done ? '연습함' : '아직'}" data-ripple>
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
      <div class="dc3-jmap" role="list" aria-label="${BAND_LABEL[b]} 자모">${items.map((p) => `
        <a class="dc3-jamo is-${p.state}" role="listitem" href="#/records/sound-map?type=listen&j=${encodeURIComponent(p.label)}" aria-label="${esc(p.label)} ${BAND_LABEL[b]} ${MAP_STATE_LABEL[p.state]}" data-ripple>
          <span class="dc3-jamo__c">${esc(p.label)}</span>
          <span class="dc3-jamo__m" aria-hidden="true">${STATE_ICON[p.state] ? icon(STATE_ICON[p.state], { size: 'xs' }) : ''}</span>
        </a>`).join('')}</div>
    </div>`;
  }).join('')}</div>`;
}

function renderMapInner(mode) {
  const m = MAP_MODES[mode] || MAP_MODES.listen;
  return `<div class="card-head dc3-map-head">
      <h2 class="card-title">${esc(m.title)}</h2>
      <a class="btn btn-head-link" href="${m.href}"><span>자세히</span>${icon('caret-right', { size: 'xs' })}</a>
    </div>
    <p class="dc3-map-lead">${esc(m.lead)}</p>
    ${mapLegend(mode)}
    ${jamoMap(mode)}`;
}

function renderCalendar() {
  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
  const cells = [];
  for (let i = 0; i < CAL_MONTH.startOffset; i++) {
    cells.push('<span class="dc3-cal__cell is-empty" aria-hidden="true"></span>');
  }
  for (let d = 1; d <= CAL_MONTH.daysInMonth; d++) {
    const done = CAL_MONTH.practiced.has(d);
    const today = d === CAL_MONTH.today;
    const cls = `dc3-cal__cell num${done ? ' is-done' : ''}${today ? ' is-today' : ''}`;
    cells.push(`<span class="${cls}" aria-label="12월 ${d}일${done ? ' 연습함' : ''}">${d}</span>`);
  }
  return `<div class="dc3-cal">
    <div class="dc3-cal__wd">${weekdays.map((w) => `<span>${w}</span>`).join('')}</div>
    <div class="dc3-cal__grid">${cells.join('')}</div>
  </div>`;
}

export function render(ctx) {
  const empty = ctx.query.get('empty') === '1';
  if (empty) {
    return `<div class="page">
      ${appHeader({ title: '기록', settings: true })}
      <div class="empty dc3-empty">
        ${illustSlot('app-empty-history', 'is-lg')}
        <p class="empty__title">첫 5분 연습을 하면 내 소리 지도가 채워져요</p>
        <p class="empty__text">연습하는 만큼 익숙해진 소리가 여기에 쌓여요.</p>
        ${button({ label: '첫 연습 시작하기', variant: 'primary', icon: 'play', href: '#/practice/listen' })}
      </div>
    </div>`;
  }

  const kpi = `<section class="t4-hero-kpi vis-stacked" aria-label="이번 주 요약" data-stagger>
    <div class="t4-kpi-grid">
      <div class="t4-kpi-tile">
        <span class="t4-kpi-tile__lbl">${icon('calendar', { size: 'sm' })}<span>연습한 날</span></span>
        ${metric({ num: USER.weekDays, unit: '일', lg: true })}
      </div>
      <div class="t4-kpi-tile">
        <span class="t4-kpi-tile__lbl">${icon('clock', { size: 'sm' })}<span>연습 시간</span></span>
        ${metric({ num: USER.weekMinutes, unit: '분', lg: true })}
      </div>
      <a class="t4-kpi-tile is-highlight is-link" href="#/records/sound-map" aria-label="익숙해진 소리 ${USER.familiar}개, 소리 지도 자세히 보기" data-ripple>
        <span class="t4-kpi-tile__lbl">${icon('waveform', { size: 'sm' })}<span>익숙해진 소리</span>${icon('caret-right', { size: 'xs' })}</span>
        ${metric({ num: USER.familiar, unit: '/ 20', lg: true })}
        ${progress({ value: USER.familiar, max: 20, size: 'thin', label: '익숙해진 소리 진행률' })}
      </a>
    </div>
    ${heroStage({
      type: 'brand',
      illust: 'app-welcome',
      kicker: '이번 주 연습 기록',
      title: '소리 지도가 채워지고 있어요',
      meta: `${USER.familiar}/20 익숙함`,
      compact: true,
    })}
  </section>`;

  const typeTiles = `<section class="dc3-t4-types" aria-label="네 유형 진척" data-stagger>
    ${TYPE_PROGRESS.map((t) => `<a class="dc3-tprog" data-type="${t.key}" href="${t.href}" data-ripple>
      <div class="dc3-tprog__top">
        <span class="dc3-tprog__name">${icon(t.icon, { size: 'sm' })}<span>${esc(t.name)}</span></span>
        <span class="dc3-tprog__val num">${t.done}/${t.total}${esc(t.unit)} ${icon('caret-right', { size: 'xs' })}</span>
      </div>
      ${progress({ value: t.done, max: t.total, size: 'thin', label: `${t.name} ${t.done}/${t.total}${t.unit}` })}
    </a>`).join('')}
  </section>`;

  const mapModeBtns = ['listen', 'lips', 'speak'].map((k) => {
    const m = MAP_MODES[k];
    const on = k === 'listen';
    return `<button type="button" class="dc3-map-tab" data-map-mode="${k}" data-type="${k}" aria-pressed="${on}" data-ripple>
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
    body: `<div style="margin-top:8px">${progress({ value: CAL_MONTH.practiced.size, max: 15, size: 'thin', label: '이번 달 연습 현황' })}</div>${renderCalendar()}`,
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
        <a class="btn btn-head-link" href="${s.href}"><span>${s.wrong > 0 ? '틀린 문항 다시' : '다시 풀기'}</span>${icon('caret-right', { size: 'xs' })}</a>
      </div>`).join('')}</div>`,
  });

  const tools = list([
    ...RECORD_TOOLS.map((t) => listRow({ title: t.title, icon: t.icon, value: t.value, href: t.to })),
    listRow({ title: '주간·전이 추이', icon: 'chart', value: '조건별·목소리', href: '#/records/trends' }),
  ], { label: '기록 도구' });

  return `<div class="page">
    ${appHeader({ title: '기록', settings: true })}
    ${kpi}
    ${typeTiles}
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
    <p class="demo-note">시안 예시 값이에요. 연습 기록이 쌓이면 내 값으로 바뀌어요.</p>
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
