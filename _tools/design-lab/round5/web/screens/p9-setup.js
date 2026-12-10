// P9-1 · 내 상황 만들기 = 설정 + 대화 미리보기 한 화면(12-10 FX5: PC 2단 왼쪽 설정·오른쪽 미리보기 / 휴대폰은 미리보기 접기)
// (옛 P9-3 미리보기 합침) 입력 (빈 큰 입력칸 + '저장 안 함' 표지 + 대화 길이 + 내 상황 목록)
// 사장님 12-10: '내 상황 만들기로 들어왔으면 기본 선택지들은 없어야' — 예시 칩·장소·상대 고르기를 없애고, 장소·상대는 적은 글에서 알아서 정한다.
import {
  appHeader, card, button, iconButton, heroStage, icon, toast, enhance, esc,
} from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS } from './practice-extra.js';
import {
  ensureP9CSS, P9_EXAMPLES, P9_PLACES, P9_ROLES, P9_LENGTHS, P9_MODES,
  p9State, getPlaceMeta, getSavedSituations, removeSavedSituation, loadSituationIntoState,
  getActiveTurns, toggleHardWord, guessPlaceRole, generateDialogue, isGenerated,
} from './p9-data.js';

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

function renderTextHighlight(text, hardWords = []) {
  if (!hardWords.length) return esc(text);
  let html = esc(text);
  hardWords.forEach((word) => {
    const escapedWord = esc(word);
    if (!html.includes(escapedWord)) return;
    html = html.replace(escapedWord, `<mark class="p9-hard-mark">${escapedWord}</mark>`);
  });
  return html;
}

function renderHardWordChips(hardWords = []) {
  if (!hardWords.length) return '';
  return `<div class="p9-hard-chips" aria-label="어려운 낱말 담기">${hardWords.map((word) => {
    const saved = p9State.bookmarked.has(word);
    return `<button type="button" class="p9-hard-word${saved ? ' is-saved' : ''}" data-hard-word="${esc(word)}" aria-pressed="${saved}" data-ripple>
      ${icon(saved ? 'check' : 'plus', { size: 'xs' })}<span>${esc(word)}</span>
    </button>`;
  }).join('')}</div>`;
}

function renderMadeCard() {
  const turns = getActiveTurns();
  const bubblesHtml = turns.map((t, idx) => {
    const isOther = t.speaker === 'other';
    const who = isOther ? `${p9State.role || t.speakerName} · ${t.stage}` : `나 · ${idx + 1}/${turns.length}`;
    return `
      <div class="p9-bubble ${isOther ? 'is-other' : 'is-me'}">
        <div class="p9-bubble__top">
          <span class="p9-bubble__who">${esc(who)}</span>
          <button type="button" class="p9-swap-btn" data-swap-turn="${esc(t.id)}" aria-label="${idx + 1}번째 말 바꾸기" data-ripple>
            ${icon('replay', { size: 'xs' })}
            <span>바꾸기</span>
          </button>
        </div>
        <p class="p9-bubble__text">${renderTextHighlight(t.text, t.hardWords)}</p>
        ${renderHardWordChips(t.hardWords)}
      </div>`;
  }).join('');
  const modeTiles = P9_MODES.map((m) => `
    <button type="button" class="p9-mode-tile" data-type="${esc(m.type)}" data-mode="${esc(m.id)}" aria-pressed="${p9State.mode === m.id}" data-ripple>
      <span class="p9-mode-tile__ico" aria-hidden="true">${icon(m.icon, { size: 'md', fill: p9State.mode === m.id })}</span>
      <span class="p9-mode-tile__label">${esc(m.label)}</span>
    </button>`).join('');
  const savedCount = p9State.bookmarked.size;
  return `<details class="card p9m" id="p9-made" open>
    <summary class="p9m__sum">
      <span class="p9m__title">대화 미리 보기</span>
      <span class="p9m__meta"><span class="num">${turns.length}턴</span>${icon('caret-down', { size: 'sm' })}</span>
    </summary>
    ${p9State.genNote ? `<p class="p9-gen-note" role="status">${icon('info', { size: 'sm' })}<span>${esc(p9State.genNote)}</span></p>` : ''}
    ${isGenerated() ? `<p class="p9-gen-note is-ok">${icon('check-circle', { size: 'sm' })}<span>적은 상황으로 새로 만든 대화예요. 기계가 쓴 글이라 어색한 말은 ‘바꾸기’로 바꿔 보세요.</span></p>` : ''}
    <div class="p9-bubbles" aria-label="미리 보기 대화">${bubblesHtml}</div>
    ${savedCount > 0 ? `<a class="btn btn-head-link" href="#/records/hard-words"><span>담은 말 <strong class="num">${savedCount}</strong>개</span>${icon('caret-right', { size: 'xs' })}</a>` : ''}
    <div class="p9m__modes">
      <span class="p9d-label">연습 방식</span>
      <div class="p9-mode-grid" role="group" aria-label="연습 방식 선택">${modeTiles}</div>
    </div>
  </details>`;
}

