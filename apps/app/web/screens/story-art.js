// 스토리 모드 2D 평면 일러스트 모듈 (시즌 6종 표지 · 화자 2D 인물 얼굴 · 완주 배지 · 장면 그림)
// - 사람 그림은 머리와 어깨를 밀착(틈 없음), 소품은 인물 비율에 맞게 정돈한다.

export function ensureStoryCSS() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('liplab-story-css')) return;
  const link = document.createElement('link');
  link.id = 'liplab-story-css';
  link.rel = 'stylesheet';
  link.href = './story.css';
  document.head.appendChild(link);
}

export const SEASON_PALETTES = {
  1: { bg: 'linear-gradient(145deg,#EEF2FA 0%,#DCE5F5 100%)', accent: '#1D4ED8', soft: '#E8EFFD', ink: '#1E3A5F' },
  2: { bg: 'linear-gradient(145deg,#FFF1F5 0%,#FCE0EA 100%)', accent: '#BE185D', soft: '#FCE7F3', ink: '#6B183B' },
  3: { bg: 'linear-gradient(145deg,#FFF8EB 0%,#FCE8C5 100%)', accent: '#B45309', soft: '#FEF3C7', ink: '#6B3410' },
  4: { bg: 'linear-gradient(145deg,#EFF8FF 0%,#D8EEFF 100%)', accent: '#0369A1', soft: '#E0F2FE', ink: '#0C4A6E' },
  5: { bg: 'linear-gradient(145deg,#ECFDF5 0%,#D1FAE5 100%)', accent: '#047857', soft: '#D1FAE5', ink: '#064E3B' },
  6: { bg: 'linear-gradient(145deg,#FEFCE8 0%,#FEF08A 100%)', accent: '#A16207', soft: '#FEF9C3', ink: '#5C3D0E' },
};

