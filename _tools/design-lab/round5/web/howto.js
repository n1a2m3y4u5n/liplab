// 립랩 5바퀴 · 앱 전체·모드별 사용법 팝업 (howto.js)
// - 화면 파일은 건드리지 않고 hashchange·첫 그리기 뒤에 경로를 보고 팝업을 띄운다.
// - '이제 보지 않기'를 누른 팝업만 localStorage('liplab.howto.hidden')에 저장해 숨긴다.
// - 닫기·바깥 누르기·Esc·시작하기로 닫으면 다음에 들어올 때 다시 뜬다.
// - 머리줄 오른쪽에 '?' 단추를 자동으로 끼워 언제든 다시 열 수 있게 한다.

import { matchRoute } from './routes.js';
import { icon, visIllust, waveform, doka, toast, esc } from './components.js';
import { reducedMotion } from './motion.js';

const STORAGE_KEY = 'liplab.howto.hidden';
const APP_INTRO_ID = 'app-intro';

// 결과·로딩·오류·온보딩·폐지된 놀이·설정은 자동으로 팝업을 띄우지 않는다.
const AUTO_EXCLUDED_PATHS = new Set([
  '/auth', '/auth/email', '/auth/reset', '/auth/done',
  '/help/contact', '/help/contact/done', '/help/inquiries', '/help/inquiries/:id',
  '/onboarding/welcome',
  '/onboarding/level',
  '/onboarding/audiogram',
  '/onboarding/sound-check',
  '/onboarding/result',
  '/practice/complete',
  '/practice/my-situation/loading',
  '/practice/my-situation/done',
  '/error',
  '/story/done',
  '/rank/result',
  '/play/doka',
  '/settings',
  '/settings/profile',
  '/settings/accessibility',
  '/settings/homework',
  '/settings/plans',
  '/settings/account',
  '/settings/help',
]);

// 시간이 흐르거나 시작 전 단계가 있는 화면: 시작 전 화면에서만 자동 표시
const TIMED_START_PATHS = new Set([
  '/rank/play',
  '/play/quiz',
  '/play/ball',
  '/play/cafe',
  '/play/situation',
  '/play/route',
  '/play/twenty',
  '/play/hidden',
  '/play/riddle',
]);

/* ───────────────────────── 저장소 (막혀도 오류 0) ───────────────────────── */

const memoryHidden = new Set();

function readHiddenSet() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set(memoryHidden);
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      memoryHidden.clear();
      arr.forEach((id) => { if (typeof id === 'string' && id) memoryHidden.add(id); });
    }
  } catch {
    // 저장소 차단 환경에서는 메모리 목록을 그대로 사용
  }
  return new Set(memoryHidden);
}

function saveHiddenSet(set) {
  memoryHidden.clear();
  set.forEach((id) => memoryHidden.add(id));
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // 저장소 차단 환경 무시
  }
}

function isHidden(id) {
  return readHiddenSet().has(id);
}

function hideGuide(id) {
  const s = readHiddenSet();
  s.add(id);
  saveHiddenSet(s);
}

/* ───────────────────────── 실제 UI 축소 그래픽 빌더 ───────────────────────── */

const vIllust = (key) => () => `<div class="hw-illust" aria-hidden="true">${visIllust(key, { decorative: true })}</div>`;

const vTabs = (active = 'today') => () => {
  const items = [
    { id: 'today', label: '오늘', ic: 'home' },
    { id: 'practice', label: '연습', ic: 'ear' },
    { id: 'play', label: '놀이', ic: 'play-hub' },
    { id: 'cards', label: '카드', ic: 'cards' },
    { id: 'records', label: '기록', ic: 'chart' },
  ];
  return `<div class="hw-wrap" aria-hidden="true">
    <div class="hw-tabs">
      ${items.map((t) => `<div class="hw-tab${t.id === active ? ' is-on' : ''}">${icon(t.ic, { size: 'sm', fill: t.id === active })}<span>${t.label}</span></div>`).join('')}
    </div>
    <div class="hw-tabs-bar">
      <div class="hw-mini-pill">오늘 맞춤 연습</div>
      <div class="hw-mini-pill">입모양 · 소리</div>
      <div class="hw-mini-pill">큰 글씨 카드</div>
    </div>
  </div>`;
};

const vControls = (items) => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-controls">
    ${items.map((c) => `<span class="hw-ctrl${c.on ? ' is-on' : ''}${c.muted ? ' is-muted' : ''}">${c.ic ? icon(c.ic, { size: 'xs' }) : ''}<span>${esc(c.label)}</span></span>`).join('')}
  </div>
</div>`;

const vWaveAndOptions = ({ syll = '소', kind = 'so', opts = ['소', '조', '초', '도'], pick = 0 } = {}) => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-card">
    <div class="hw-wave-box">
      <span class="hw-wave-syll">${esc(syll)}</span>
      ${waveform({ kind, onset: 0.44, mode: 'onset', height: 48, width: 240, label: '' })}
    </div>
  </div>
  <div class="hw-opts">
    ${opts.map((o, i) => `<div class="hw-opt${i === pick ? ' is-pick' : ''}">${esc(o)}</div>`).join('')}
  </div>
</div>`;

const vWaveCompare = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-card">
    <div class="hw-wave-box">
      <span class="hw-wave-syll">소</span>
      ${waveform({ kind: 'so', onset: 0.45, mode: 'onset', tone: 'a', height: 44, width: 230, label: '' })}
    </div>
    <div class="hw-wave-box">
      <span class="hw-wave-syll">조</span>
      ${waveform({ kind: 'jo', onset: 0.42, mode: 'onset', tone: 'b', height: 44, width: 230, label: '' })}
    </div>
  </div>
</div>`;

const vSoundlessPreview = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-card">
    <div class="hw-wave-box">
      <span class="hw-wave-syll">사</span>
      ${waveform({ kind: 'so', onset: 0.46, mode: 'onset', height: 44, width: 230, label: '' })}
    </div>
  </div>
  <div class="hw-controls">
    <span class="hw-ctrl is-on">${icon('lips', { size: 'xs' })}<span>입모양</span></span>
    <span class="hw-ctrl">${icon('chat-text', { size: 'xs' })}<span>자막 힌트</span></span>
    <span class="hw-ctrl">${icon('timer', { size: 'xs' })}<span>0.75배</span></span>
  </div>
</div>`;

const vCardsAndMap = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-bigcard">천천히 말씀해 주세요</div>
  <div class="hw-jamo">
    ${['ㄱ', 'ㄴ', 'ㄷ', 'ㅅ', 'ㅈ'].map((c, i) => `<div class="hw-jamo__cell${i === 3 ? ' is-hi' : i === 4 ? ' is-warn' : ''}">${c}</div>`).join('')}
  </div>
</div>`;

const vSettingsPreview = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-switch-row">
    <span>글자 크기 · 125%</span>
    <span class="hw-pill-track"></span>
  </div>
  <div class="hw-controls">
    <span class="hw-ctrl">0.5배</span>
    <span class="hw-ctrl is-on">0.75배</span>
    <span class="hw-ctrl">보통</span>
    <span class="hw-ctrl">${icon('question', { size: 'xs' })}<span>사용법</span></span>
  </div>
</div>`;

