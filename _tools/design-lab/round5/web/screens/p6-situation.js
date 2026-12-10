// P6 · 상황 대화 연습 (한 화면 한 할 일)
// ① 첫 화면: 장소 고르기 타일 격자만 (맨 앞 타일이 '내 상황 만들기' — 같은 크기 타일)
// ② 장소 화면: 큰 그림 + 큰 단추 하나 '대화 시작' + 접힌 '나올 말 미리 보기'
// ③ 모드 탭과 속도 줄 없음
import {
  appHeader, button, segmented, openSheet, visIllust, icon,
  getSavedCaption, setSavedCaption, esc,
} from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { ensurePracticeCSS, SITUATION_SCENES } from './practice-extra.js';
import { ensureP9CSS, loadPlaceDialogue } from './p9-data.js';

const EXTRA_SCENES = [
  {
    id: 'pharmacy',
    title: '약국',
    icon: 'hospital',
    illust: 'intro-life-hospital',
    span: '처방 · 복약 안내',
    role: '약사',
    phrases: [
      { part: '접수', text: '처방전 주시고 잠깐만 기다려 주세요.', key: '처방전' },
      { part: '복약 안내', text: '아침저녁 식후 삼십 분에 한 알씩 드세요.', key: '식후 삼십 분' },
      { part: '주의', text: '졸릴 수 있으니 운전 전에는 조심하세요.', key: '졸릴 수' },
    ],
    cards: ['복용법을 종이에 적어 주실 수 있나요?', '하루에 몇 번 먹는지 천천히 알려 주세요.'],
  },
  {
    id: 'phone',
    title: '전화',
    icon: 'phone',
    illust: 'intro-life-phone',
    span: '예약 · 확인 통화',
    role: '상담원',
    phrases: [
      { part: '시작', text: '안녕하세요, 예약 확인 도와드릴까요?', key: '예약 확인' },
      { part: '확인', text: '성함과 연락처 뒷자리 말씀해 주세요.', key: '뒷자리' },
      { part: '마무리', text: '문자 메시지로 일정 다시 보내 드릴게요.', key: '문자 메시지' },
    ],
    cards: ['천천히 한 번 더 말씀해 주세요.', '내용을 문자로 보내 주실 수 있나요?'],
  },
  {
    id: 'office',
    title: '관공서',
    icon: 'buildings',
    illust: 'intro-life-meeting',
    span: '서류 · 민원 안내',
    role: '담당자',
    phrases: [
      { part: '접수', text: '어떤 서류 발급하러 오셨어요?', key: '서류 발급' },
      { part: '확인', text: '신분증 여기 올려 주시고 지문 찍어 주세요.', key: '신분증' },
      { part: '완료', text: '수수료는 카드나 현금 모두 가능해요.', key: '수수료' },
    ],
    cards: ['주민등록등본 발급하러 왔어요.', '필요한 서류를 종이에 적어 주시겠어요?'],
  },
];

const ALL_SCENES = [
  ...SITUATION_SCENES.map((s) => ({
    ...s,
    role: s.id === 'hospital' ? '의사' : s.id === 'bank' ? '직원' : s.id === 'meeting' ? '동료' : '직원',
  })),
  ...EXTRA_SCENES,
];

const CAPTION_OPTS = [
  { value: 'hide', label: '숨김' },
  { value: 'initial', label: '첫소리 힌트' },
  { value: 'full', label: '전체' },
];

function highlightPhrase(text, key) {
  if (!key || !text.includes(key)) return esc(text);
  const idx = text.indexOf(key);
  return `${esc(text.slice(0, idx))}<span class="p6-phrase-key">${esc(key)}</span>${esc(text.slice(idx + key.length))}`;
}

function renderPicker() {
  const customTile = `
    <a class="p6-place-tile is-custom" href="#/practice/my-situation" data-ripple>
      <div class="p6-place-tile__art">
        ${visIllust('intro-personal', { decorative: true })}
      </div>
      <div class="p6-place-tile__foot">
        <span class="p6-place-tile__name">${icon('chat', { size: 'sm' })}<span>내 상황 만들기</span></span>
        ${icon('arrow-right', { size: 'sm' })}
      </div>
    </a>
  `;

  const placeTiles = ALL_SCENES.map((sc) => `
    <a class="p6-place-tile" href="#/practice/situation?place=${encodeURIComponent(sc.id)}" data-place-card="${esc(sc.id)}" data-ripple>
      <div class="p6-place-tile__art">
        ${visIllust(sc.illust, { decorative: true })}
      </div>
      <div class="p6-place-tile__foot">
        <span class="p6-place-tile__name">${icon(sc.icon, { size: 'sm' })}<span>${esc(sc.title)}</span></span>
        ${icon('arrow-right', { size: 'sm' })}
      </div>
    </a>
  `).join('');

  return `<div class="p6-picker-grid" data-stagger>${customTile}${placeTiles}</div>`;
}