/** 시즌별 큰 2D 표지 일러스트 (viewBox 320x200) */
export function seasonCoverArt(seasonNum, { cls = '' } = {}) {
  const n = Number(seasonNum) || 1;
  switch (n) {
    case 1: // 셜록 홈즈: 밝은 런던 아침 안개 · 가로등 · 황동 돋보기 · 베이커가
      return `<svg class="st-cover-svg ${cls}" viewBox="0 0 320 200" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="st1-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#DBEAFE"/>
            <stop offset="62%" stop-color="#EFF6FF"/>
            <stop offset="100%" stop-color="#FEF3C7"/>
          </linearGradient>
          <radialGradient id="st1-lamp" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stop-color="#FEF08A" stop-opacity="0.9"/>
            <stop offset="55%" stop-color="#F59E0B" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="320" height="200" rx="18" fill="url(#st1-sky)"/>
        <!-- 런던 건물 실루엣 (밝은 수채 톤) -->
        <path d="M0 156 L0 106 L28 106 L28 84 L58 84 L58 118 L86 118 L86 68 L98 44 L110 68 L110 118 L148 118 L148 92 L192 92 L192 124 L236 124 L236 96 L282 96 L282 114 L320 114 L320 156 Z" fill="#94A3B8" opacity="0.45"/>
        <!-- 시계탑 불빛 -->
        <circle cx="98" cy="74" r="6" fill="#F59E0B" opacity="0.88"/>
        <!-- 안개 띠 -->
        <path d="M-10 150 Q 60 132 130 146 T 270 142 T 340 148 L340 200 L-10 200 Z" fill="#CBD5E1" opacity="0.45"/>
        <path d="M-10 168 Q 85 154 170 166 T 340 162 L340 200 L-10 200 Z" fill="#FFFFFF" opacity="0.62"/>
        <!-- 가스 가로등 -->
        <circle cx="62" cy="76" r="44" fill="url(#st1-lamp)"/>
        <rect x="60" y="84" width="4" height="92" fill="#334155"/>
        <path d="M52 84 L72 84 L68 68 L56 68 Z" fill="#FDE68A" stroke="#334155" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M54 68 L62 60 L70 68 Z" fill="#334155"/>
        <!-- 황동 돋보기 (주인공 오브젝트) -->
        <g transform="translate(154,32)">
          <rect x="76" y="76" width="14" height="54" rx="7" transform="rotate(-42 83 103)" fill="#B45309" stroke="#FEF3C7" stroke-width="2"/>
          <circle cx="48" cy="48" r="40" fill="#1D4ED8" fill-opacity="0.1"/>
          <circle cx="46" cy="46" r="38" fill="#FFFFFF" fill-opacity="0.58" stroke="#D97706" stroke-width="7"/>
          <circle cx="46" cy="46" r="32" stroke="#F59E0B" stroke-width="1.8" opacity="0.7"/>
          <path d="M26 32 Q 36 20 52 22" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" opacity="0.9"/>
          <!-- 돋보기 속 발자국 단서 -->
          <ellipse cx="42" cy="46" rx="5.5" ry="9" transform="rotate(-18 42 46)" fill="#1D4ED8" opacity="0.72"/>
          <circle cx="46" cy="59" r="3.6" fill="#1D4ED8" opacity="0.72"/>
        </g>
        <!-- 221B 작은 명판 -->
        <rect x="18" y="160" width="54" height="22" rx="6" fill="#FFFFFF" fill-opacity="0.9" stroke="#CBD5E1"/>
        <text x="45" y="175" text-anchor="middle" fill="#1E3A5F" font-size="11" font-weight="800" font-family="Pretendard Variable, sans-serif">221B</text>
      </svg>`;

    case 2: // 춘향전: 밝은 남원 광한루 봄날 · 햇살 · 그네
      return `<svg class="st-cover-svg ${cls}" viewBox="0 0 320 200" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="st2-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FFE4EC"/>
            <stop offset="58%" stop-color="#FFF1F5"/>
            <stop offset="100%" stop-color="#FEF3C7"/>
          </linearGradient>
        </defs>
        <rect width="320" height="200" rx="18" fill="url(#st2-sky)"/>
        <!-- 따뜻한 봄 햇살/달 -->
        <circle cx="236" cy="64" r="36" fill="#FFFFFF" opacity="0.92"/>
        <circle cx="236" cy="64" r="46" fill="#FDE68A" opacity="0.32"/>
        <!-- 멀리 산과 연못 (밝은 톤) -->
        <path d="M0 154 Q 80 126 168 148 T 320 144 L320 200 L0 200 Z" fill="#F9A8D4" opacity="0.45"/>
        <path d="M0 168 Q 120 158 220 170 T 320 164 L320 200 L0 200 Z" fill="#F472B6" opacity="0.32"/>
        <!-- 버드나무 가지 -->
        <path d="M0 16 Q 74 20 132 0" stroke="#475569" stroke-width="5" stroke-linecap="round"/>
        <path d="M32 14 Q 26 56 38 92" stroke="#16A34A" stroke-width="2.2" opacity="0.48" stroke-linecap="round"/>
        <path d="M56 12 Q 50 48 60 80" stroke="#16A34A" stroke-width="2.2" opacity="0.38" stroke-linecap="round"/>
        <!-- 그네 줄과 발판 -->
        <line x1="126" y1="0" x2="148" y2="136" stroke="#B45309" stroke-width="2.4" opacity="0.72"/>
        <line x1="162" y1="0" x2="180" y2="136" stroke="#B45309" stroke-width="2.4" opacity="0.72"/>
        <rect x="138" y="134" width="52" height="8" rx="4" fill="#B45309"/>
        <!-- 그네 위의 춘향 한복 실루엣 (머리-어깨 밀착) -->
        <g transform="translate(148,74)">
          <circle cx="16" cy="14" r="9" fill="#334155"/>
          <circle cx="8" cy="18" r="4" fill="#334155"/>
          <path d="M8 23 Q 16 20 24 23 L27 38 L6 38 Z" fill="#FDE68A"/>
          <path d="M6 37 L28 37 L38 64 Q 16 68 -4 62 Z" fill="#E11D48"/>
          <path d="M12 29 Q 16 32 22 29" stroke="#E11D48" stroke-width="2.2" stroke-linecap="round"/>
        </g>
        <!-- 광한루 처마 실루엣 -->
        <path d="M232 152 L252 132 L320 132 L320 152 Z" fill="#9D174D" opacity="0.7"/>
        <rect x="256" y="152" width="6" height="32" fill="#9D174D" opacity="0.7"/>
        <rect x="296" y="152" width="6" height="32" fill="#9D174D" opacity="0.7"/>
        <!-- 꽃잎 -->
        <circle cx="94" cy="64" r="3.5" fill="#F43F5E" opacity="0.55"/>
        <circle cx="198" cy="108" r="3" fill="#F43F5E" opacity="0.5"/>
        <circle cx="76" cy="122" r="3" fill="#FB7185" opacity="0.5"/>
      </svg>`;

    case 3: // 흥부전: 갈라지는 황금 박 · 제비 두 마리 · 기와/초가
      return `<svg class="st-cover-svg ${cls}" viewBox="0 0 320 200" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="st3-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FFF4D6"/>
            <stop offset="65%" stop-color="#FDE2A8"/>
            <stop offset="100%" stop-color="#F7C97E"/>
          </linearGradient>
        </defs>
        <rect width="320" height="200" rx="18" fill="url(#st3-sky)"/>
        <!-- 따뜻한 햇살 원 -->
        <circle cx="258" cy="52" r="28" fill="#FFFBEB" opacity="0.85"/>
        <!-- 초가지붕 언덕 -->
        <path d="M0 162 Q 90 138 180 156 T 320 148 L320 200 L0 200 Z" fill="#D97706" opacity="0.28"/>
        <path d="M0 176 Q 130 164 320 174 L320 200 L0 200 Z" fill="#92400E" opacity="0.35"/>
        <!-- 반으로 갈라지는 커다란 박 -->
        <g transform="translate(96,68)">
          <!-- 금빛 광채 -->
          <path d="M62 56 L42 6 L64 46 L86 4 L68 56 Z" fill="#FEF08A" opacity="0.9"/>
          <!-- 왼쪽 박 반쪽 -->
          <path d="M12 68 C 12 34, 34 18, 58 20 L52 96 C 28 96, 12 86, 12 68 Z" fill="#F59E0B" stroke="#78350F" stroke-width="2.5"/>
          <path d="M52 24 L47 92" stroke="#FEF3C7" stroke-width="5" stroke-linecap="round"/>
          <!-- 오른쪽 박 반쪽 -->
          <path d="M116 68 C 116 34, 94 18, 70 20 L76 96 C 100 96, 116 86, 116 68 Z" fill="#EA580C" stroke="#78350F" stroke-width="2.5"/>
          <path d="M76 24 L81 92" stroke="#FEF3C7" stroke-width="5" stroke-linecap="round"/>
          <!-- 엽전/금빛 반짝임 -->
          <circle cx="64" cy="36" r="8" fill="#FACC15" stroke="#92400E" stroke-width="2"/>
          <rect x="61.5" y="33.5" width="5" height="5" fill="#92400E"/>
          <circle cx="48" cy="18" r="4" fill="#FFFFFF" opacity="0.9"/>
          <circle cx="82" cy="14" r="3.5" fill="#FFFFFF" opacity="0.9"/>
        </g>
        <!-- 제비 두 마리 -->
        <path d="M56 64 Q 68 52 80 62 Q 70 64 62 72 Q 58 67 56 64 Z" fill="#1E293B"/>
        <path d="M214 48 Q 228 36 242 48 Q 230 50 222 58 Q 218 52 214 48 Z" fill="#1E293B"/>
      </svg>`;

    case 4: // 80일간의 세계일주: 열기구 · 회중시계 · 지구 항로
      return `<svg class="st-cover-svg ${cls}" viewBox="0 0 320 200" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="st4-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#BAE6FD"/>
            <stop offset="100%" stop-color="#EFF6FF"/>
          </linearGradient>
        </defs>
        <rect width="320" height="200" rx="18" fill="url(#st4-sky)"/>
        <!-- 구름 -->
        <path d="M24 148 Q 42 132 64 144 Q 82 136 96 150 L24 150 Z" fill="#FFFFFF" opacity="0.88"/>
        <path d="M214 66 Q 232 52 252 62 Q 268 56 282 68 L214 68 Z" fill="#FFFFFF" opacity="0.82"/>
        <!-- 지구 곡선과 점선 항로 -->
        <circle cx="160" cy="242" r="102" fill="#38BDF8" opacity="0.35"/>
        <path d="M36 168 Q 160 112 284 154" stroke="#0369A1" stroke-width="2.4" stroke-dasharray="6 6" fill="none"/>
        <!-- 열기구 -->
        <g transform="translate(94,22)">
          <ellipse cx="44" cy="46" rx="34" ry="38" fill="#0284C7"/>
          <path d="M44 8 C 58 14, 58 78, 44 84 C 30 78, 30 14, 44 8 Z" fill="#F59E0B"/>
          <path d="M22 24 Q 44 32 66 24" stroke="#FFFFFF" stroke-width="3" opacity="0.85"/>
          <line x1="32" y1="82" x2="36" y2="98" stroke="#475569" stroke-width="2"/>
          <line x1="56" y1="82" x2="52" y2="98" stroke="#475569" stroke-width="2"/>
          <rect x="33" y="98" width="22" height="14" rx="4" fill="#92400E"/>
        </g>
        <!-- 황동 회중시계 -->
        <g transform="translate(208,92)">
          <circle cx="34" cy="38" r="28" fill="#FFFFFF" stroke="#D97706" stroke-width="5"/>
          <rect x="29" y="4" width="10" height="8" rx="3" fill="#D97706"/>
          <line x1="34" y1="38" x2="34" y2="22" stroke="#0F172A" stroke-width="2.6" stroke-linecap="round"/>
          <line x1="34" y1="38" x2="46" y2="42" stroke="#0284C7" stroke-width="2.4" stroke-linecap="round"/>
          <circle cx="34" cy="38" r="3" fill="#0F172A"/>
        </g>
      </svg>`;

    case 5: // 톰 소여의 모험: 미시시피 강 뗏목 · 지도 · 햇살
      return `<svg class="st-cover-svg ${cls}" viewBox="0 0 320 200" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="st5-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#D1FAE5"/>
            <stop offset="55%" stop-color="#ECFDF5"/>
            <stop offset="100%" stop-color="#6EE7B7"/>
          </linearGradient>
        </defs>
        <rect width="320" height="200" rx="18" fill="url(#st5-sky)"/>
        <!-- 언덕과 나무 -->
        <path d="M0 124 Q 78 96 156 122 T 320 112 L320 200 L0 200 Z" fill="#10B981" opacity="0.34"/>
        <!-- 미시시피 강 -->
        <path d="M0 144 Q 90 128 176 146 T 320 138 L320 200 L0 200 Z" fill="#0284C7" opacity="0.62"/>
        <path d="M24 166 Q 74 160 120 168" stroke="#E0F2FE" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>
        <path d="M196 174 Q 246 168 290 176" stroke="#E0F2FE" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>
        <!-- 나무 뗏목과 깃발 -->
        <g transform="translate(86,92)">
          <rect x="10" y="54" width="94" height="14" rx="5" fill="#92400E" stroke="#78350F" stroke-width="2"/>
          <line x1="34" y1="54" x2="34" y2="68" stroke="#78350F" stroke-width="2"/>
          <line x1="60" y1="54" x2="60" y2="68" stroke="#78350F" stroke-width="2"/>
          <line x1="84" y1="54" x2="84" y2="68" stroke="#78350F" stroke-width="2"/>
          <rect x="54" y="8" width="4" height="48" fill="#78350F"/>
          <path d="M58 10 L96 22 L58 34 Z" fill="#F59E0B"/>
        </g>
        <!-- 보물 지도 조각 -->
        <g transform="translate(216,32) rotate(8)">
          <rect width="66" height="52" rx="8" fill="#FEF3C7" stroke="#B45309" stroke-width="2.2"/>
          <path d="M12 38 Q 28 24 44 26" stroke="#B45309" stroke-width="2" stroke-dasharray="4 4"/>
          <path d="M44 16 L54 26 M54 16 L44 26" stroke="#DC2626" stroke-width="3" stroke-linecap="round"/>
        </g>
      </svg>`;

    default: // 시즌6 봄봄: 노란 동백꽃 · 돌담길 · 키재기 눈금
      return `<svg class="st-cover-svg ${cls}" viewBox="0 0 320 200" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="st6-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FEF9C3"/>
            <stop offset="65%" stop-color="#FEF08A"/>
            <stop offset="100%" stop-color="#D9F99D"/>
          </linearGradient>
        </defs>
        <rect width="320" height="200" rx="18" fill="url(#st6-sky)"/>
        <!-- 봄 언덕과 돌담 -->
        <path d="M0 148 Q 100 122 206 144 T 320 134 L320 200 L0 200 Z" fill="#84CC16" opacity="0.35"/>
        <rect x="0" y="156" width="320" height="44" fill="#A16207" opacity="0.22"/>
        <!-- 키재기 나무 막대 -->
        <g transform="translate(128,36)">
          <rect x="0" y="0" width="22" height="136" rx="6" fill="#B45309"/>
          <line x1="0" y1="24" x2="12" y2="24" stroke="#FEF9C3" stroke-width="2.6"/>
          <line x1="0" y1="48" x2="16" y2="48" stroke="#FEF9C3" stroke-width="2.6"/>
          <line x1="0" y1="72" x2="12" y2="72" stroke="#FEF9C3" stroke-width="2.6"/>
          <line x1="0" y1="96" x2="16" y2="96" stroke="#FEF9C3" stroke-width="2.6"/>
          <line x1="0" y1="120" x2="12" y2="120" stroke="#FEF9C3" stroke-width="2.6"/>
        </g>
        <!-- 노란 동백꽃 가지 -->
        <path d="M28 118 Q 76 74 118 58" stroke="#713F12" stroke-width="4" stroke-linecap="round"/>
        <circle cx="68" cy="84" r="14" fill="#FACC15" stroke="#CA8A04" stroke-width="2"/>
        <circle cx="68" cy="84" r="5" fill="#EA580C"/>
        <circle cx="102" cy="62" r="11" fill="#FDE047" stroke="#CA8A04" stroke-width="2"/>
        <circle cx="102" cy="62" r="4" fill="#EA580C"/>
        <!-- 오른쪽 꽃송이 -->
        <path d="M296 130 Q 254 88 210 74" stroke="#713F12" stroke-width="4" stroke-linecap="round"/>
        <circle cx="242" cy="88" r="13" fill="#FACC15" stroke="#CA8A04" stroke-width="2"/>
        <circle cx="242" cy="88" r="4.5" fill="#EA580C"/>
        <circle cx="212" cy="72" r="9.5" fill="#FDE047" stroke="#CA8A04" stroke-width="2"/>
      </svg>`;
  }
}