const vWeekStrip = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-week">
    ${[
      { d: '월', s: 'done' }, { d: '화', s: 'done' }, { d: '수', s: 'done' },
      { d: '목', s: 'now' }, { d: '금', s: '' }, { d: '토', s: '' }, { d: '일', s: '' },
    ].map((x) => `<div class="hw-day"><span>${x.d}</span><span class="hw-day__dot${x.s ? ` is-${x.s}` : ''}">${x.s === 'done' ? icon('check', { size: 'xs' }) : ''}</span></div>`).join('')}
  </div>
  <div class="hw-controls">
    <span class="hw-ctrl is-on">${icon('replay', { size: 'xs' })}<span>헷갈린 소리 복습</span></span>
  </div>
</div>`;

const vFourTypes = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-types">
    <div class="hw-type" data-t="listen"><span class="hw-type__ico">${icon('ear', { size: 'sm' })}</span><span>듣기</span></div>
    <div class="hw-type" data-t="lips"><span class="hw-type__ico">${icon('lips', { size: 'sm' })}</span><span>독화</span></div>
    <div class="hw-type" data-t="speak"><span class="hw-type__ico">${icon('mic', { size: 'sm' })}</span><span>말하기</span></div>
    <div class="hw-type" data-t="talk"><span class="hw-type__ico">${icon('chat', { size: 'sm' })}</span><span>상황 대화</span></div>
  </div>
</div>`;

const vPlayAndRank = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-ring-row">
    ${doka({ pose: 'cheer', size: 60, label: '' })}
    <div class="hw-ring-meta">
      <div class="hw-ring-meta__main">독화 랭킹전 · 주간 시즌</div>
      <div class="hw-ring-meta__sub">소리 끔 · 입모양만 60초</div>
    </div>
    <span class="hw-ctrl is-on">${icon('lips', { size: 'xs' })}<span>선택 참여</span></span>
  </div>
</div>`;

const vSplitAcross = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-split">
    <div class="hw-split__half is-flip">다음 주 수요일에 오세요</div>
    <div class="hw-split__mid"></div>
    <div class="hw-split__half">천천히 말씀해 주세요</div>
  </div>
</div>`;

const vJamoMap = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-jamo">
    ${['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ'].map((c, i) => `<div class="hw-jamo__cell${i === 0 || i === 5 ? ' is-hi' : i === 6 || i === 8 ? ' is-warn' : ''}">${c}</div>`).join('')}
  </div>
</div>`;

const vStepper = (rows) => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-list">
    ${rows.map((r, i) => `<div class="hw-list__row${r.me ? ' is-me' : ''}">
      <span style="display:flex;align-items:center;gap:10px"><span class="hw-list__num">${esc(r.num ?? i + 1)}</span><span>${esc(r.label)}</span></span>
      <span>${esc(r.val || '')}</span>
    </div>`).join('')}
  </div>
</div>`;

const vPitchCard = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-svg-card">
    <svg viewBox="0 0 320 96" fill="none">
      <line x1="8" y1="22" x2="312" y2="22" stroke="var(--c-line-soft,#E5E7EB)" stroke-width="1.5"/>
      <line x1="8" y1="52" x2="312" y2="52" stroke="var(--c-subtle,#E5E7EB)" stroke-width="1.5"/>
      <line x1="8" y1="82" x2="312" y2="82" stroke="var(--c-line-soft,#E5E7EB)" stroke-width="1.5"/>
      <path d="M18 70 C74 70, 96 26, 152 26 S230 64, 300 34" stroke="var(--c-type-speak,#3B7A0B)" stroke-opacity="0.28" stroke-width="16" stroke-linecap="round"/>
      <path d="M18 72 C74 68, 98 30, 154 30 S232 60, 286 38" stroke="var(--c-type-speak,#3B7A0B)" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="286" cy="38" r="6.5" fill="#FFFFFF" stroke="var(--c-type-speak,#3B7A0B)" stroke-width="3.5"/>
    </svg>
    <div class="hw-vol-bar">
      <span>작게</span>
      <div class="hw-vol-track"><span class="hw-vol-fill"></span></div>
      <span>크게</span>
    </div>
  </div>
</div>`;

const vBallGame = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-svg-card">
    <svg viewBox="0 0 320 120" fill="none">
      <defs>
        <linearGradient id="hw-ball-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--c-type-speak,#3B7A0B)" stop-opacity="0.20"/>
          <stop offset="100%" stop-color="var(--c-type-speak,#3B7A0B)" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      <line x1="12" y1="108" x2="308" y2="108" stroke="var(--c-line-soft,#E5E7EB)" stroke-width="2" stroke-linecap="round"/>
      <path d="M20 92 C66 88, 86 34, 126 36 C164 38, 184 82, 232 28 C262 24, 284 48, 302 46 L302 108 L20 108 Z" fill="url(#hw-ball-area)"/>
      <rect x="114" y="68" width="24" height="40" rx="9" fill="var(--c-type-speak-tint-2,#DDF5C7)" stroke="var(--c-type-speak,#3B7A0B)" stroke-opacity="0.35" stroke-width="1.5"/>
      <rect x="220" y="54" width="24" height="54" rx="9" fill="var(--c-type-speak-tint-2,#DDF5C7)" stroke="var(--c-type-speak,#3B7A0B)" stroke-opacity="0.35" stroke-width="1.5"/>
      <path d="M20 92 C66 88, 86 34, 126 36 C164 38, 184 82, 232 28 C262 24, 284 48, 302 46" stroke="var(--c-type-speak,#3B7A0B)" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="126" cy="36" r="14" fill="var(--c-type-speak,#3B7A0B)"/>
      <circle cx="121" cy="31" r="4" fill="#FFFFFF" fill-opacity="0.7"/>
    </svg>
  </div>
</div>`;

const vRankRing = ({ title = '소리 끔 · 입모양만', sub = '모두 같은 문제 60초', sec = 60, tone = 'var(--c-brand,#155DFC)', opts = ['사과', '바다', '모자', '시계'] } = {}) => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-ring-row">
    <div class="hw-ring">
      <svg viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="26" fill="none" stroke="var(--c-subtle,#E5E7EB)" stroke-width="6"/>
        <circle cx="32" cy="32" r="26" fill="none" stroke="${tone}" stroke-width="6" stroke-linecap="round" stroke-dasharray="163.4" stroke-dashoffset="32"/>
      </svg>
      <span class="hw-ring__num">${sec}</span>
    </div>
    <div class="hw-ring-meta">
      <div class="hw-ring-meta__main">${icon('speaker-off', { size: 'xs' })}<span>${esc(title)}</span></div>
      <div class="hw-ring-meta__sub">${esc(sub)}</div>
    </div>
  </div>
  <div class="hw-opts">
    ${opts.map((o, i) => `<div class="hw-opt hw-opt--sm${i === 0 ? ' is-pick' : ''}">${esc(o)}</div>`).join('')}
  </div>
</div>`;

const vSwitchOption = ({ label = '랭킹전 참여하기', on = true } = {}) => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-switch-row">
    <span>${esc(label)}</span>
    <span class="hw-pill-track${on ? '' : ' is-off'}"></span>
  </div>
  <div class="hw-controls">
    <span class="hw-ctrl">${icon('check-circle', { size: 'xs' })}<span>참여는 선택 · 언제든 변경</span></span>
  </div>
</div>`;

const vChatPair = (other, me) => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-chat">
    <div class="hw-bubble hw-bubble--other">${esc(other)}</div>
    <div class="hw-bubble hw-bubble--me">${esc(me)}</div>
  </div>