function renderDetail(scene) {
  const steps = [...new Set(scene.phrases.map((p) => p.part))];
  const phraseRows = scene.phrases.map((p, i) => `
    <div class="p6-prev-row">
      <button type="button" class="p6-prev-play" data-play-phrase="${i}" data-ripple>
        <span class="p6-prev-part">${esc(p.part)}</span>
        <span class="p6-prev-text">${highlightPhrase(p.text, p.key)}</span>
        <span class="p6-prev-ico" aria-hidden="true">${icon('speaker', { size: 'sm' })}</span>
      </button>
      <a class="btn btn-icon p6-prev-card" href="#/cards/show?text=${encodeURIComponent(p.text)}" aria-label="${esc(p.text)} 큰 글씨 카드로 보기">
        ${icon('cards', { size: 'sm' })}
      </a>
    </div>
  `).join('');

  return `
    <div class="p6-detail-wrap" data-stagger>
      <section class="p6-detail-hero vis-stacked" aria-label="${esc(scene.title)} 대화 시작">
        <div class="p6-detail-art">
          ${visIllust(scene.illust, { decorative: false })}
        </div>
        <div class="p6-detail-info">
          <p class="p6-detail-span">${esc(steps.join(' → '))}</p>
          ${button({ label: '대화 시작', variant: 'primary', icon: 'play-fill', id: 'btn-p6-start', block: true })}
        </div>
      </section>

      <details class="p6-preview-acc">
        <summary class="p6-preview-sum">
          <span class="row__left">${icon('list', { size: 'sm' })}<span>나올 말 미리 보기</span></span>
          <span class="row__right"><span class="num">${scene.phrases.length}문장</span>${icon('caret-down', { size: 'sm' })}</span>
        </summary>
        <div class="p6-preview-list">${phraseRows}</div>
      </details>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  ensureP9CSS();
  const req = ctx.query.get('place');
  const scene = req ? ALL_SCENES.find((s) => s.id === req) : null;

  return `<div class="page">
    ${appHeader({
      title: scene ? `${scene.title} 상황 대화` : '상황 대화',
      back: scene ? '#/practice/situation' : '#/practice',
      settings: false,
    })}
    <div id="p6-root">${scene ? renderDetail(scene) : renderPicker()}</div>
  </div>`;
}

export function mount(root, ctx) {
  const req = ctx.query.get('place');
  const scene = req ? ALL_SCENES.find((s) => s.id === req) : null;

  if (scene) {
    root.querySelectorAll('[data-play-phrase]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('select');
        btn.classList.add('is-playing');
        setTimeout(() => btn.classList.remove('is-playing'), 850);
      });
    });

    root.querySelector('#btn-p6-start')?.addEventListener('click', () => {
      haptic('select');
      let capMode = getSavedCaption('initial');
      let vol = 70;
      const body = `
        <div class="p6-preflight">
          <div class="p6-preflight__item">
            <span class="p2-cond-label">자막 단계</span>
            ${segmented({ options: CAPTION_OPTS, value: capMode, label: '자막 단계 고르기', block: true, id: 'p6-pf-cap' })}
          </div>
          <div class="p6-preflight__item">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="p2-cond-label">소리 크기</span>
              <strong class="num" id="p6-pf-vol-val">${vol}%</strong>
            </div>
            <input type="range" id="p6-pf-vol" min="0" max="100" step="10" value="${vol}" aria-label="소리 크기 조절" style="width:100%;height:40px;accent-color:var(--c-brand)" />
          </div>
        </div>
      `;
      openSheet({
        title: '대화 시작 전 확인',
        body,
        actions: [
          { label: '취소', variant: 'secondary' },
          {
            label: '대화 시작',
            variant: 'primary',
            onClick() {
              setSavedCaption(capMode);
              loadPlaceDialogue(scene, capMode);
              haptic('ok');
              ctx.go('#/practice/my-situation/play');
            },
          },
        ],
      });
      document.getElementById('p6-pf-cap')?.addEventListener('seg:change', (e) => {
        capMode = e.detail.value || 'initial';
        haptic('select');
      });
      document.getElementById('p6-pf-vol')?.addEventListener('input', (e) => {
        vol = Number(e.target.value);
        const out = document.getElementById('p6-pf-vol-val');
        if (out) out.textContent = `${vol}%`;
      });
    });
  }

  staggerIn(root);
}