const CHAR_STYLES = {
  // 시즌 1 셜록 홈즈
  s1_holmes:   { bg: '#DBEAFE', skin: '#F7D8BE', hair: '#27272A', coat: '#1E3A5F', accent: '#F59E0B', hat: 'deerstalker' },
  s1_watson:   { bg: '#E0F2FE', skin: '#F6D6BA', hair: '#78350F', coat: '#334155', accent: '#B45309', mustache: true },
  s1_hudson:   { bg: '#FEF3C7', skin: '#F6D8C0', hair: '#94A3B8', coat: '#6D28D9', accent: '#FDE68A', bun: true },
  s1_wilson:   { bg: '#FFEDD5', skin: '#F6D1B8', hair: '#C2410C', coat: '#7C2D12', accent: '#FDBA74', mustache: true },
  s1_jones:    { bg: '#E2E8F0', skin: '#F3CFAF', hair: '#475569', coat: '#1E293B', accent: '#94A3B8', hat: 'cap' },
  s1_spalding: { bg: '#F1F5F9', skin: '#F2D4BA', hair: '#1E293B', coat: '#374151', accent: '#64748B', hat: 'cap' },
  s1_baker:    { bg: '#FEF9C3', skin: '#F5D2B5', hair: '#57534E', coat: '#44403C', accent: '#D97706', hat: 'bowler' },
  s1_merchant: { bg: '#DCFCE7', skin: '#F2CCAC', hair: '#4B5563', coat: '#166534', accent: '#BBF7D0' },
  s1_ryder:    { bg: '#F3E8FF', skin: '#F6D6BD', hair: '#3F3F46', coat: '#4C1D95', accent: '#DDD6FE' },
  s1_helen:    { bg: '#FCE7F3', skin: '#F9DFC8', hair: '#5C3A21', coat: '#9D174D', accent: '#FBCFE8', longHair: true },
  s1_roylott:  { bg: '#FEE2E2', skin: '#EBC3A3', hair: '#52525B', coat: '#7F1D1D', accent: '#FCA5A5', mustache: true },
  s1_king:     { bg: '#EDE9FE', skin: '#F4D1B4', hair: '#312E81', coat: '#312E81', accent: '#FACC15', mask: true },
  s1_irene:    { bg: '#FCE7F3', skin: '#FAE1CA', hair: '#3B1D14', coat: '#BE185D', accent: '#FDE68A', longHair: true },
  s1_youth:    { bg: '#E0E7FF', skin: '#F7DBC2', hair: '#1E293B', coat: '#1D4ED8', accent: '#93C5FD', hat: 'cap' },
  // 시즌 2 춘향전
  s2_chunhyang:{ bg: '#FCE7F3', skin: '#FBE2CC', hair: '#18181B', coat: '#E11D48', accent: '#FDE68A', hanbok: true, bun: true },
  s2_mongryong:{ bg: '#DBEAFE', skin: '#F7D9BF', hair: '#18181B', coat: '#1D4ED8', accent: '#BFDBFE', hanbok: true, hat: 'gat' },
  s2_bangja:   { bg: '#FEF3C7', skin: '#F3CFAF', hair: '#27272A', coat: '#B45309', accent: '#FDE68A', hanbok: true },
  s2_hyangdan: { bg: '#DCFCE7', skin: '#F9DFC8', hair: '#18181B', coat: '#059669', accent: '#A7F3D0', hanbok: true, bun: true },
  s2_wolmae:   { bg: '#F3E8FF', skin: '#F5D5BC', hair: '#475569', coat: '#7E22CE', accent: '#E9D5FF', hanbok: true, bun: true },
  s2_byeon:    { bg: '#FEE2E2', skin: '#EFC9A9', hair: '#27272A', coat: '#991B1B', accent: '#FACC15', hanbok: true, hat: 'samo', mustache: true },
  // 시즌 3 흥부전
  s3_heungbu:      { bg: '#FEF3C7', skin: '#F4D0B0', hair: '#27272A', coat: '#D97706', accent: '#FEF3C7', hanbok: true },
  s3_nolbu:        { bg: '#FEE2E2', skin: '#EEC4A0', hair: '#3F3F46', coat: '#7F1D1D', accent: '#FDE68A', hanbok: true, hat: 'gat', mustache: true },
  s3_heungbu_wife: { bg: '#DCFCE7', skin: '#F8DEC7', hair: '#1F2937', coat: '#15803D', accent: '#FEF9C3', hanbok: true, bun: true },
  s3_nolbu_wife:   { bg: '#FCE7F3', skin: '#F4D1B4', hair: '#374151', coat: '#9D174D', accent: '#FBCFE8', hanbok: true, bun: true },
  s3_peddler:      { bg: '#E0F2FE', skin: '#F8DFC8', hair: '#1E293B', coat: '#0369A1', accent: '#BAE6FD', hanbok: true, longHair: true },
  s3_trickster:    { bg: '#EDE9FE', skin: '#F1CCA8', hair: '#312E81', coat: '#4F46E5', accent: '#FACC15', hanbok: true },
};