</div>`;

const vRouteMap = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-svg-card">
    <svg viewBox="0 0 320 116" fill="none">
      <rect x="16" y="16" width="66" height="36" rx="10" fill="var(--c-bg,#F3F4F6)"/>
      <rect x="126" y="16" width="68" height="36" rx="10" fill="var(--c-brand-tint-2,#DBEAFE)" stroke="var(--c-brand,#155DFC)" stroke-width="2"/>
      <rect x="236" y="16" width="68" height="36" rx="10" fill="var(--c-bg,#F3F4F6)"/>
      <rect x="16" y="70" width="66" height="34" rx="10" fill="var(--c-bg,#F3F4F6)"/>
      <rect x="236" y="70" width="68" height="34" rx="10" fill="var(--c-bg,#F3F4F6)"/>
      <path d="M50 86 L160 86 L160 52" stroke="var(--c-brand,#155DFC)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="7 7"/>
      <circle cx="50" cy="86" r="7" fill="var(--c-ink,#101828)"/>
      <circle cx="160" cy="34" r="9" fill="var(--c-brand,#155DFC)"/>
      <circle cx="160" cy="34" r="3.5" fill="#FFFFFF"/>
    </svg>
  </div>
</div>`;

const vHiddenScene = () => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-svg-card">
    <svg viewBox="0 0 320 112" fill="none">
      <rect x="18" y="18" width="90" height="76" rx="14" fill="var(--c-bg,#F3F4F6)"/>
      <rect x="124" y="18" width="178" height="76" rx="14" fill="var(--c-type-talk-tint,#EFFBF9)"/>
      <circle cx="212" cy="56" r="28" stroke="var(--c-type-talk,#0F766E)" stroke-width="2.5" stroke-opacity="0.35"/>
      <circle cx="212" cy="56" r="16" fill="var(--c-type-talk,#0F766E)"/>
      <path d="M206 56 L210 60 L219 51" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  </div>
</div>`;

const vOptions4 = (opts, pick = 0) => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-opts hw-opts--2">
    ${opts.map((o, i) => `<div class="hw-opt hw-opt--sm${i === pick ? ' is-pick' : ''}">${esc(o)}</div>`).join('')}
  </div>
</div>`;

const vBigCard = (text) => () => `<div class="hw-wrap" aria-hidden="true">
  <div class="hw-bigcard">${esc(text)}</div>
</div>`;

/* ───────────────────────── 전체 팝업 사전 (앱 전체 + 36개 화면) ───────────────────────── */

const APP_INTRO_GUIDE = {
  id: APP_INTRO_ID,
  label: '립랩 사용법',
  tone: 'brand',
  slides: [
    {
      title: '오늘·연습·놀이·카드·기록 다섯 메뉴로 하루를 채워요',
      visual: vTabs('today'),
    },
    {
      title: '소리가 안 들려도 자막과 입모양으로 편하게 연습해요',
      visual: vSoundlessPreview(),
    },
    {
      title: '현장 대화 카드로 바로 소통하고 연습 기록을 모아 봐요',
      visual: vCardsAndMap(),
    },
    {
      title: '설정에서 글자 크기와 속도를 맞추고 오른쪽 위 ? 단추로 다시 봐요',
      visual: vSettingsPreview(),
    },
  ],
};