function renderBody(emptyOverride = false, made = false) {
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
        <div class="p9-setup-actions" data-stagger>
          ${made
            ? `${button({ label: '대화 연습 시작', variant: 'primary', icon: 'play', href: '#/practice/my-situation/play', id: 'btn-p9-start-play', block: true })}
               ${button({ label: '대화 다시 만들기', variant: 'secondary', icon: 'replay', id: 'btn-p9-create', block: true })}`
            : button({ label: '대화 만들기', variant: 'primary', icon: 'chat', id: 'btn-p9-create', block: true })}
        </div>
      </div>
      <div class="p9-setup-col">
        ${made
          ? `<div data-stagger>${renderMadeCard()}</div>`
          : `<div data-stagger>${summaryCard}</div>
        <div data-stagger>${renderSavedCard(saved)}</div>`}
      </div>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  ensureP9CSS();
  const emptyOverride = ctx?.query?.get('empty') === '1';
  const made = ctx?.query?.get('made') === '1';
  if (!made && P9_EXAMPLES.some((ex) => ex.text === p9State.prompt.trim())) p9State.prompt = '';
  return `<div class="page">
    ${appHeader({
      title: '내 상황 만들기',
      back: '#/practice/situation',
      settings: false,
    })}
    <div id="p9-setup-slot">${renderBody(emptyOverride, made)}</div>
  </div>`;
}

export function mount(root, ctx) {
  const emptyOverride = ctx?.query?.get('empty') === '1';
  const made = ctx?.query?.get('made') === '1';
  if (!made && P9_EXAMPLES.some((ex) => ex.text === p9State.prompt.trim())) p9State.prompt = '';
  const wide = window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)');
  let madeOpen = wide.matches;
  let cleanSlot = null;
  const slot = root.querySelector('#p9-setup-slot');

  function rerender() {
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = renderBody(emptyOverride, made);
    cleanSlot = enhance(slot);
    bind();
  }

  function bind() {
    const det = root.querySelector('#p9-made');
    if (det) {
      det.open = wide.matches || madeOpen;
      det.querySelector('.p9m__sum')?.addEventListener('click', (e) => {
        if (wide.matches) { e.preventDefault(); return; }   // PC는 늘 펼침
        madeOpen = !det.open;
      });
    }
    root.querySelectorAll('[data-swap-turn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.swapTurn;
        p9State.swapped[id] = !p9State.swapped[id];
        haptic('select');
        toast('비슷한 표현으로 바꿨어요', { icon: 'replay', duration: 1800 });
        rerender();
      });
    });
    root.querySelectorAll('[data-hard-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const word = btn.dataset.hardWord;
        const added = toggleHardWord(word, p9State.prompt || '내 상황 대화');
        haptic('select');
        toast(
          added ? `‘${word}’을 어려웠던 말 모음에 담았어요` : `‘${word}’을 모음에서 뺐어요`,
          { icon: added ? 'check-circle' : 'info', duration: 1900 },
        );
        rerender();
      });
    });
    root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        p9State.mode = btn.dataset.mode;
        haptic('select');
        rerender();
      });
    });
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
      p9State.swapped = {};
      p9State.captionStart = '';
      generateDialogue();   // 서버에서 실제 대화를 만든다(로딩 화면이 끝날 때까지 기다려요)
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
        ctx.go('#/practice/my-situation?made=1');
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