/** 2D 평면 인물 얼굴 초상화 (머리-어깨 밀착) */
export function characterAvatar(speakerId, { size = 48, label = '' } = {}) {
  const st = CHAR_STYLES[speakerId] || {
    bg: '#E8EFFD', skin: '#F6D8BE', hair: '#27272A', coat: '#334155', accent: '#93C5FD',
  };
  const aria = label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"';

  const hatSvg = st.hat === 'deerstalker'
    ? `<path d="M16 25 Q 32 10 48 25 L52 28 Q 32 23 12 28 Z" fill="#475569"/><path d="M22 22 Q 32 14 42 22" stroke="#94A3B8" stroke-width="2" fill="none"/>`
    : st.hat === 'gat'
      ? `<rect x="10" y="21" width="44" height="4" rx="2" fill="#18181B"/><path d="M22 21 L24 10 L40 10 L42 21 Z" fill="#27272A"/>`
      : st.hat === 'samo'
        ? `<rect x="20" y="10" width="24" height="13" rx="5" fill="#1E293B"/><rect x="12" y="16" width="8" height="4" rx="2" fill="#1E293B"/><rect x="44" y="16" width="8" height="4" rx="2" fill="#1E293B"/>`
        : st.hat === 'bowler'
          ? `<path d="M18 24 Q 32 10 46 24 Z" fill="#27272A"/><rect x="14" y="22" width="36" height="4" rx="2" fill="#18181B"/>`
          : st.hat === 'cap'
            ? `<path d="M18 24 Q 32 12 46 24 Z" fill="#334155"/><path d="M18 23 L50 25 L48 28 L18 26 Z" fill="#1E293B"/>`
            : '';

  const hairBack = st.longHair
    ? `<path d="M17 26 C 15 44, 18 52, 22 54 L42 54 C 46 52, 49 44, 47 26 Z" fill="${st.hair}"/>`
    : st.bun
      ? `<circle cx="32" cy="14" r="7" fill="${st.hair}"/>`
      : '';

  const collarSvg = st.hanbok
    ? `<path d="M24 46 L32 56 L40 46" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="M25 46 L32 54 L39 46" fill="${st.accent}" opacity="0.9"/>`;

  const maskSvg = st.mask
    ? `<rect x="20" y="28" width="24" height="7" rx="3.5" fill="#1E1B4B"/>`
    : '';

  const mustacheSvg = st.mustache
    ? `<path d="M26 39 Q 32 36 38 39" stroke="${st.hair}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`
    : `<path d="M28 40 Q 32 43 36 40" stroke="#9A5B47" stroke-width="2" stroke-linecap="round" fill="none"/>`;

  return `<svg class="st-avatar" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none"${aria}>
    <rect width="64" height="64" rx="18" fill="${st.bg}"/>
    ${hairBack}
    <!-- 어깨/상의 (목과 밀착) -->
    <path d="M10 64 C 12 50, 20 45, 32 45 C 44 45, 52 50, 54 64 Z" fill="${st.coat}"/>
    <!-- 목 (얼굴과 어깨를 틈 없이 연결) -->
    <rect x="27" y="40" width="10" height="9" rx="4" fill="${st.skin}"/>
    ${collarSvg}
    <!-- 얼굴 -->
    <circle cx="32" cy="31" r="13.5" fill="${st.skin}"/>
    <!-- 머리카락 앞면 -->
    <path d="M18.5 30 C 19 20, 25 16.5, 32 16.5 C 39 16.5, 45 20, 45.5 30 C 42 25, 38 23, 32 23 C 26 23, 22 25, 18.5 30 Z" fill="${st.hair}"/>
    ${hatSvg}
    <!-- 눈 -->
    <circle cx="27" cy="32" r="1.9" fill="#1E293B"/>
    <circle cx="37" cy="32" r="1.9" fill="#1E293B"/>
    ${maskSvg}
    <!-- 볼터치 -->
    <circle cx="23.5" cy="36" r="2.2" fill="#F43F5E" opacity="0.22"/>
    <circle cx="40.5" cy="36" r="2.2" fill="#F43F5E" opacity="0.22"/>
    <!-- 입/수염 -->
    ${mustacheSvg}
  </svg>`;
}

