// P9-1 · 내 상황 입력 (빈 큰 입력칸 + '저장 안 함' 표지 + 대화 길이 + 내 상황 목록)
// 사장님 12-10: '내 상황 만들기로 들어왔으면 기본 선택지들은 없어야' — 예시 칩·장소·상대 고르기를 없애고, 장소·상대는 적은 글에서 알아서 정한다.
import {
  appHeader, card, button, iconButton, heroStage, icon, toast, enhance, esc,
} from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS } from './practice-extra.js';
import {
  ensureP9CSS, P9_EXAMPLES, P9_PLACES, P9_ROLES, P9_LENGTHS,
  p9State, getPlaceMeta, getSavedSituations, removeSavedSituation, loadSituationIntoState,
} from './p9-data.js';

const PLACE_WORDS = [
  ['hospital', '의사', /병원|치과|진료|약|의원|검진|수술|스케일링|간호/],
  ['bank', '직원', /은행|대출|통장|계좌|카드|적금|송금/],
  ['school', '선생님', /학교|학부모|선생님|담임|수업|학원/],
  ['work', '면접관', /면접|입사/],
  ['work', '직원', /회사|직장|회의|상사|팀장|출근|보고/],
  ['phone', '상담원', /전화|콜센터|상담원|고객센터|예약/],
  ['store', '직원', /가게|카페|식당|주문|편의점|마트|미용실|택배/],
];
function guessPlaceRole(text) {
  for (const [place, role, re] of PLACE_WORDS) if (re.test(text)) return { place, role };
  return { place: 'store', role: '직원' };
}

function renderSavedCard(saved) {
  if (!saved.length) {
    return card({
      title: '내 상황 목록',
      titleSize: 'md',
      meta: '기기 안에만 보관',
      body: `
        <div class="p9-empty-saved">
          ${illust('app-empty-review')}
          <p class="empty__title">아직 저장한 상황이 없어요</p>
          <p class="empty__text">대화를 마치고 나면 여기에서 바로 다시 열 수 있어요.</p>
        </div>
        <div class="p9-guide-steps" aria-label="내 상황 연습 순서">
          <div class="p9-guide-step"><span class="p9-guide-num num">1</span><span>겪을 상황을 한 줄로 적어요</span></div>
          <div class="p9-guide-step"><span class="p9-guide-num num">2</span><span>상대 말과 내 대답을 미리 다듬어요</span></div>
          <div class="p9-guide-step"><span class="p9-guide-num num">3</span><span>3D 얼굴과 3단계 자막으로 미리 연습해요</span></div>
        </div>
      `,
      label: '내 상황 목록',
    });
  }

  const rows = saved.map((item) => {
    const place = getPlaceMeta(item.place);
    const turnCount = item.length === 'short' ? '4턴' : '8턴';
    return `
      <div class="p9-saved-row" data-saved-id="${esc(item.id)}">
        <button type="button" class="p9-saved-open" data-open-saved="${esc(item.id)}" data-ripple>
          <span class="row__left">
            ${icon(place.icon, { size: 'sm' })}
            <span class="p9-saved-open__title">${esc(item.title)}</span>
          </span>
          <span class="p9-saved-open__meta">
            <span>${esc(item.role)} · <span class="num">${turnCount}</span></span>
            ${icon('caret-right', { size: 'sm' })}
          </span>
        </button>
        ${iconButton({ icon: 'trash', label: `${item.title} 삭제`, attrs: { 'data-del-saved': item.id } })}
      </div>
    `;
  }).join('');

  return card({
    title: '내 상황 목록',
    titleSize: 'md',
    meta: `기기 안에만 ${saved.length}개`,
    body: `<div class="p9-saved-list">${rows}</div>`,
    label: '내 상황 목록',
  });
}

const LEVELS = [
  { id: 'auto', label: '내 수준대로' },
  { id: 'easy', label: '쉽게' },
  { id: 'normal', label: '보통' },
  { id: 'hard', label: '어렵게' },
];
const LEVEL_TEXT = {
  auto: '지난 연습에 맞춰 빠르기·소음을 정해요',
  easy: '천천히, 조용한 곳, 짧은 문장',
  normal: '보통 빠르기, 생활 소음 조금',
  hard: '빠르게, 주변 소음, 긴 문장',
};
const minutesOf = (n) => Math.max(1, Math.round(n * 0.5));

