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

function renderBody(emptyOverride = false) {
  const saved = emptyOverride ? [] : getSavedSituations();

  const lenTiles = P9_LENGTHS.map((l) => `
    <button type="button" class="p9-pick-tile" data-len="${esc(l.id)}" aria-pressed="${p9State.length === l.id}" data-ripple>
      <span>${esc(l.label)}</span>
      <span class="p9-pick-tile__meta num">${esc(l.meta)}</span>
    </button>
  `).join('');

  const inputCard = `<section class="v4-surface" aria-label="상황 입력">
    <div class="v4-wash v4-t1-hero__top" data-type="talk">
      <div>
        <span class="v4-kicker" data-type="talk">내 상황 맞춤 대화</span>
        <h2 class="v4-h1" style="margin-top:8px">어떤 상황을 미리 연습할까요?</h2>
      </div>
    </div>
    <div class="dc3-say__inner">
      <div class="p9-input-box">
        <label class="sr-only" for="p9-prompt-input">연습할 상황 입력</label>
        <textarea id="p9-prompt-input" class="p9-textarea" placeholder="겪을 상황을 한 줄로 적어 주세요. 예: 다음 주 치과 스케일링">${esc(p9State.prompt)}</textarea>
        <span class="p9-input-badge" aria-label="입력한 내용은 서버에 저장하지 않아요">
          ${icon('lock', { size: 'xs' })}
          <span>저장 안 함</span>
        </span>
      </div>
    </div>
  </section>`;

  const lengthCard = card({
    title: '대화 길이',
    titleSize: 'md',
    body: `<div class="p9-tile-grid is-two" role="group" aria-label="대화 길이 선택">${lenTiles}</div>`,
    label: '대화 길이',
  });

  return `
    <div class="p9-setup-grid">
      <div class="p9-setup-col">
        <div data-stagger>${inputCard}</div>
        <div data-stagger>${lengthCard}</div>
        <div data-stagger>
          ${button({ label: '대화 만들기', variant: 'primary', icon: 'chat', id: 'btn-p9-create' })}
        </div>
      </div>
      <div class="p9-setup-col">
        <div class="p9-grow" data-stagger>${renderSavedCard(saved)}</div>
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
      actions: '<span class="p9-beta-badge">베타 동안 무료</span>',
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
    textarea?.addEventListener('input', () => {
      p9State.prompt = textarea.value;
      });

    root.querySelectorAll('[data-len]').forEach((btn) => {
      btn.addEventListener('click', () => {
        p9State.length = btn.dataset.len;
        haptic('select');
        root.querySelectorAll('[data-len]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      });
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