// ROUTE_MAP 경로와 1:1로 맞춘 모드별 사용법 목록
const SCREEN_GUIDES = {
  // ── 1층 · 탭 첫 화면 5개 ──
  '/today': {
    id: 'today',
    label: '오늘 화면 사용법',
    tone: 'brand',
    slides: [
      {
        title: '오늘 맞춤 추천 소리 그림을 누르거나 바로 연습을 시작해요',
        visual: vWaveAndOptions({ syll: '소', kind: 'so', opts: ['소', '조', '초', '도'], pick: 0 }),
      },
      {
        title: '이번 주 연습 기록과 헷갈린 소리 복습도 여기서 확인해요',
        visual: vWeekStrip(),
      },
    ],
  },
  '/practice': {
    id: 'practice',
    label: '연습 화면 사용법',
    tone: 'listen',
    slides: [
      {
        title: '듣기·독화·말하기·상황 대화 중 원하는 연습을 골라요',
        visual: vFourTypes(),
      },
      {
        title: '스토리 모드와 내 상황 만들기도 아래에서 바로 열어요',
        visual: vChatPair('병원 접수 상황을 연습할까요?', '네, 바로 시작할게요'),
      },
    ],
  },
  '/play': {
    id: 'play',
    label: '놀이 화면 사용법',
    tone: 'lips',
    slides: [
      {
        title: '입모양·목소리·듣기로 가볍게 즐기는 놀이를 골라요',
        visual: vIllust('app-welcome'),
      },
      {
        title: '소리 없이 입모양만 보는 독화 랭킹전도 여기 있어요',
        visual: vPlayAndRank(),
      },
    ],
  },
  '/cards': {
    id: 'cards',
    label: '카드 화면 사용법',
    tone: 'brand',
    slides: [
      {
        title: '자주 쓰는 말을 눌러 큰 글씨로 상대에게 보여 줘요',
        visual: vIllust('intro-feat-cards'),
      },
      {
        title: '직접 문장을 적거나 마주 보고 글로 바로 대화할 수 있어요',
        visual: vSplitAcross(),
      },
    ],
  },
  '/records': {
    id: 'records',
    label: '기록 화면 사용법',
    tone: 'brand',
    slides: [
      {
        title: '20자모 소리 지도에서 자주 헷갈린 소리 짝을 확인해요',
        visual: vJamoMap(),
      },
      {
        title: '어려웠던 말 복습과 병원 상담용 보고서도 여기서 열어요',
        visual: vIllust('app-empty-history'),
      },
    ],
  },

  // ── 2층 · 연습 모드들 ──
  '/practice/listen': {
    id: 'practice-listen',
    label: '듣기 문제 사용법',
    tone: 'listen',
    slides: [
      {
        title: '소리와 소리 그림을 보고 알맞은 보기를 골라요',
        visual: vWaveAndOptions({ syll: '소', kind: 'so', opts: ['소', '조', '초', '도'], pick: 0 }),
      },
      {
        title: '잘 안 들릴 땐 0.75배속과 입모양 힌트 단추를 켜요',
        visual: vControls([
          { ic: 'replay', label: '다시 듣기' },
          { ic: 'timer', label: '0.75배', on: true },
          { ic: 'lips', label: '입모양 힌트' },
        ]),
      },
      {
        title: '틀려도 두 소리를 나란히 비교해 들려주니 안심하세요',
        visual: vWaveCompare(),
      },
    ],
  },
  '/practice/listen/units': {
    id: 'practice-listen-units',
    label: '듣기 단계 사용법',
    tone: 'listen',
    slides: [
      {
        title: '차례대로 내려가며 연습할 소리 단계를 골라요',
        visual: vStepper([
          { num: 1, label: '첫소리 구별 (ㅅ·ㅈ)', val: '완료' },
          { num: 2, label: '받침 구별 (ㄴ·ㅇ)', val: '진행 중', me: true },
          { num: 3, label: '소음 속 낱말 듣기', val: '다음' },
        ]),
      },
      {
        title: '완료한 단계도 속도와 소음 조건을 바꿔 다시 연습해요',
        visual: vControls([
          { ic: 'timer', label: '0.75배', on: true },
          { ic: 'speaker', label: '생활 소음' },
          { ic: 'replay', label: '다시 하기' },
        ]),
      },
    ],
  },
  '/practice/lipread': {
    id: 'practice-lipread',
    label: '독화 문제 사용법',
    tone: 'lips',
    slides: [
      {
        title: '3D 얼굴의 입모양을 보고 알맞은 보기를 골라요',
        visual: vIllust('intro-feat-lipread'),
      },
      {
        title: '다시 보기·천천히·입 크게 단추로 입모양을 자세히 봐요',
        visual: vControls([
          { ic: 'replay', label: '다시 보기' },
          { ic: 'timer', label: '천천히', on: true },
          { ic: 'search', label: '입 크게' },
        ]),
      },
      {
        title: '어려울 땐 보기 설정에서 자막 힌트나 소리를 켤 수 있어요',
        visual: vControls([
          { ic: 'sliders', label: '보기 설정', on: true },
          { ic: 'chat-text', label: '자막 힌트' },
          { ic: 'speaker', label: '소리 함께' },
        ]),
      },
    ],
  },
  '/practice/lipread/compare': {
    id: 'practice-lipread-compare',
    label: '입모양 비교 사용법',
    tone: 'lips',
    slides: [
      {
        title: '비슷한 입모양 두 가지를 나란히 놓고 차이를 살펴요',
        visual: vIllust('intro-feat-lipread'),
      },
      {
        title: '궁금한 문장을 직접 쓰면 3D 입모양으로 바로 보여 줘요',
        visual: vControls([
          { ic: 'keyboard', label: '문장 입력' },
          { ic: 'timer', label: '0.75배', on: true },
          { ic: 'lips', label: '입 크게' },
        ]),
      },
    ],
  },
  '/practice/speak': {
    id: 'practice-speak',
    label: '말하기 연습 사용법',
    tone: 'speak',
    slides: [
      {
        title: '글자와 본보기를 보고 따라 말하면 내 목소리 선이 그려져요',
        visual: vIllust('intro-feat-speak'),
      },
      {
        title: '높낮이 띠를 따라가고 크기 막대가 가운데에 오게 말해요',
        visual: vPitchCard(),
      },
      {
        title: '점수 없이 참고용으로만 보여 주니 부담 없이 따라 말해요',
        visual: vControls([
          { ic: 'speaker', label: '본보기 듣기' },
          { ic: 'mic', label: '말하기 시작', on: true },
          { ic: 'replay', label: '다시 말하기' },
        ]),
      },
    ],
  },
  '/practice/situation': {
    id: 'practice-situation',
    label: '상황 대화 사용법',
    tone: 'talk',
    slides: [
      {
        title: '병원·은행·회의·식당 중 연습할 장소를 먼저 골라요',
        visual: vIllust('place-hospital'),
      },
      {
        title: '자막과 소리로 표현을 익히고 되묻는 말까지 연습해요',
        visual: vChatPair('접수증 먼저 작성해 주세요', '천천히 한 번 더 말씀해 주세요'),
      },
    ],
  },
  '/practice/review': {
    id: 'practice-review',
    label: '복습 사용법',
    tone: 'listen',
    slides: [
      {
        title: '지난 연습에서 헷갈렸던 소리 짝만 모아 다시 풀어요',
        visual: vWaveCompare(),
      },
      {
        title: '잘 안 들릴 땐 0.75배속과 입모양 힌트를 켜고 확인해요',
        visual: vControls([
          { ic: 'timer', label: '0.75배', on: true },
          { ic: 'lips', label: '입모양 힌트' },
          { ic: 'replay', label: '다시 듣기' },
        ]),
      },
    ],
  },
  '/practice/my-situation': {
    id: 'practice-my-situation',
    label: '내 상황 만들기 사용법',
    tone: 'talk',
    slides: [
      {
        title: '앞으로 겪을 상황을 직접 적거나 예시에서 골라요',
        visual: vOptions4(['병원 진료', '은행 창구', '카페 주문', '직장 회의'], 0),
      },
      {
        title: '장소와 상대, 길이를 고르면 맞춤 대화를 만들어 줘요',
        visual: vIllust('place-meeting'),
      },
    ],
  },
  '/practice/my-situation/preview': {
    id: 'practice-my-situation-preview',
    label: '대화 미리 보기 사용법',
    tone: 'talk',
    slides: [
      {
        title: '만들어진 대화를 읽고 어색한 줄은 눌러서 바꿔요',
        visual: vChatPair('증상이 언제부터 시작됐나요?', '어제 저녁부터 목이 아파요'),
      },
      {
        title: '어려운 낱말을 담아 두고 바로 대화 연습을 시작해요',
        visual: vControls([
          { ic: 'plus', label: '어려운 말 담기' },
          { ic: 'play', label: '대화 시작', on: true },
        ]),
      },
    ],
  },
  '/practice/my-situation/play': {
    id: 'practice-my-situation-play',
    label: '내 상황 대화 사용법',
    tone: 'talk',
    slides: [
      {
        title: '상대 차례엔 3D 입모양과 자막 단계를 보며 말을 파악해요',
        visual: vIllust('intro-feat-lipread'),
      },
      {
        title: '다시 보기·천천히·입 크게로 놓친 말을 여러 번 확인해요',
        visual: vControls([
          { ic: 'replay', label: '다시 보기' },
          { ic: 'timer', label: '천천히', on: true },
          { ic: 'search', label: '입 크게' },
        ]),
      },
      {
        title: '내 차례엔 참고용으로 따라 말하거나 대화 카드로 보여 줘요',
        visual: vControls([
          { ic: 'mic', label: '따라 말하기' },
          { ic: 'cards', label: '카드로 보기', on: true },
        ]),
      },
    ],
  },

  // ── 스토리 모드 ──
  '/story': {
    id: 'story-seasons',
    label: '스토리 모드 사용법',
    tone: 'brand',
    slides: [
      {
        title: '내가 주인공이 되어 이야기마다 대화를 이어가요',
        visual: vIllust('app-welcome'),
      },
      {
        title: '이어 보기나 원하는 화를 눌러 언제든 다시 시작해요',
        visual: vStepper([
          { num: '1화', label: '붉은 머리 사나이의 의뢰', val: '완료' },
          { num: '2화', label: '전당포 뒷골목의 발소리', val: '이어 보기', me: true },
          { num: '3화', label: '금고 앞의 승부', val: '열림' },
        ]),
      },
    ],
  },
  '/story/intro': {
    id: 'story-intro',
    label: '화 시작 안내',
    tone: 'talk',
    slides: [
      {
        title: '등장인물과 상황을 먼저 보고 이야기에 들어가요',
        visual: vIllust('place-restaurant'),
      },
      {
        title: '틀려도 막히지 않고 다시 말해 주니 편하게 시작해요',
        visual: vControls([
          { ic: 'play', label: '이야기 시작', on: true },
        ]),
      },
    ],
  },
  '/story/play': {
    id: 'story-play',
    label: '이야기 진행 사용법',
    tone: 'lips',
    slides: [
      {
        title: '상대의 3D 입모양과 소리를 보고 알맞은 답을 골라요',
        visual: vIllust('intro-feat-lipread'),
      },
      {
        title: '잘 안 들리면 되묻기 선택지나 자막·0.75배 단추를 써요',
        visual: vControls([
          { ic: 'chat', label: '다시 물어보기', on: true },
          { ic: 'chat-text', label: '자막' },
          { ic: 'timer', label: '0.75배' },
        ]),
      },
      {
        title: '고른 답에 따라 이야기가 자연스럽게 이어져요',
        visual: vChatPair('따뜻한 아메리카노 맞으세요?', '네, 맞아요. 감사합니다'),
      },
    ],
  },

  // ── 놀이 8종 (도카 꾸미기 폐지 반영) ──
  '/play/quiz': {
    id: 'play-quiz',
    label: '60초 입모양 퀴즈 사용법',
    tone: 'lips',
    slides: [
      {
        title: '소리 없이 3D 입모양만 보고 60초 안에 낱말을 골라요',
        visual: vRankRing({ title: '소리 끔 · 입모양만', sub: '60초 안에 알맞은 낱말 고르기', sec: 60, tone: 'var(--c-type-lips,#C93B0B)' }),
      },
      {
        title: '3번 연속 맞히면 남은 시간이 3초씩 늘어나요',
        visual: vOptions4(['사과', '바다', '모자', '시계'], 0),
      },
      {
        title: '다시 보기·0.75배·입 크게·힌트 단추를 언제든 써요',
        visual: vControls([
          { ic: 'replay', label: '다시 보기' },
          { ic: 'timer', label: '0.75배', on: true },
          { ic: 'lips', label: '입 크게' },
          { ic: 'info', label: '힌트' },
        ]),
      },
    ],
  },
  '/play/ball': {
    id: 'play-ball',
    label: '목소리 공 띄우기 사용법',
    tone: 'speak',
    slides: [
      {
        title: '목소리 높낮이로 공을 오르내리며 장애물을 넘어요',
        visual: vBallGame(),
      },
      {
        title: '소리를 내기 어려우면 화면 누르기나 스페이스바로 놀아요',
        visual: vControls([
          { ic: 'mic', label: '목소리', on: true },
          { ic: 'hand', label: '화면 누르기' },
          { ic: 'keyboard', label: '스페이스바' },
        ]),
      },
      {
        title: '점수 부담 없이 참고용 리듬 놀이로 가볍게 즐겨요',
        visual: vIllust('intro-feat-speak'),
      },
    ],
  },
  '/play/cafe': {
    id: 'play-situation',
    label: '상황 챌린지 사용법',
    tone: 'talk',
    slides: [
      {
        title: '카페·약국·은행 등 8개 현장에서 주문을 알아들어요',
        visual: vIllust('place-bank'),
      },
      {
        title: '소음과 속도 단계를 골라 내 수준에 맞춰 도전해요',
        visual: vControls([
          { ic: 'speaker', label: '조용함' },
          { ic: 'waveform', label: '생활 소음', on: true },
          { ic: 'timer', label: '0.75배' },
        ]),
      },
      {
        title: '안 들릴 땐 자막 힌트와 다시 듣기 단추를 바로 켜요',
        visual: vControls([
          { ic: 'chat-text', label: '자막 힌트', on: true },
          { ic: 'replay', label: '다시 듣기' },
        ]),
      },
    ],
  },
  '/play/situation': {
    id: 'play-situation',
    label: '상황 챌린지 사용법',
    tone: 'talk',
    slides: [
      {
        title: '카페·약국·은행 등 8개 현장에서 주문을 알아들어요',
        visual: vIllust('place-bank'),
      },
      {
        title: '소음과 속도 단계를 골라 내 수준에 맞춰 도전해요',
        visual: vControls([
          { ic: 'speaker', label: '조용함' },
          { ic: 'waveform', label: '생활 소음', on: true },
          { ic: 'timer', label: '0.75배' },
        ]),
      },
      {
        title: '안 들릴 땐 자막 힌트와 다시 듣기 단추를 바로 켜요',
        visual: vControls([
          { ic: 'chat-text', label: '자막 힌트', on: true },
          { ic: 'replay', label: '다시 듣기' },
        ]),
      },
    ],
  },
  '/play/route': {
    id: 'play-route',
    label: '길 찾기 미션 사용법',
    tone: 'listen',
    slides: [
      {
        title: '안내 말을 듣거나 입모양·자막으로 보고 길을 찾아요',
        visual: vRouteMap(),
      },
      {
        title: '잘 안 들릴 땐 자막 보기·입모양·0.75배를 켜고 다시 들어요',
        visual: vControls([
          { ic: 'chat-text', label: '소리 + 자막', on: true },
          { ic: 'lips', label: '입모양 보기' },
          { ic: 'replay', label: '다시 듣기' },
        ]),
      },
      {
        title: '지도에서 알맞은 목적지 건물을 누르면 다음 미션으로 가요',
        visual: vOptions4(['빵집', '약국', '우체국', '도서관'], 0),
      },
    ],
  },
  '/play/twenty': {
    id: 'play-twenty',
    label: '스무고개 사용법',
    tone: 'speak',
    slides: [
      {
        title: '질문을 고르면 도카가 네·아니요로 답해 줘요',
        visual: vChatPair('먹을 수 있는 건가요?', '네, 맞아요!'),
      },
      {
        title: '소리가 안 들려도 도카 표정과 자막·입모양으로 바로 알아요',
        visual: vControls([
          { ic: 'chat-text', label: '자막 보기', on: true },
          { ic: 'lips', label: '입모양' },
          { ic: 'replay', label: '다시 보기' },
        ]),
      },
      {
        title: '모은 단서로 정답 후보 중 하나를 골라 맞혀 보세요',
        visual: vOptions4(['사과', '우산', '시계', '연필'], 0),
      },
    ],
  },
  '/play/hidden': {
    id: 'play-hidden',
    label: '소리 숨은그림 사용법',
    tone: 'talk',
    slides: [
      {
        title: '생활 장면에서 들린 소리의 주인을 그림에서 찾아 눌러요',
        visual: vHiddenScene(),
      },
      {
        title: '소리 없이도 자막 모드를 켜면 글자 단서로 찾을 수 있어요',
        visual: vControls([
          { ic: 'chat-text', label: '자막 모드', on: true },
          { ic: 'replay', label: '다시 듣기' },
          { ic: 'search', label: '힌트' },
        ]),
      },
    ],
  },
  '/play/riddle': {
    id: 'play-riddle',
    label: '말 수수께끼 사용법',
    tone: 'listen',
    slides: [
      {
        title: '앞말을 듣거나 입모양으로 보고 이어질 뒷말을 골라요',
        visual: vOptions4(['낮말은 새가 듣고', '밤말은 쥐가 듣는다', '가는 말이 고와야', '오는 말이 곱다'], 1),
      },
      {
        title: '안 들릴 땐 다시 듣기·0.75배·자막·입모양 단추를 켜요',
        visual: vControls([
          { ic: 'replay', label: '다시 듣기' },
          { ic: 'timer', label: '0.75배', on: true },
          { ic: 'chat-text', label: '자막' },
          { ic: 'lips', label: '입모양' },
        ]),
      },
    ],
  },

  // ── 독화 랭킹전 ──
  '/rank': {
    id: 'rank-entry',
    label: '독화 랭킹전 사용법',
    tone: 'listen',
    slides: [
      {
        title: '소리 없이 입모양만 보고 푸는 공정한 주간 경기예요',
        visual: vRankRing({ title: '소리 끔 · 입모양만', sub: '모두 같은 문제로 공정하게', sec: 60 }),
      },
      {
        title: '모두 같은 낱말 문제로 60초 동안 겨뤄요',
        visual: vIllust('intro-feat-lipread'),
      },
      {
        title: '랭킹 참여는 선택이에요, 내 기록만 남겨도 괜찮아요',
        visual: vSwitchOption({ label: '랭킹전 참여 (선택)', on: true }),
      },
    ],
  },
  '/rank/play': {
    id: 'rank-play',
    label: '랭킹전 경기 사용법',
    tone: 'listen',
    slides: [
      {
        title: '소리와 자막 없이 모두 같은 문제를 60초 동안 풀어요',
        visual: vRankRing({ title: '소리 끔 · 같은 문제', sub: '60초 제한 · 참여는 선택', sec: 60 }),
      },
      {
        title: '경기 중에도 다시 보기와 입 크게 단추를 바로 쓸 수 있어요',
        visual: vControls([
          { ic: 'replay', label: '다시 보기' },
          { ic: 'lips', label: '입 크게', on: true },
        ]),
      },
      {
        title: '랭킹 참여는 선택이에요, 준비되면 시작 단추를 눌러요',
        visual: vSwitchOption({ label: '참여는 언제든 켜고 끌 수 있어요', on: true }),
      },
    ],
  },
  '/rank/board': {
    id: 'rank-board',
    label: '순위표 사용법',
    tone: 'listen',
    slides: [
      {
        title: '비슷한 실력대 안에서 내 주변 순위를 확인해요',
        visual: vStepper([
          { num: 6, label: '파도소리', val: '24문제' },
          { num: 7, label: '나 (내 위치)', val: '22문제', me: true },
          { num: 8, label: '맑은아침', val: '21문제' },
        ]),
      },
      {
        title: '참여는 선택이에요, 끄면 내 이름은 순위표에 나오지 않아요',
        visual: vSwitchOption({ label: '랭킹 참여 끄기 가능', on: false }),
      },
    ],
  },

  // ── 카드 세부 ──
  '/cards/show': {
    id: 'cards-show',
    label: '큰 글씨 사용법',
    tone: 'brand',
    slides: [
      {
        title: '문장을 화면 가득 키워 상대에게 바로 보여 줘요',
        visual: vBigCard('천천히 말씀해 주세요'),
      },
      {
        title: '상대 쪽으로 돌리기로 180도 뒤집고 글자 크기도 바꿔요',
        visual: vControls([
          { ic: 'flip', label: '상대 쪽으로 돌리기', on: true },
          { ic: 'sliders', label: '글자 크기' },
        ]),
      },
    ],
  },
  '/cards/edit': {
    id: 'cards-edit',
    label: '카드 편집 사용법',
    tone: 'brand',
    slides: [
      {
        title: '병원·카페에서 자주 쓰는 내 문장을 미리 적어 둬요',
        visual: vIllust('app-empty-cards'),
      },
      {
        title: '새 문장 추가와 수정, 순서 바꾸기를 한 화면에서 해요',
        visual: vControls([
          { ic: 'plus', label: '새 카드', on: true },
          { ic: 'pencil', label: '고치기' },
          { ic: 'drag', label: '순서' },
        ]),
      },
    ],
  },
  '/cards/across': {
    id: 'cards-across',
    label: '마주 보고 글로 사용법',
    tone: 'brand',
    slides: [
      {
        title: '화면을 위아래로 나눠 상대와 글로 바로 대화해요',
        visual: vSplitAcross(),
      },
      {
        title: '돌리기 단추로 맞은편 사람이 읽기 편하게 180도 맞춰요',
        visual: vControls([
          { ic: 'flip', label: '180° 돌리기', on: true },
          { ic: 'mic', label: '받아 적기' },
        ]),
      },
      {
        title: '대화 내용은 화면을 닫으면 기기에서 바로 지워져요',
        visual: vControls([
          { ic: 'lock', label: '닫으면 자동 삭제' },
        ]),
      },
    ],
  },
  '/cards/together': {
    id: 'cards-together',
    label: '함께 카드 사용법',
    tone: 'brand',
    slides: [
      {
        title: '나와 편하게 대화하는 방법을 한 장에 정리해 둬요',
        visual: vIllust('intro-feat-cards'),
      },
      {
        title: '링크나 QR로 공유하면 상대가 로그인 없이 바로 읽어요',
        visual: vControls([
          { ic: 'qr', label: 'QR 보여 주기', on: true },
          { ic: 'share', label: '링크 공유' },
        ]),
      },
    ],
  },

  // ── 기록 세부 ──
  '/records/sound-map': {
    id: 'records-sound-map',
    label: '소리 지도 사용법',
    tone: 'listen',
    slides: [
      {
        title: '자모 칸을 누르면 첫 시도 기록과 헷갈린 짝을 봐요',
        visual: vJamoMap(),
      },
      {
        title: '어려운 소리는 그 자리에서 바로 연습으로 이어가요',
        visual: vControls([
          { ic: 'play', label: '이 소리 바로 연습', on: true },
        ]),
      },
    ],
  },
  '/records/trends': {
    id: 'records-trends',
    label: '추이 화면 사용법',
    tone: 'brand',
    slides: [
      {
        title: '새 목소리와 소음 환경에서의 변화를 그래프로 봐요',
        visual: vIllust('app-empty-history'),
      },
      {
        title: '느낀 힘듦 추이도 함께 보며 무리 없이 속도를 맞춰요',
        visual: vWeekStrip(),
      },
    ],
  },
  '/records/hard-words': {
    id: 'records-hard-words',
    label: '어려웠던 말 사용법',
    tone: 'listen',
    slides: [
      {
        title: '연습과 놀이 중 담아 둔 낱말과 문장이 여기 모여요',
        visual: vOptions4(['처방전', '아메리카노', '수요일', '접수증'], 0),
      },
      {
        title: '원하는 말만 찾거나 한꺼번에 묶어 복습할 수 있어요',
        visual: vControls([
          { ic: 'search', label: '낱말 찾기' },
          { ic: 'replay', label: '묶어 복습하기', on: true },
        ]),
      },
    ],
  },
  '/records/report': {
    id: 'records-report',
    label: '보고서 사용법',
    tone: 'brand',
    slides: [
      {
        title: '최근 4주 연습 기록과 헷갈린 짝을 한 장에 정리해요',
        visual: vStepper([
          { num: '1', label: '최근 4주 연습 일수', val: '18일' },
          { num: '2', label: '자주 헷갈린 짝', val: 'ㅅ ↔ ㅈ', me: true },
          { num: '3', label: '조건별 기록 요약', val: '1장' },
        ]),
      },
      {
        title: '인쇄하거나 공유해 상담 참고 자료로 가져갈 수 있어요',
        visual: vControls([
          { ic: 'printer', label: '인쇄하기', on: true },
          { ic: 'share', label: '공유하기' },
        ]),
      },
    ],
  },
  '/help/inquiries/:id': {
    id: 'help-inquiry-detail',
    label: '문의 내용 사용법',
    tone: 'brand',
    slides: [
      {
        title: '보낸 문의와 립랩 답변을 대화처럼 차례로 확인해요',
        visual: vControls([
          { ic: 'chat', label: '추가 질문 보내기', on: true },
        ]),
      },
    ],
  },
};