function summaryHtml() {
  const text = (p9State.prompt || '').trim();
  const g = text ? guessPlaceRole(text) : null;
  const place = g ? getPlaceMeta(g.place) : null;
  const other = (p9State.otherRole || '').trim() || (g ? g.role : '');
  const me = (p9State.myRole || '').trim();
  const lv = LEVELS.find((l) => l.id === p9State.level) || LEVELS[0];
  const row = (ic, k, v, empty) => `<div class="p9s-row"><span class="p9s-ic">${icon(ic, { size: 'sm' })}</span><span class="p9s-k">${k}</span><span class="p9s-v${v ? '' : ' is-empty'}">${esc(v || empty)}</span></div>`;
  return `
    <div class="p9s-scene">${place ? icon(place.icon, { size: 'lg' }) : icon('chat', { size: 'lg' })}<strong>${esc(text || '상황을 적으면 여기에 미리 보여요')}</strong></div>
    ${row(place ? place.icon : 'home', '장소', place ? place.label : '', '적은 글로 알아서')}
    ${row('user', '나', me, '적은 글로 알아서')}
    ${row('users', '상대', other, '적은 글로 알아서')}
    ${row('chart', '난이도', lv.label, '')}
    ${row('chat', '길이', `${p9State.turns}턴 · 약 ${minutesOf(p9State.turns)}분`, '')}
  `;
}

