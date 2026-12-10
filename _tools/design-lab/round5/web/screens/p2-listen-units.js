// P2 · 듣기 단원 상세 (L0~L7 대조 목록 · 조건 직접 선택)
import {
  appHeader, card, button, chipButton, segmented, speedButtons, getSavedSpeed, notice, icon, enhance, esc,
} from '../components.js';
import { LISTEN_UNITS, NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { ensurePracticeCSS, startWithWaterLoading, UNIT_CONTRASTS } from './practice-extra.js';
import { prefs } from './dc1-extra.js';

const NOISE_OPTS = [
  { value: 'quiet', label: '조용한 곳' },
  { value: 'noise', label: '생활 소음' },
];
const SHORT_TITLE = {
  L0: '생활', L1: '모양', L2: '모음', L3: '자음',
  L4: '낱말', L5: '문장', L6: '실생활', L7: '숫자',
};
const BAND_SHORT = { high: '높음', mid: '중간', low: '낮음' };

function groupByStep(items) {
  const map = new Map();
  items.forEach((it) => {
    const list = map.get(it.step) ?? [];
    list.push(it);
    map.set(it.step, list);
  });
  return [...map.entries()];
}

function renderUnitBody(unitId, speed, noise) {
  const unit = LISTEN_UNITS.find((u) => u.id === unitId) ?? LISTEN_UNITS[3];
  const items = UNIT_CONTRASTS[unit.id] ?? UNIT_CONTRASTS.L3;
  const groups = groupByStep(items);

  const condBody = `
    <div class="prac-card-body">
      <p class="t-body">${esc(unit.summary)}</p>
      <div class="p2-cond-group">
        <span class="p2-cond-label">재생 속도</span>
        ${speedButtons({ value: speed, label: '재생 속도 선택', block: true, id: 'p2-speed' })}
      </div>
      <div class="p2-cond-group">
        <span class="p2-cond-label">듣기 환경</span>
        ${segmented({ options: NOISE_OPTS, value: noise, label: '듣기 환경 선택', block: true, id: 'p2-noise' })}
      </div>
      ${button({ label: `${unit.title} 연습 시작`, variant: 'primary', id: 'btn-p2-start' })}
    </div>
  `;

  const groupsHtml = groups.map(([stepName, list]) => `
    <div class="p2-contrast-group">
      <h3 class="p2-contrast-head">${esc(stepName)}</h3>
      ${list.map((c) => `
        <a class="prac-step-row${c.current ? ' is-current' : c.done ? ' is-done' : ''}" href="#/practice/listen?unit=${encodeURIComponent(unit.id)}&speed=${encodeURIComponent(speed)}&noise=${encodeURIComponent(noise)}" data-ripple>
          <span class="row__left">
            <span class="p2-band-tag is-${esc(c.band)}">${esc(BAND_SHORT[c.band] || '중간')}</span>
            <span class="prac-step-row__title">${esc(c.set.join(' / '))}</span>
          </span>
          <span class="prac-step-row__right">
            <span class="prac-step-row__ex">${esc(c.examples.join(' · '))}</span>
            <span class="prac-step-row__act">${c.done ? '다시 하기' : c.current ? '추천' : '연습'}</span>
            ${icon('caret-right', { size: 'sm', cls: 'prac-step-row__chev' })}
          </span>
        </a>
      `).join('')}
    </div>
  `).join('');

  const listBody = `
    <div class="p2-legend" aria-label="소리 높이 범례">
      <span class="p2-legend__item"><span class="p2-band-tag is-high">높음</span>높은 소리</span>
      <span class="p2-legend__item"><span class="p2-band-tag is-mid">중간</span>중간 소리</span>
      <span class="p2-legend__item"><span class="p2-band-tag is-low">낮음</span>낮은 소리</span>
    </div>
    <div>${groupsHtml}</div>
  `;

  return `
    <div class="p2-grid">
      <div data-stagger>
        ${card({ title: `${unit.id} · ${unit.title}`, meta: unit.stage, body: condBody, label: '선택한 단계 조건' })}
      </div>
      <div data-stagger>
        ${card({ title: '대조 목록', titleSize: 'md', meta: `${items.length}개 묶음`, body: listBody, label: '단계 대조 목록' })}
      </div>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  const req = ctx.query.get('unit');
  const unitId = LISTEN_UNITS.some((u) => u.id === req) ? req : 'L3';

  const strip = LISTEN_UNITS.map((u) => `
    <button type="button" class="p2-unit-btn" data-unit="${esc(u.id)}" aria-pressed="${u.id === unitId}">
      <span class="p2-unit-btn__code num">${esc(u.id)}</span>
      <span class="only-mobile">${esc(SHORT_TITLE[u.id] || u.title)}</span>
      <span class="only-pc">${esc(u.title)}</span>
    </button>
  `).join('');

  const initSpeed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  return `<div class="page">
    ${appHeader({
      title: '듣기 단계 상세',
      back: '#/practice',
      settings: false,
    })}

    <div class="p2-unit-strip" role="group" aria-label="듣기 단계 고르기" data-stagger>
      ${strip}
    </div>

    <div id="p2-slot">${renderUnitBody(unitId, initSpeed, 'quiet')}</div>
  </div>`;
}

export function mount(root, ctx) {
  let unitId = LISTEN_UNITS.some((u) => u.id === ctx.query.get('unit')) ? ctx.query.get('unit') : 'L3';
  let speed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  let noise = 'quiet';
  let cleanSlot = null;

  const slot = root.querySelector('#p2-slot');
  const unitBtns = [...root.querySelectorAll('.p2-unit-btn')];

  const bindSlot = () => {
    root.querySelector('#p2-speed')?.addEventListener('speed:change', (e) => {
      speed = e.detail.value;
      haptic('select');
    });
    root.querySelector('#p2-noise')?.addEventListener('seg:change', (e) => {
      noise = e.detail.value;
      haptic('select');
    });
    root.querySelector('#btn-p2-start')?.addEventListener('click', () => {
      startWithWaterLoading(ctx, `#/practice/listen?unit=${encodeURIComponent(unitId)}&speed=${encodeURIComponent(speed)}&noise=${encodeURIComponent(noise)}`);
    });
  };

  unitBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.unit;
      if (!next || next === unitId) return;
      unitId = next;
      haptic('select');
      unitBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      if (cleanSlot) { cleanSlot(); cleanSlot = null; }
      slot.innerHTML = renderUnitBody(unitId, speed, noise);
      cleanSlot = enhance(slot);
      bindSlot();
      staggerIn(slot);
    });
  });

  bindSlot();
  staggerIn(root);

  return () => {
    if (cleanSlot) cleanSlot();
  };
}