/** 완주 배지 2D 일러스트 (시즌별) */
export function badgeArt(seasonNum, { size = 76 } = {}) {
  const n = Number(seasonNum) || 1;
  const pal = SEASON_PALETTES[n] || SEASON_PALETTES[1];
  const sym = n === 1
    ? `<circle cx="34" cy="34" r="11" stroke="#FFFFFF" stroke-width="3.5" fill="none"/><line x1="42" y1="42" x2="50" y2="50" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>`
    : n === 2
      ? `<path d="M26 42 Q 38 22 50 42 Z" fill="#FEF3C7"/><circle cx="38" cy="28" r="7" fill="#FFFFFF"/>`
      : n === 3
        ? `<path d="M24 42 C 24 28, 34 24, 38 28 C 42 24, 52 28, 52 42 C 52 50, 24 50, 24 42 Z" fill="#FEF3C7"/><circle cx="38" cy="36" r="4" fill="${pal.accent}"/>`
        : `<circle cx="38" cy="38" r="13" stroke="#FFFFFF" stroke-width="3" fill="none"/><path d="M38 25 L38 51 M25 38 L51 38" stroke="#FFFFFF" stroke-width="2.4"/>`;

  return `<svg class="st-badge-svg" width="${size}" height="${size}" viewBox="0 0 76 76" fill="none" aria-hidden="true">
    <path d="M22 54 L16 72 L30 65 L38 72 L46 65 L60 72 L54 54 Z" fill="${pal.accent}" opacity="0.32"/>
    <circle cx="38" cy="36" r="26" fill="${pal.accent}"/>
    <circle cx="38" cy="36" r="21" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="2"/>
    ${sym}
  </svg>`;
}