/* ───────────────────────── 경로 & 화면 상태 유틸 ───────────────────────── */

function currentPath() {
  const raw = (location.hash || '').replace(/^#/, '');
  if (!raw || raw === '/') return '/today';
  const [p] = raw.split('?');
  const path = p.startsWith('/') ? p : `/${p}`;
  return matchRoute(path).canonicalPath;
}

function guideForPath(path) {
  const { route } = matchRoute(path);
  if (!route) return null;
  return SCREEN_GUIDES[route.path] || SCREEN_GUIDES[path] || null;
}

function isLoadingVisible() {
  return !!document.querySelector('.loading-overlay');
}

function isSafeToAutoOpen(path) {
  const { route } = matchRoute(path);
  if (!route) return false;
  if (AUTO_EXCLUDED_PATHS.has(path) || AUTO_EXCLUDED_PATHS.has(route.path)) return false;
  if (isLoadingVisible()) return false;
  if (route.layout === 'onboard') return false;
  const view = document.getElementById('view');
  if (!view || !view.children.length) return false;
  const app = document.getElementById('app');
  if (app && app.dataset.screen && app.dataset.screen !== route.id) return false;

  if (TIMED_START_PATHS.has(path)) {
    if (view.querySelector('[data-phase="play"]')) return false;
    const hasStart = view.querySelector(
      '[data-phase="start"], .gm2-start-panel, #rk-go-play, #gq-start, #gb-start, #gs-start, #gm2-route-start, #gm2-tq-start, #gm2-hidden-start, #gm2-riddle-start'
    );
    if (!hasStart) return false;
  }
  return true;
}

/* ───────────────────────── 팝업 UI 렌더링 & 키보드 제어 ───────────────────────── */

let activeModal = null;
let appIntroDoneInSession = false;
let pendingAfterIntroPath = null;
let autoCheckTimer = 0;
let lastAutoCheckedKey = '';

function ensureRoot() {
  let root = document.getElementById('howto-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'howto-root';
    document.body.appendChild(root);
  }
  return root;
}

function getFocusable(container) {
  return [...container.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((el) => el.offsetParent !== null && !el.hidden);
}

function isCalmMode() {
  return reducedMotion() || document.documentElement.dataset.dc1Calm === 'true';
}

function closeActive({ instant = false, restoreFocus = true, runNext = false } = {}) {
  if (!activeModal) return;
  const cur = activeModal;
  activeModal = null;

  document.removeEventListener('keydown', cur.onKey, true);

  const finish = () => {
    cur.scrim.remove();
    if (restoreFocus) {
      const target = cur.prevFocus && cur.prevFocus.isConnected
        ? cur.prevFocus
        : (document.querySelector('[data-howto-trigger]') || document.getElementById('view'));
      target?.focus?.({ preventScroll: true });
    }
    if (runNext && cur.onAfterClose) {
      cur.onAfterClose();
    }
  };

  if (instant || isCalmMode()) {
    finish();
    return;
  }
  cur.scrim.classList.add('is-closing');
  window.setTimeout(finish, 190);
}

function openGuide(guide, { onAfterClose = null, triggerEl = null } = {}) {
  if (!guide || !guide.slides?.length) return false;
  if (activeModal) {
    closeActive({ instant: true, restoreFocus: false, runNext: false });
  }

  const root = ensureRoot();
  const prevFocus = triggerEl || document.activeElement;
  let idx = 0;

  const scrim = document.createElement('div');
  scrim.className = 'howto-scrim';
  scrim.dataset.howtoId = guide.id;

  const renderSlide = (focusTarget = null) => {
    const total = guide.slides.length;
    const slide = guide.slides[idx];
    const isFirst = idx === 0;
    const isLast = idx === total - 1;
    const visualHtml = typeof slide.visual === 'function' ? slide.visual() : '';

    scrim.innerHTML = `
      <div class="howto-dialog" role="dialog" aria-modal="true" aria-labelledby="howto-dialog-label howto-slide-title" tabindex="-1">
        <div class="howto-grip" aria-hidden="true"></div>
        <div class="howto-head">
          <p class="howto-head__label" id="howto-dialog-label">${esc(guide.label)}</p>
          <button type="button" class="howto-close" data-howto-close aria-label="닫기">
            ${icon('x', { size: 'sm' })}
          </button>
        </div>
        <div class="howto-body">
          <div class="howto-slide" data-slide-idx="${idx}">
            <div class="howto-stage" data-tone="${esc(slide.tone || guide.tone || 'brand')}">
              ${visualHtml}
            </div>
            <h2 class="howto-title" id="howto-slide-title">${esc(slide.title)}</h2>
            ${isLast ? `<a class="howto-ask" href="#/help/contact?from=${encodeURIComponent((location.hash || '').replace(/^#/, '').split('?')[0])}" data-howto-ask>그래도 모르겠어요 · 문의하기</a>` : ''}
          </div>
          <div class="howto-prog" aria-label="${total}장 중 ${idx + 1}번째">
            <div class="howto-bars" aria-hidden="true">
              ${guide.slides.map((_, i) => `<span class="howto-bar${i < idx ? ' is-done' : i === idx ? ' is-now' : ''}"></span>`).join('')}
            </div>
            <span class="howto-count num">${idx + 1} / ${total}</span>
          </div>
        </div>
        <div class="howto-foot">
          <button type="button" class="howto-hide" data-howto-hide>이제 보지 않기</button>
          <div class="howto-nav">
            ${isFirst ? '' : '<button type="button" class="howto-btn howto-btn--prev" data-howto-prev>이전</button>'}
            <button type="button" class="howto-btn howto-btn--next" data-howto-next>${isLast ? '시작하기' : '다음'}</button>
          </div>
        </div>
      </div>
    `;

    const dialog = scrim.querySelector('.howto-dialog');
    if (focusTarget === 'prev') {
      (dialog.querySelector('[data-howto-prev]') || dialog.querySelector('[data-howto-next]'))?.focus({ preventScroll: true });
    } else {
      // 열리면 주 진행 단추('다음'/'시작하기')에 초점: Enter로 바로 넘길 수 있고 닫기(×) 오클릭을 막는다.
      const primaryBtn = dialog.querySelector('[data-howto-next]') || getFocusable(dialog)[0];
      (primaryBtn || dialog)?.focus({ preventScroll: true });
    }
  };

  const onKey = (e) => {
    const dialog = scrim.querySelector('.howto-dialog');
    if (!dialog) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeActive({ restoreFocus: true, runNext: true });
      return;
    }

    if (e.key === 'Tab') {
      const list = getFocusable(dialog);
      if (!list.length) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const curEl = document.activeElement;
      if (e.shiftKey) {
        if (curEl === first || !dialog.contains(curEl)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (curEl === last || !dialog.contains(curEl)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (idx < guide.slides.length - 1) {
        idx += 1;
        renderSlide('next');
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (idx > 0) {
        idx -= 1;
        renderSlide('prev');
      }
      return;
    }

    // 팝업이 열려 있는 동안 배경 놀이·연습의 단축키(스페이스 등)가 작동하지 않게 막는다.
    if (e.key === ' ' && !dialog.contains(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };

  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) {
      closeActive({ restoreFocus: true, runNext: true });
      return;
    }
    if (e.target.closest('[data-howto-ask]')) {
      closeActive({ instant: true, restoreFocus: false });
      return; // 링크 기본 동작으로 #/help/contact 이동
    }
    if (e.target.closest('[data-howto-close]')) {
      closeActive({ restoreFocus: true, runNext: true });
      return;
    }
    if (e.target.closest('[data-howto-hide]')) {
      hideGuide(guide.id);
      toast('이 사용법을 숨겼어요 · 오른쪽 위 ? 단추로 다시 열어요', { icon: 'check-circle' });
      closeActive({ restoreFocus: true, runNext: true });
      return;
    }
    if (e.target.closest('[data-howto-prev]')) {
      if (idx > 0) {
        idx -= 1;
        renderSlide('prev');
      }
      return;
    }
    if (e.target.closest('[data-howto-next]')) {
      if (idx < guide.slides.length - 1) {
        idx += 1;
        renderSlide('next');
      } else {
        // 마지막 장 '시작하기'는 닫기만 한다(영구 숨김 아님)
        closeActive({ restoreFocus: true, runNext: true });
      }
    }
  });

  root.appendChild(scrim);
  activeModal = { scrim, guide, prevFocus, onKey, onAfterClose };
  renderSlide();
  document.addEventListener('keydown', onKey, true);
  return true;
}

/* ───────────────────────── 머리줄 '?' 단추 자동 삽입 ───────────────────────── */

function createTriggerButton(targetGuide, isFocusBar = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'howto-trigger';
  btn.setAttribute('data-howto-trigger', targetGuide.id);
  if (isFocusBar) btn.setAttribute('data-howto-focus-btn', '1');
  btn.setAttribute('aria-label', '사용법');
  btn.setAttribute('title', '사용법');
  btn.innerHTML = icon('question', { size: 'sm' });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openGuide(targetGuide, { triggerEl: btn });
  });
  return btn;
}

function injectHelpTrigger() {
  const path = currentPath();
  const route = matchRoute(path).route;
  const focusTop = document.getElementById('focus-top');
  const existingFocusBtn = focusTop?.querySelector('[data-howto-focus-btn]');

  // 설정 화면에서는 '?'를 누르면 앱 전체 사용법을 열어 준다.
  const guide = guideForPath(path) || (path === '/settings' ? APP_INTRO_GUIDE : null);

  if (!route || !guide) {
    existingFocusBtn?.remove();
    return;
  }

  const view = document.getElementById('view');
  const appHeader = view?.querySelector('.app-header');

  if (appHeader) {
    existingFocusBtn?.remove();
    if (appHeader.querySelector('[data-howto-trigger]')) return;
    let actions = appHeader.querySelector('.app-header__actions');
    if (!actions) {
      const row = appHeader.querySelector('.app-header__row') || appHeader;
      actions = document.createElement('div');
      actions.className = 'app-header__actions';
      row.appendChild(actions);
    }
    actions.appendChild(createTriggerButton(guide, false));
    return;
  }

  if (route.layout === 'focus' && focusTop) {
    if (existingFocusBtn) {
      if (existingFocusBtn.getAttribute('data-howto-trigger') === guide.id) return;
      existingFocusBtn.remove();
    }
    focusTop.appendChild(createTriggerButton(guide, true));
    return;
  }

  existingFocusBtn?.remove();

  // 전체 화면 카드(C1·C3) 상단/중앙 막대 오른쪽에도 자연스럽게 배치
  const fullBar = view?.querySelector('.dc3-c1__bar, .dc3-c3__mid-acts');
  if (fullBar && !fullBar.querySelector('[data-howto-trigger]')) {
    fullBar.appendChild(createTriggerButton(guide, false));
  }
}

/* ───────────────────────── 자동 표시 스케줄러 (겹침 0) ───────────────────────── */

function maybeOpenForCurrentRoute(force = false) {
  const path = currentPath();
  injectHelpTrigger();

  if (activeModal) return;
  if (!isSafeToAutoOpen(path)) return;

  const visitKey = `${path}::${document.getElementById('app')?.dataset.screen || ''}`;
  if (!force && visitKey === lastAutoCheckedKey) return;
  lastAutoCheckedKey = visitKey;

  // 1순위: 앱 첫 진입 전체 사용법
  // - 홈('/today')에서 갓 닫았을 땐 2연타 피로를 막기 위해 바로 또 띄우지 않고,
  //   구체 모드 화면(듣기·독화·놀이 등)으로 직접 들어왔을 때만 닫힌 뒤 그 화면 팝업을 이어서 띄운다.
  if (!appIntroDoneInSession && !isHidden(APP_INTRO_ID)) {
    appIntroDoneInSession = true;
    pendingAfterIntroPath = path === '/today' ? null : path;
    openGuide(APP_INTRO_GUIDE, {
      onAfterClose: () => {
        const nextPath = pendingAfterIntroPath;
        pendingAfterIntroPath = null;
        if (!nextPath || currentPath() !== nextPath) return;
        const g = guideForPath(nextPath);
        if (!g || isHidden(g.id) || !isSafeToAutoOpen(nextPath)) return;
        window.setTimeout(() => {
          if (!activeModal && currentPath() === nextPath && isSafeToAutoOpen(nextPath)) {
            openGuide(g);
          }
        }, isCalmMode() ? 0 : 120);
      },
    });
    return;
  }

  // 2순위: 현재 화면 모드별 사용법
  const g = guideForPath(path);
  if (g && !isHidden(g.id)) {
    openGuide(g);
  }
}

function scheduleCheck({ resetVisit = false, delay = 140 } = {}) {
  if (resetVisit) lastAutoCheckedKey = '';
  window.clearTimeout(autoCheckTimer);
  autoCheckTimer = window.setTimeout(() => {
    if (isLoadingVisible()) {
      watchLoadingUntilGone();
      return;
    }
    maybeOpenForCurrentRoute();
  }, delay);
}

let bodyObserver = null;
function watchLoadingUntilGone() {
  if (bodyObserver) return;
  bodyObserver = new MutationObserver(() => {
    if (!isLoadingVisible()) {
      bodyObserver.disconnect();
      bodyObserver = null;
      scheduleCheck({ resetVisit: true, delay: 140 });
    }
  });
  bodyObserver.observe(document.body, { childList: true });
}

/* ───────────────────────── 외부 API & 초기화 ───────────────────────── */

function resetAllHowto() {
  memoryHidden.clear();
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 저장소 차단 환경 무시
  }
  appIntroDoneInSession = false;
  lastAutoCheckedKey = '';
  window.dispatchEvent(new CustomEvent('liplab:howto-reset'));
}

window.liplabHowto = {
  openAppIntro(opts) { return openGuide(APP_INTRO_GUIDE, opts); },
  openForPath(path = currentPath(), opts) {
    const g = guideForPath(path) || APP_INTRO_GUIDE;
    return openGuide(g, opts);
  },
  close(opts) { closeActive(opts); },
  reset: resetAllHowto,
  getHidden() { return [...readHiddenSet()]; },
  listGuides() {
    return [
      { path: '*', id: APP_INTRO_GUIDE.id, label: APP_INTRO_GUIDE.label, slides: APP_INTRO_GUIDE.slides.length },
      ...Object.entries(SCREEN_GUIDES).map(([path, g]) => ({
        path, id: g.id, label: g.label, slides: g.slides.length,
      })),
    ];
  },
};

function attachViewObserver() {
  const view = document.getElementById('view');
  if (view) {
    if (view.dataset.howtoObserved) return;
    view.dataset.howtoObserved = '1';
    const viewObs = new MutationObserver(() => {
      injectHelpTrigger();
      if (!activeModal && !isLoadingVisible()) {
        scheduleCheck({ delay: 120 });
      }
    });
    viewObs.observe(view, { childList: true, subtree: false });
    return;
  }
  const app = document.getElementById('app');
  if (!app) return;
  const appObs = new MutationObserver(() => {
    if (document.getElementById('view')) {
      appObs.disconnect();
      attachViewObserver();
      scheduleCheck({ resetVisit: true, delay: 140 });
    }
  });
  appObs.observe(app, { childList: true, subtree: true });
}

function bootHowto() {
  window.addEventListener('hashchange', () => {
    pendingAfterIntroPath = null;
    closeActive({ instant: true, restoreFocus: false, runNext: false });
    scheduleCheck({ resetVisit: true, delay: 160 });
  });

  attachViewObserver();

  // 앱이 이미 그려졌을 수 있으므로 즉시 한 번 예약
  scheduleCheck({ resetVisit: true, delay: 200 });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootHowto, { once: true });
} else {
  bootHowto();
}
