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
import { say, stop as stopTts, preload } from '../tts-play.js';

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
  {
    id: 'transit',
    title: '교통·지하철',
    icon: 'car',
    illust: 'intro-hero',
    span: '환승 · 안내 방송',
    role: '역무원',
    phrases: [
      { part: '안내', text: '이 열차는 이호선 시청 방면 열차입니다.', key: '시청 방면' },
      { part: '환승', text: '삼번 출구로 나가시면 버스 정류장이에요.', key: '삼번 출구' },
      { part: '확인', text: '교통카드 한 번 더 찍어 주세요.', key: '교통카드' },
    ],
    cards: ['시청 가는 방향이 어느 쪽인가요?', '출구 번호를 손가락으로 알려 주실래요?'],
  },
];

const MORE_AREAS = [
  { id: 'mart', title: '편의점·마트', icon: 'storefront', illust: 'intro-life-cafe', span: '계산 · 봉투 · 영수증', base: 'restaurant' },
  { id: 'cafe', title: '카페·디저트', icon: 'storefront', illust: 'intro-life-cafe', span: '음료 · 온도 · 테이크아웃', base: 'restaurant' },
  { id: 'hair', title: '미용실·네일', icon: 'user', illust: 'intro-personal', span: '길이 · 스타일 요청', base: 'meeting' },
  { id: 'post', title: '택배·우체국', icon: 'briefcase', illust: 'intro-life-meeting', span: '발송 · 수령 확인', base: 'bank' },
  { id: 'gym', title: '헬스·수영장', icon: 'heart', illust: 'intro-hero', span: '등록 · 이용 안내', base: 'hospital' },
  { id: 'movie', title: '영화관·공연', icon: 'eye', illust: 'intro-feat-lipread', span: '좌석 · 예매 확인', base: 'restaurant' },
  { id: 'hotel', title: '호텔·숙소', icon: 'buildings', illust: 'intro-life-meeting', span: '체크인 · 조식 · 퇴실', base: 'bank' },
  { id: 'airport', title: '공항·기내', icon: 'car', illust: 'intro-hero', span: '수속 · 탑승구 안내', base: 'transit' },
  { id: 'school', title: '학교·상담', icon: 'school', illust: 'intro-life-meeting', span: '학부모 · 일정 조율', base: 'meeting' },
  { id: 'estate', title: '부동산·계약', icon: 'buildings', illust: 'intro-life-meeting', span: '조건 · 계약서 확인', base: 'bank' },
  { id: 'car', title: '자동차·주유소', icon: 'car', illust: 'intro-hero', span: '정비 · 주유 요청', base: 'transit' },
  { id: 'pet', title: '반려동물 병원', icon: 'heart', illust: 'intro-life-hospital', span: '진료 · 예방접종', base: 'hospital' },
  { id: 'family', title: '가족·명절 대화', icon: 'users', illust: 'intro-personal', span: '안부 · 여러 사람 말', base: 'meeting' },
  { id: 'club', title: '동호회·모임', icon: 'users', illust: 'intro-life-cafe', span: '자기소개 · 약속', base: 'meeting' },
];

const ALL_SCENES = [
  ...SITUATION_SCENES.map((s) => ({
    ...s,
    role: s.id === 'hospital' ? '의사' : s.id === 'bank' ? '직원' : s.id === 'meeting' ? '동료' : '직원',
  })),
  ...EXTRA_SCENES,
];

function findScene(id) {
  const direct = ALL_SCENES.find((s) => s.id === id);
  if (direct) return direct;
  const more = MORE_AREAS.find((m) => m.id === id);
  if (!more) return null;
  const fallback = ALL_SCENES.find((s) => s.id === more.base) || ALL_SCENES[0];
  return { ...fallback, id: more.id, title: more.title, icon: more.icon, illust: more.illust, span: more.span };
}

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
  const customHero = `
    <a class="v4-p6-hero" href="#/practice/my-situation" data-stagger data-ripple>
      <div>
        <span class="v4-kicker">내 상황 맞춤 대화 · 베타 무료</span>
        <h2 class="v4-h1" style="margin-top:10px">겪을 상황을 적으면 대화를 바로 만들어요</h2>
        <p class="v4-t1-hero__sub">치과 스케일링, 학부모 상담, 면접까지 미리 연습</p>
      </div>
      <div class="v4-p6-hero__art">${visIllust('intro-personal', { decorative: true })}</div>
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

  const extraTiles = MORE_AREAS.map((sc) => `
    <a class="p6-place-tile is-extra-area" hidden href="#/practice/situation?place=${encodeURIComponent(sc.id)}" data-place-card="${esc(sc.id)}" data-ripple>
      <div class="p6-place-tile__art">
        ${visIllust(sc.illust, { decorative: true })}
      </div>
      <div class="p6-place-tile__foot">
        <span class="p6-place-tile__name">${icon(sc.icon, { size: 'sm' })}<span>${esc(sc.title)}</span></span>
        ${icon('arrow-right', { size: 'sm' })}
      </div>
    </a>
  `).join('');

  return `${customHero}
    <div class="p6-picker-grid" id="p6-picker-grid" data-stagger>${placeTiles}${extraTiles}</div>
    <div style="display:flex;justify-content:center;margin-top:8px" data-stagger>
      ${button({ label: `더 보기 (${MORE_AREAS.length}개 생활 영역)`, variant: 'secondary', icon: 'plus', id: 'btn-p6-more' })}
    </div>`;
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
  const scene = req ? findScene(req) : null;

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
  const scene = req ? findScene(req) : null;

  if (!scene) {
    const moreBtn = root.querySelector('#btn-p6-more');
    moreBtn?.addEventListener('click', () => {
      haptic('select');
      root.querySelectorAll('.is-extra-area').forEach((el) => { el.hidden = false; });
      moreBtn.parentElement?.remove();
    });
  }

  if (scene) {
    preload((scene.phrases || []).map((p) => p.text));
    root.querySelectorAll('[data-play-phrase]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('select');
        const idx = Number(btn.dataset.playPhrase);
        const ph = scene.phrases?.[idx];
        root.querySelectorAll('[data-play-phrase].is-playing').forEach((b) => b.classList.remove('is-playing'));
        btn.classList.add('is-playing');
        if (ph?.text) {
          say(ph.text, { onEnd: () => btn.classList.remove('is-playing') });
        } else {
          setTimeout(() => btn.classList.remove('is-playing'), 850);
        }
      });
    });

    root.querySelector('#btn-p6-start')?.addEventListener('click', () => {
      const capMode = getSavedCaption('initial');
      setSavedCaption(capMode);
      loadPlaceDialogue(scene, capMode);
      haptic('ok');
      ctx.go(`#/practice/my-situation/play?from=p6&place=${encodeURIComponent(scene.id)}`);
    });
  }

  staggerIn(root);
  return () => stopTts();
}