/** 장면 그림 목록용 2D 미니 카드 일러스트 */
export function sceneThumbArt(artId, seasonNum, { unlocked = true } = {}) {
  const n = Number(seasonNum) || 1;
  const idx = Number(String(artId || '').replace(/\D+/g, '').slice(-2)) || 1;
  const palettes = [
    ['#DBEAFE', '#93C5FD', '#F59E0B'],
    ['#FCE7F3', '#F9A8D4', '#E11D48'],
    ['#FEF3C7', '#FCD34D', '#D97706'],
    ['#E0F2FE', '#7DD3FC', '#0284C7'],
    ['#D1FAE5', '#6EE7B7', '#059669'],
    ['#FEF9C3', '#FDE047', '#CA8A04'],
  ];
  const [c1, c2, c3] = palettes[(n - 1) % palettes.length];
  const shift = (idx * 17) % 40;
  return `<svg class="st-scene-thumb" viewBox="0 0 120 76" fill="none" aria-hidden="true">
    <rect width="120" height="76" rx="12" fill="${unlocked ? c1 : '#E2E8F0'}"/>
    <path d="M0 54 Q ${35 + shift} 36 74 50 T 120 46 L120 76 L0 76 Z" fill="${unlocked ? c2 : '#CBD5E1'}"/>
    <circle cx="${26 + shift}" cy="24" r="${unlocked ? 10 : 8}" fill="${unlocked ? c3 : '#F1F5F9'}" opacity="${unlocked ? 0.92 : 0.8}"/>
    ${unlocked ? `<circle cx="${86 - shift * 0.4}" cy="34" r="3" fill="${c3}" opacity="0.65"/>` : ''}
  </svg>`;
}