function renderBody(emptyOverride = false) {
  const saved = emptyOverride ? [] : getSavedSituations();
  const levelTiles = LEVELS.map((l) => `
    <button type="button" class="p9-pick-tile" data-level="${esc(l.id)}" aria-pressed="${p9State.level === l.id}" data-ripple><span>${esc(l.label)}</span></button>
  `).join('');

  const inputCard = `<section class="v4-surface" aria-label="상황 입력">
    <div class="v4-wash v4-t1-hero__top" data-type="talk">
      <div>
        <span class="v4-kicker" data-type="talk">베타 동안 무료</span>
        <h2 class="v4-h1" style="margin-top:8px">어떤 상황을 미리 연습할까요?</h2>
      </div>
    </div>
    <div class="dc3-say__inner">
      <div class="p9-input-box">
        <label class="sr-only" for="p9-prompt-input">연습할 상황 입력</label>
        <textarea id="p9-prompt-input" class="p9-textarea" placeholder="겪을 상황을 한 줄로 적어 주세요. 예: 다음 주 치과 스케일링">${esc(p9State.prompt)}</textarea>
        <span class="p9-input-badge" aria-label="입력한 내용은 서버에 저장하지 않아요">${icon('lock', { size: 'xs' })}<span>저장 안 함</span></span>
      </div>
    </div>
  </section>`;

  const detailCard = card({
    title: '자세히 정하기',
    titleSize: 'md',
    body: `
      <div class="p9d-grid">
        <label class="p9d-field"><span class="p9d-label">내 역할</span>
          <input id="p9-my-role" class="p9d-input" type="text" maxlength="20" placeholder="예: 환자, 손님, 신입 사원" value="${esc(p9State.myRole)}" /></label>
        <label class="p9d-field"><span class="p9d-label">상대 역할</span>
          <input id="p9-other-role" class="p9d-input" type="text" maxlength="20" placeholder="예: 치과 위생사, 은행 직원" value="${esc(p9State.otherRole)}" /></label>
      </div>
      <div class="p9d-block">
        <span class="p9d-label">난이도</span>
        <div class="p9-tile-grid is-four" role="group" aria-label="난이도 선택">${levelTiles}</div>
        <p class="p9d-hint" id="p9-level-text">${esc(LEVEL_TEXT[p9State.level] || '')}</p>
      </div>
      <div class="p9d-block">
        <span class="p9d-label">대화 길이 <b class="num" id="p9-turns-out">${p9State.turns}턴 · 약 ${minutesOf(p9State.turns)}분</b></span>
        <input id="p9-turns" class="p9d-range" type="range" min="2" max="12" step="1" value="${p9State.turns}" aria-label="대화 길이(턴)" />
        <div class="p9d-scale num" aria-hidden="true"><span>2</span><span>4</span><span>6</span><span>8</span><span>10</span><span>12</span></div>
      </div>
    `,
    label: '자세히 정하기',
  });

  const summaryCard = card({
    title: '이렇게 만들어져요',
    titleSize: 'md',
    body: `<div class="p9s" id="p9-summary">${summaryHtml()}</div>`,
    label: '만들어질 대화 미리 보기',
  });

  return `
    <div class="p9-setup-grid">
      <div class="p9-setup-col">
        <div data-stagger>${inputCard}</div>
        <div data-stagger>${detailCard}</div>
        <div data-stagger>${button({ label: '대화 만들기', variant: 'primary', icon: 'chat', id: 'btn-p9-create' })}</div>
      </div>
      <div class="p9-setup-col">
        <div data-stagger>${summaryCard}</div>
        <div data-stagger>${renderSavedCard(saved)}</div>
      </div>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  ensureP9CSS();
  const emptyOverride = ctx?.query?.get('empty') === '1';
  if (P9_EXAMPLES.some((ex) => ex.text === p9State.prompt.trim())) p9State.prompt = '';
  return `<div class="page">
    ${appHeader({
      title: '내 상황 만들기',
      back: '#/practice/situation',
      settings: false,
    })}
    <div id="p9-setup-slot">${renderBody(emptyOverride)}</div>
  </div>`;
}

export function mount(root, ctx) {
  const emptyOverride = ctx?.query?.get('empty') === '1';
  if (P9_EXAMPLES.some((ex) => ex.text === p9State.prompt.trim())) p9State.prompt = '';
  let cleanSlot = null;
  const slot = root.querySelector('#p9-setup-slot');

  function rerender() {
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = renderBody(emptyOverride);
    cleanSlot = enhance(slot);
    bind();
  }

  function bind() {
    const textarea = root.querySelector('#p9-prompt-input');
    const refreshSummary = () => { const el = root.querySelector('#p9-summary'); if (el) el.innerHTML = summaryHtml(); };
    textarea?.addEventListener('input', () => {
      p9State.prompt = textarea.value;
      refreshSummary();
      });

    root.querySelector('#p9-my-role')?.addEventListener('input', (e) => { p9State.myRole = e.target.value; refreshSummary(); });
    root.querySelector('#p9-other-role')?.addEventListener('input', (e) => { p9State.otherRole = e.target.value; refreshSummary(); });
    root.querySelectorAll('[data-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        p9State.level = btn.dataset.level;
        haptic('select');
        root.querySelectorAll('[data-level]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
        const t = root.querySelector('#p9-level-text'); if (t) t.textContent = LEVEL_TEXT[p9State.level] || '';
        refreshSummary();
      });
    });
    const range = root.querySelector('#p9-turns');
    range?.addEventListener('input', () => {
      p9State.turns = Number(range.value);
      p9State.length = p9State.turns <= 4 ? 'short' : 'normal';
      const o = root.querySelector('#p9-turns-out'); if (o) o.textContent = `${p9State.turns}턴 · 약 ${minutesOf(p9State.turns)}분`;
      refreshSummary();
    });

    root.querySelector('#btn-p9-create')?.addEventListener('click', () => {
      const val = (textarea?.value ?? p9State.prompt).trim();
      if (!val) {
        toast('연습할 상황을 먼저 한 줄로 적어 주세요', { icon: 'info' });
        textarea?.focus();
        return;
      }
      p9State.prompt = val;
      Object.assign(p9State, guessPlaceRole(val));
      if (p9State.otherRole.trim()) p9State.role = p9State.otherRole.trim();
      p9State.customTurns = null;
      p9State.captionStart = '';
      haptic('select');
      ctx.go('#/practice/my-situation/loading?auto=1');
    });

    root.querySelectorAll('[data-open-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.openSaved;
        const found = getSavedSituations().find((x) => x.id === id);
        if (!found) return;
        loadSituationIntoState(found);
        haptic('select');
        ctx.go('#/practice/my-situation/preview');
      });
    });

    root.querySelectorAll('[data-del-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delSaved;
        removeSavedSituation(id);
        haptic('select');
        toast('목록에서 지웠어요', { icon: 'check-circle' });
        rerender();
      });
    });
  }

  bind();
  staggerIn(root);

  return () => {
    if (cleanSlot) cleanSlot();
  };
}
