// G7 · 소리 숨은그림 — 20개 고유 2D 생활 장면 + 맞춤 사물 일러스트 + 3모드(소리 듣기 / 자막 카드 / 3D 입모양 무음) · 20장면 (games.json)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { HIDDEN_SCENES } from './play-gm2-data.js';
import { mountHead3D } from './practice-3d.js';
import { ensureGm1CSS } from './play-gm1-shared.js';
import {
  ensureGm2Css, clearStaleToasts, getBest, saveBest, speakKo, stopSpeak, playSceneSound,
  renderLipGuideHtml, updateLipGuide, celebrateHit, gentleRetry,
  renderResultScreen, bindResultScreen,
} from './play-gm2-common.js';

/* ───────── 20개 장면별 고유 배치 좌표 (각 target hint와 자연스럽게 맞춤) ───────── */
const SCENE_COORDS = {
  'game-shp-001': [{ x: 108, y: 162 }, { x: 438, y: 168 }, { x: 132, y: 72 }, { x: 294, y: 204 }], // 부엌
  'game-shp-002': [{ x: 118, y: 98 }, { x: 458, y: 110 }, { x: 356, y: 214 }, { x: 132, y: 212 }], // 거실
  'game-shp-003': [{ x: 116, y: 174 }, { x: 452, y: 74 }, { x: 318, y: 218 }, { x: 226, y: 170 }], // 카페
  'game-shp-004': [{ x: 280, y: 184 }, { x: 104, y: 84 }, { x: 446, y: 216 }, { x: 152, y: 224 }], // 공원
  'game-shp-005': [{ x: 102, y: 206 }, { x: 314, y: 164 }, { x: 190, y: 146 }, { x: 436, y: 66 }], // 지하철역
  'game-shp-006': [{ x: 108, y: 178 }, { x: 248, y: 184 }, { x: 344, y: 234 }, { x: 452, y: 182 }], // 전통시장
  'game-shp-007': [{ x: 116, y: 178 }, { x: 422, y: 178 }, { x: 268, y: 190 }, { x: 454, y: 92 }], // 도서관
  'game-shp-008': [{ x: 262, y: 72 }, { x: 104, y: 162 }, { x: 458, y: 186 }, { x: 334, y: 194 }], // 병원 대기실
  'game-shp-009': [{ x: 120, y: 188 }, { x: 426, y: 68 }, { x: 286, y: 194 }, { x: 442, y: 232 }], // 바닷가
  'game-shp-010': [{ x: 142, y: 224 }, { x: 286, y: 176 }, { x: 120, y: 78 }, { x: 448, y: 182 }], // 기차역
  'game-shp-011': [{ x: 428, y: 204 }, { x: 268, y: 234 }, { x: 106, y: 128 }, { x: 324, y: 72 }], // 가을 산
  'game-shp-012': [{ x: 104, y: 168 }, { x: 256, y: 184 }, { x: 442, y: 176 }, { x: 344, y: 222 }], // 빵집
  'game-shp-013': [{ x: 274, y: 178 }, { x: 438, y: 158 }, { x: 114, y: 178 }, { x: 198, y: 236 }], // 미용실
  'game-shp-014': [{ x: 280, y: 66 }, { x: 280, y: 178 }, { x: 434, y: 214 }, { x: 112, y: 198 }], // 학교 운동장
  'game-shp-015': [{ x: 128, y: 186 }, { x: 284, y: 226 }, { x: 448, y: 158 }, { x: 278, y: 64 }], // 마트
  'game-shp-016': [{ x: 126, y: 188 }, { x: 452, y: 126 }, { x: 286, y: 174 }, { x: 374, y: 224 }], // 버스 정류장
  'game-shp-017': [{ x: 280, y: 214 }, { x: 118, y: 186 }, { x: 446, y: 196 }, { x: 368, y: 148 }], // 캠핑장
  'game-shp-018': [{ x: 118, y: 198 }, { x: 118, y: 92 }, { x: 316, y: 158 }, { x: 446, y: 194 }], // 세탁실
  'game-shp-019': [{ x: 276, y: 204 }, { x: 118, y: 196 }, { x: 434, y: 216 }, { x: 432, y: 74 }], // 체육관
  'game-shp-020': [{ x: 278, y: 228 }, { x: 132, y: 202 }, { x: 440, y: 164 }, { x: 144, y: 74 }], // 겨울 마당
};

const SCENE_ACCENTS = {
  'game-shp-001': '#0F766E', 'game-shp-002': '#155DFC', 'game-shp-003': '#B45309', 'game-shp-004': '#15803D',
  'game-shp-005': '#1D4ED8', 'game-shp-006': '#C93B0B', 'game-shp-007': '#0E7490', 'game-shp-008': '#0F766E',
  'game-shp-009': '#0284C7', 'game-shp-010': '#334155', 'game-shp-011': '#C2410C', 'game-shp-012': '#B45309',
  'game-shp-013': '#BE185D', 'game-shp-014': '#16A34A', 'game-shp-015': '#2563EB', 'game-shp-016': '#0369A1',
  'game-shp-017': '#9A3412', 'game-shp-018': '#0284C7', 'game-shp-019': '#D97706', 'game-shp-020': '#1E40AF',
};

/* ───────── 20개 장면별 완전히 다른 배경 일러스트 ───────── */
function renderBackdrop(scene) {
  const id = scene.id;
  switch (id) {
    case 'game-shp-001': // 아침 부엌
      return `<rect width="560" height="184" fill="#FFFBF0"/>
        <line x1="0" y1="128" x2="560" y2="128" stroke="#EFE4CC" stroke-width="1.5"/>
        <line x1="0" y1="154" x2="560" y2="154" stroke="#EFE4CC" stroke-width="1.5"/>
        <rect y="184" width="560" height="136" fill="#F4E5C8"/>
        <path d="M58 0 H156 L172 34 H42 Z" fill="#CBD5E1"/>
        <rect x="234" y="18" width="148" height="102" rx="14" fill="#BAE6FD" stroke="#FFFFFF" stroke-width="7"/>
        <circle cx="348" cy="44" r="14" fill="#FEF08A"/>
        <circle cx="268" cy="96" r="20" fill="#86EFAC"/>
        <line x1="308" y1="18" x2="308" y2="120" stroke="#FFFFFF" stroke-width="4"/>
        <rect x="404" y="16" width="132" height="72" rx="12" fill="#E3D0B1"/>
        <rect x="20" y="176" width="520" height="22" rx="8" fill="#CBB38E"/>
        <rect x="28" y="198" width="504" height="96" rx="12" fill="#FFFFFF" fill-opacity="0.82"/>
        <rect x="50" y="174" width="118" height="10" rx="4" fill="#334155"/>`;

    case 'game-shp-002': // 비 오는 거실
      return `<rect width="560" height="196" fill="#EEF2F9"/>
        <rect y="196" width="560" height="124" fill="#DDD2C2"/>
        <rect x="46" y="24" width="148" height="124" rx="14" fill="#64748B" stroke="#FFFFFF" stroke-width="7"/>
        <path d="M74 44 l-8 22 M108 38 l-8 24 M144 50 l-8 22 M92 86 l-8 24 M134 94 l-8 22" stroke="#BAE6FD" stroke-width="2.5" stroke-linecap="round"/>
        <rect x="218" y="140" width="194" height="62" rx="20" fill="#93C5FD"/>
        <rect x="208" y="168" width="214" height="36" rx="12" fill="#60A5FA"/>
        <rect x="230" y="42" width="76" height="58" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="3"/>
        <circle cx="268" cy="70" r="16" fill="#FEF3C7"/>
        <rect x="424" y="34" width="96" height="162" rx="8" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="3"/>
        <ellipse cx="280" cy="264" rx="146" ry="26" fill="#E0E7FF"/>`;

    case 'game-shp-003': // 동네 카페
      return `<rect width="560" height="190" fill="#FFF7ED"/>
        <rect y="190" width="560" height="130" fill="#EBD5BE"/>
        <rect x="40" y="22" width="166" height="64" rx="10" fill="#1E293B"/>
        <line x1="60" y1="44" x2="146" y2="44" stroke="#FDE68A" stroke-width="4" stroke-linecap="round"/>
        <line x1="60" y1="62" x2="122" y2="62" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
        <circle cx="280" cy="36" r="16" fill="#F59E0B" fill-opacity="0.28"/>
        <line x1="280" y1="0" x2="280" y2="26" stroke="#92400E" stroke-width="3"/>
        <rect x="398" y="20" width="124" height="166" rx="10" fill="#E0F2FE" stroke="#92400E" stroke-width="5"/>
        <rect x="28" y="168" width="266" height="44" rx="12" fill="#92400E"/>
        <rect x="24" y="162" width="274" height="14" rx="6" fill="#D97706"/>
        <ellipse cx="322" cy="244" rx="76" ry="18" fill="#FFFFFF" stroke="#D97706" stroke-width="3"/>`;

    case 'game-shp-004': // 아침 공원 산책로
      return `<rect width="560" height="164" fill="#E0F2FE"/>
        <circle cx="476" cy="48" r="24" fill="#FEF08A"/>
        <path d="M0 154 Q140 108 280 148 T560 138 L560 320 L0 320 Z" fill="#86EFAC"/>
        <path d="M0 186 Q150 156 300 184 T560 176 L560 320 L0 320 Z" fill="#BBF7D0"/>
        <path d="M370 320 Q414 236 474 166" fill="none" stroke="#F8FAFC" stroke-width="44" stroke-linecap="round"/>
        <rect x="78" y="96" width="14" height="72" rx="5" fill="#92400E"/>
        <circle cx="85" cy="78" r="40" fill="#16A34A" fill-opacity="0.78"/>
        <rect x="344" y="144" width="68" height="16" rx="5" fill="#B45309"/>`;

    case 'game-shp-005': // 분주한 지하철역
      return `<rect width="560" height="182" fill="#E2E8F0"/>
        <rect y="182" width="560" height="138" fill="#CBD5E1"/>
        <rect x="0" y="180" width="560" height="14" fill="#FACC15"/>
        <rect x="20" y="20" width="240" height="32" rx="16" fill="#1D4ED8"/>
        <line x1="40" y1="36" x2="240" y2="36" stroke="#FFFFFF" stroke-width="4" stroke-dasharray="18 10"/>
        <rect x="234" y="88" width="166" height="92" rx="8" fill="#F8FAFC" stroke="#64748B" stroke-width="4"/>
        <line x1="317" y1="88" x2="317" y2="180" stroke="#94A3B8" stroke-width="3"/>
        <rect x="424" y="0" width="28" height="182" fill="#94A3B8"/>`;

    case 'game-shp-006': // 전통시장 골목
      return `<rect width="560" height="164" fill="#FEF3C7"/>
        <rect y="164" width="560" height="156" fill="#E2E8F0"/>
        <path d="M0 0 H560 V54 Q490 74 420 54 T280 54 T140 54 T0 54 Z" fill="#EA580C" fill-opacity="0.82"/>
        <rect x="24" y="126" width="154" height="94" rx="12" fill="#FED7AA" stroke="#C2410C" stroke-width="3"/>
        <rect x="196" y="132" width="124" height="88" rx="12" fill="#DCFCE7" stroke="#15803D" stroke-width="3"/>
        <rect x="386" y="126" width="152" height="94" rx="12" fill="#FFEDD5" stroke="#B45309" stroke-width="3"/>
        <line x1="280" y1="224" x2="280" y2="320" stroke="#CBD5E1" stroke-width="40"/>`;

    case 'game-shp-007': // 조용한 도서관
      return `<rect width="560" height="188" fill="#F8FAFC"/>
        <rect y="188" width="560" height="132" fill="#E5DEC9"/>
        <rect x="24" y="24" width="168" height="162" rx="10" fill="#B45309"/>
        <rect x="36" y="38" width="144" height="24" rx="4" fill="#FEF3C7"/>
        <rect x="36" y="72" width="144" height="24" rx="4" fill="#DBEAFE"/>
        <rect x="36" y="106" width="144" height="24" rx="4" fill="#DCFCE7"/>
        <rect x="36" y="140" width="144" height="24" rx="4" fill="#FCE7F3"/>
        <rect x="214" y="28" width="148" height="92" rx="12" fill="#E0F2FE" stroke="#FFFFFF" stroke-width="6"/>
        <rect x="196" y="178" width="336" height="24" rx="8" fill="#D6C7A9"/>`;

    case 'game-shp-008': // 동네 병원 대기실
      return `<rect width="560" height="190" fill="#F0FDFA"/>
        <rect y="190" width="560" height="130" fill="#E2E8F0"/>
        <rect x="44" y="76" width="122" height="114" rx="10" fill="#CCFBF1" stroke="#0F766E" stroke-width="4"/>
        <rect x="192" y="36" width="146" height="68" rx="12" fill="#0F172A"/>
        <rect x="210" y="156" width="176" height="58" rx="12" fill="#FFFFFF" stroke="#99F6E4" stroke-width="3"/>
        <rect x="220" y="148" width="156" height="14" rx="6" fill="#0F766E"/>
        <rect x="424" y="114" width="70" height="98" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="3"/>`;

    case 'game-shp-009': // 바닷가 모래사장
      return `<rect width="560" height="142" fill="#BAE6FD"/>
        <circle cx="94" cy="48" r="24" fill="#FEF08A"/>
        <rect y="142" width="560" height="72" fill="#38BDF8"/>
        <path d="M0 198 Q140 176 280 198 T560 192 L560 320 L0 320 Z" fill="#FEF3C7"/>
        <path d="M0 174 Q70 162 140 174 T280 174 T420 174 T560 174" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>`;

    case 'game-shp-010': // 기차역 대합실
      return `<rect width="560" height="184" fill="#F1F5F9"/>
        <rect y="184" width="560" height="136" fill="#CBD5E1"/>
        <path d="M0 0 L140 42 H420 L560 0 Z" fill="#94A3B8" fill-opacity="0.35"/>
        <rect x="194" y="24" width="172" height="54" rx="10" fill="#1E293B"/>
        <rect x="210" y="38" width="74" height="10" rx="4" fill="#FACC15"/>
        <rect x="210" y="54" width="118" height="8" rx="4" fill="#94A3B8"/>
        <rect x="218" y="136" width="136" height="68" rx="12" fill="#FFFFFF" stroke="#64748B" stroke-width="3"/>
        <rect x="404" y="96" width="88" height="118" rx="10" fill="#DBEAFE" stroke="#3B82F6" stroke-width="3"/>`;

    case 'game-shp-011': // 가을 산 등산로
      return `<rect width="560" height="148" fill="#FEF3C7"/>
        <path d="M0 164 L148 64 L310 156 L444 76 L560 152 L560 320 L0 320 Z" fill="#FDBA74"/>
        <path d="M0 196 Q170 154 340 196 T560 182 L560 320 L0 320 Z" fill="#FED7AA"/>
        <path d="M356 172 Q420 218 486 320 L388 320 Q356 238 356 172 Z" fill="#38BDF8" fill-opacity="0.68"/>
        <rect x="88" y="96" width="18" height="102" rx="6" fill="#78350F"/>
        <circle cx="97" cy="76" r="38" fill="#EA580C" fill-opacity="0.82"/>`;

    case 'game-shp-012': // 동네 빵집 아침
      return `<rect width="560" height="184" fill="#FFFBEB"/>
        <rect y="184" width="560" height="136" fill="#FDE68A" fill-opacity="0.5"/>
        <path d="M0 0 H560 V34 Q510 52 460 34 T360 34 T260 34 T160 34 T60 34 T0 34 Z" fill="#B45309"/>
        <rect x="34" y="94" width="132" height="106" rx="14" fill="#78350F"/>
        <rect x="52" y="116" width="96" height="58" rx="8" fill="#F59E0B" fill-opacity="0.45"/>
        <rect x="188" y="142" width="166" height="72" rx="14" fill="#FFFFFF" stroke="#D97706" stroke-width="3"/>
        <rect x="380" y="148" width="150" height="66" rx="12" fill="#FEF3C7" stroke="#B45309" stroke-width="3"/>`;

    case 'game-shp-013': // 동네 미용실
      return `<rect width="560" height="192" fill="#FDF2F8"/>
        <rect y="192" width="560" height="128" fill="#E2E8F0"/>
        <rect x="64" y="34" width="102" height="124" rx="34" fill="#EFF6FF" stroke="#BE185D" stroke-width="4"/>
        <rect x="224" y="34" width="102" height="124" rx="34" fill="#EFF6FF" stroke="#BE185D" stroke-width="4"/>
        <rect x="384" y="34" width="102" height="124" rx="34" fill="#EFF6FF" stroke="#BE185D" stroke-width="4"/>
        <rect x="36" y="174" width="488" height="18" rx="8" fill="#FFFFFF"/>`;

    case 'game-shp-014': // 학교 운동장
      return `<rect width="560" height="138" fill="#DBEAFE"/>
        <rect x="128" y="42" width="304" height="96" rx="10" fill="#FEF3C7" stroke="#D97706" stroke-width="3"/>
        <rect x="152" y="64" width="44" height="30" rx="4" fill="#BAE6FD"/>
        <rect x="258" y="64" width="44" height="30" rx="4" fill="#BAE6FD"/>
        <rect x="364" y="64" width="44" height="30" rx="4" fill="#BAE6FD"/>
        <rect y="138" width="560" height="182" fill="#E7D7B9"/>
        <ellipse cx="280" cy="228" rx="224" ry="64" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-dasharray="14 10"/>`;

    case 'game-shp-015': // 동네 마트 계산대
      return `<rect width="560" height="182" fill="#EFF6FF"/>
        <rect y="182" width="560" height="138" fill="#E2E8F0"/>
        <rect x="42" y="156" width="176" height="58" rx="12" fill="#1E293B"/>
        <rect x="52" y="166" width="156" height="16" rx="6" fill="#475569"/>
        <rect x="394" y="62" width="128" height="146" rx="12" fill="#DBEAFE" stroke="#2563EB" stroke-width="4"/>
        <line x1="458" y1="62" x2="458" y2="208" stroke="#2563EB" stroke-width="3"/>
        <rect x="220" y="16" width="120" height="28" rx="14" fill="#2563EB"/>`;

    case 'game-shp-016': // 비 오는 버스 정류장
      return `<rect width="560" height="180" fill="#CBD5E1"/>
        <path d="M58 24 l-8 24 M142 18 l-8 24 M230 28 l-8 24 M340 20 l-8 24 M454 26 l-8 24 M518 40 l-8 24" stroke="#60A5FA" stroke-width="2.5" stroke-linecap="round"/>
        <rect y="180" width="560" height="140" fill="#94A3B8"/>
        <rect x="206" y="84" width="194" height="18" rx="8" fill="#0369A1"/>
        <rect x="222" y="102" width="10" height="114" fill="#475569"/>
        <rect x="374" y="102" width="10" height="114" fill="#475569"/>
        <line x1="0" y1="246" x2="560" y2="246" stroke="#FFFFFF" stroke-width="4" stroke-dasharray="22 14"/>`;

    case 'game-shp-017': // 캠핑장 저녁
      return `<rect width="560" height="156" fill="#1E3A5F"/>
        <circle cx="468" cy="46" r="18" fill="#FEF08A"/>
        <circle cx="110" cy="36" r="3" fill="#FFFFFF"/><circle cx="220" cy="28" r="2.5" fill="#FFFFFF"/><circle cx="330" cy="48" r="3" fill="#FFFFFF"/>
        <path d="M0 148 L94 84 L188 148 L306 78 L424 148 L560 118 L560 320 L0 320 Z" fill="#166534"/>
        <rect y="176" width="560" height="144" fill="#14532D" fill-opacity="0.88"/>
        <polygon points="56,222 122,126 188,222" fill="#F97316"/>`;

    case 'game-shp-018': // 동네 세탁실
      return `<rect width="560" height="186" fill="#F0F9FF"/>
        <rect y="186" width="560" height="134" fill="#E0F2FE"/>
        <line x1="0" y1="124" x2="560" y2="124" stroke="#BAE6FD" stroke-width="2"/>
        <line x1="236" y1="138" x2="404" y2="138" stroke="#64748B" stroke-width="4" stroke-linecap="round"/>
        <rect x="256" y="138" width="38" height="44" rx="6" fill="#FFFFFF" stroke="#94A3B8" stroke-width="2"/>
        <rect x="336" y="138" width="42" height="48" rx="6" fill="#DBEAFE" stroke="#60A5FA" stroke-width="2"/>
        <rect x="404" y="176" width="114" height="16" rx="8" fill="#CBD5E1"/>`;

    case 'game-shp-019': // 동네 체육관
      return `<rect width="560" height="168" fill="#FFFBEB"/>
        <rect y="168" width="560" height="152" fill="#FDE68A"/>
        <line x1="0" y1="216" x2="560" y2="216" stroke="#FFFFFF" stroke-width="5"/>
        <circle cx="280" cy="216" r="46" fill="none" stroke="#FFFFFF" stroke-width="5"/>
        <rect x="38" y="34" width="110" height="72" rx="8" fill="#FFFFFF" stroke="#D97706" stroke-width="4"/>
        <rect x="372" y="42" width="122" height="58" rx="10" fill="#1E293B"/>`;

    case 'game-shp-020': // 눈 오는 겨울 마당
    default:
      return `<rect width="560" height="168" fill="#DBEAFE"/>
        <circle cx="88" cy="40" r="4" fill="#FFFFFF"/><circle cx="196" cy="54" r="3.5" fill="#FFFFFF"/><circle cx="312" cy="34" r="4.5" fill="#FFFFFF"/><circle cx="448" cy="48" r="3.5" fill="#FFFFFF"/>
        <path d="M0 176 Q140 154 280 176 T560 168 L560 320 L0 320 Z" fill="#FFFFFF"/>
        <polygon points="348,118 440,64 532,118" fill="#3B82F6"/>
        <rect x="366" y="118" width="148" height="96" rx="8" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="3"/>`;
  }
}

/* ───────── 80개 모든 사물 유형별 맞춤 SVG 일러스트 (일반 원 fallback 제거) ───────── */
function drawNaturalObject(label, x, y, accent, found, hinted) {
  const c = found ? '#16A34A' : accent;
  let art = '';

  if (/주전자|냄비/.test(label)) {
    art = `<ellipse cx="${x}" cy="${y + 18}" rx="28" ry="6" fill="#101828" fill-opacity="0.16"/>
      <path d="M${x - 24} ${y + 14} C${x - 24} ${y - 16} ${x + 24} ${y - 16} ${x + 24} ${y + 14} Z" fill="${c}"/>
      <path d="M${x - 10} ${y - 12} Q${x} ${y - 26} ${x + 10} ${y - 12}" fill="none" stroke="#1E293B" stroke-width="4" stroke-linecap="round"/>
      <path d="M${x + 22} ${y - 2} L${x + 36} ${y - 12}" stroke="${c}" stroke-width="6" stroke-linecap="round"/>`;
  } else if (/토스터|오븐|세탁기|프린터|복사기|발권기|자판기|계산대|스캐너|정수기|머신/.test(label)) {
    art = `<rect x="${x - 26}" y="${y - 20}" width="52" height="40" rx="10" fill="#FFFFFF" stroke="${c}" stroke-width="3.5"/>
      <circle cx="${x - 6}" cy="${y + 2}" r="11" fill="${c}" fill-opacity="0.2" stroke="${c}" stroke-width="2.5"/>
      <rect x="${x + 12}" y="${y - 10}" width="8" height="16" rx="3" fill="${c}"/>`;
  } else if (/시계|타이머|종|초인종|진동벨|알림|전광판|신호등/.test(label)) {
    art = `<circle cx="${x}" cy="${y}" r="25" fill="#FFFFFF" stroke="${c}" stroke-width="4.5"/>
      <circle cx="${x}" cy="${y}" r="3.5" fill="#101828"/>
      <line x1="${x}" y1="${y}" x2="${x}" y2="${y - 13}" stroke="#101828" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="${x}" y1="${y}" x2="${x + 10}" y2="${y + 5}" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
  } else if (/수도|물|분수|파도|계곡|빗물|세면대/.test(label)) {
    art = `<rect x="${x - 34}" y="${y}" width="68" height="20" rx="8" fill="#E2E8F0" stroke="#94A3B8" stroke-width="2.5"/>
      <path d="M${x - 4} ${y} V${y - 20} Q${x - 4} ${y - 30} ${x + 10} ${y - 30} Q${x + 20} ${y - 30} ${x + 20} ${y - 18}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>
      <path d="M${x + 20} ${y - 10} Q${x + 24} ${y - 2} ${x + 20} ${y + 6}" fill="none" stroke="#0284C7" stroke-width="4" stroke-linecap="round"/>`;
  } else if (/새|참새|갈매기|고양이|강아지|딱따구리|귀뚜라미/.test(label)) {
    art = `<ellipse cx="${x - 2}" cy="${y + 2}" rx="20" ry="13" fill="${c}"/>
      <circle cx="${x + 14}" cy="${y - 9}" r="10" fill="${c}"/>
      <circle cx="${x + 17}" cy="${y - 11}" r="2.5" fill="#FFFFFF"/>
      <polygon points="${x + 23},${y - 9} ${x + 31},${y - 6} ${x + 23},${y - 3}" fill="#F59E0B"/>`;
  } else if (/창문|문|개찰구|자동문|냉장고|책장|텐트/.test(label)) {
    art = `<rect x="${x - 22}" y="${y - 24}" width="44" height="48" rx="8" fill="#E0F2FE" stroke="${c}" stroke-width="3.5"/>
      <line x1="${x}" y1="${y - 24}" x2="${x}" y2="${y + 24}" stroke="${c}" stroke-width="2.5"/>
      <circle cx="${x + 12}" cy="${y + 2}" r="3.5" fill="${c}"/>`;
  } else if (/버스|열차|자전거|카트|손수레/.test(label)) {
    art = `<rect x="${x - 30}" y="${y - 16}" width="60" height="28" rx="9" fill="${c}"/>
      <rect x="${x - 22}" y="${y - 10}" width="18" height="12" rx="3" fill="#E0F2FE"/>
      <rect x="${x + 4}" y="${y - 10}" width="18" height="12" rx="3" fill="#E0F2FE"/>
      <circle cx="${x - 16}" cy="${y + 15}" r="7" fill="#101828"/>
      <circle cx="${x + 16}" cy="${y + 15}" r="7" fill="#101828"/>`;
  } else if (/선풍기|드라이어|바람/.test(label)) {
    art = `<circle cx="${x}" cy="${y - 4}" r="21" fill="#FFFFFF" stroke="${c}" stroke-width="3.5"/>
      <path d="M${x} ${y - 4} Q${x + 12} ${y - 16} ${x + 16} ${y - 2} M${x} ${y - 4} Q${x - 12} ${y - 16} ${x - 16} ${y - 2} M${x} ${y - 4} Q${x + 4} ${y + 12} ${x - 8} ${y + 12}" fill="none" stroke="${c}" stroke-width="3.5" stroke-linecap="round"/>
      <rect x="${x - 12}" y="${y + 18}" width="24" height="6" rx="3" fill="${c}"/>`;
  } else if (/컵|얼음|튀김|팬|모닥불/.test(label)) {
    art = `<path d="M${x - 18} ${y - 12} H${x + 18} L${x + 13} ${y + 20} H${x - 13} Z" fill="#FFFFFF" stroke="${c}" stroke-width="3.5"/>
      <path d="M${x - 10} ${y - 18} q4 -8 0 -14 M${x + 4} ${y - 18} q4 -8 0 -14" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
  } else if (/스피커|방송|호루라기/.test(label)) {
    art = `<polygon points="${x - 22},${y - 8} ${x + 6},${y - 20} ${x + 6},${y + 20} ${x - 22},${y + 8}" fill="${c}"/>
      <path d="M${x + 14} ${y - 10} Q${x + 24} ${y} ${x + 14} ${y + 10}" fill="none" stroke="${c}" stroke-width="3.5" stroke-linecap="round"/>`;
  } else if (/가위|집게|분무기|빗자루|빨래집게/.test(label)) {
    art = `<line x1="${x - 18}" y1="${y - 18}" x2="${x + 18}" y2="${y + 16}" stroke="${c}" stroke-width="5" stroke-linecap="round"/>
      <line x1="${x + 18}" y1="${y - 18}" x2="${x - 18}" y2="${y + 16}" stroke="#1E293B" stroke-width="5" stroke-linecap="round"/>
      <circle cx="${x}" cy="${y - 1}" r="5" fill="#FFFFFF" stroke="${c}" stroke-width="2.5"/>`;
  } else if (/공|축구|농구|줄넘기|그네/.test(label)) {
    art = `<circle cx="${x}" cy="${y}" r="22" fill="${c}"/>
      <path d="M${x - 21} ${y} H${x + 21} M${x} ${y - 21} V${y + 21}" stroke="#FFFFFF" stroke-width="2.5"/>`;
  } else if (/우산|파라솔/.test(label)) {
    art = `<path d="M${x - 28} ${y + 2} A28 24 0 0 1 ${x + 28} ${y + 2} Z" fill="${c}"/>
      <line x1="${x}" y1="${y + 2}" x2="${x}" y2="${y + 24}" stroke="#1E293B" stroke-width="3.5" stroke-linecap="round"/>`;
  } else if (/봉지|봉투|가방|대출대|저울|키보드/.test(label)) {
    art = `<rect x="${x - 24}" y="${y - 14}" width="48" height="34" rx="8" fill="#FFFFFF" stroke="${c}" stroke-width="3.5"/>
      <path d="M${x - 10} ${y - 14} C${x - 10} ${y - 26} ${x + 10} ${y - 26} ${x + 10} ${y - 14}" fill="none" stroke="${c}" stroke-width="3.5"/>
      <line x1="${x - 12}" y1="${y + 2}" x2="${x + 12}" y2="${y + 2}" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
  } else {
    // 발자국 · 낙엽 · 운동화 등 야외/바닥 소리 오브젝트
    art = `<ellipse cx="${x - 10}" cy="${y - 4}" rx="12" ry="18" transform="rotate(-16 ${x - 10} ${y - 4})" fill="${c}"/>
      <ellipse cx="${x + 12}" cy="${y + 6}" rx="12" ry="18" transform="rotate(14 ${x + 12} ${y + 6})" fill="${c}" fill-opacity="0.72"/>`;
  }

  return `<g>
    <circle class="gm2-hs-halo" cx="${x}" cy="${y}" r="46" fill="${found ? 'rgba(22,163,74,0.16)' : hinted ? 'rgba(21,93,252,0.16)' : 'rgba(21,93,252,0.08)'}" stroke="${found ? '#16A34A' : hinted ? '#155DFC' : 'transparent'}" stroke-width="3" opacity="${found || hinted ? 1 : 0}" />
    ${art}
    ${found ? `
      <rect x="${x - 40}" y="${y + 24}" width="80" height="24" rx="12" fill="#16A34A" />
      <text x="${x}" y="${y + 40}" text-anchor="middle" font-size="12" font-weight="800" fill="#FFFFFF">${esc(label.slice(0, 6))}</text>
    ` : ''}
  </g>`;
}

function renderSceneSvg(scene, { foundIds = new Set(), hintTargetId = '' } = {}) {
  const coords = SCENE_COORDS[scene.id] || [{ x: 108, y: 170 }, { x: 438, y: 172 }, { x: 132, y: 74 }, { x: 304, y: 214 }];
  const accent = SCENE_ACCENTS[scene.id] || '#0F766E';
  const targetsHtml = scene.targets.map((t, i) => {
    const pos = coords[i % coords.length];
    const found = foundIds.has(t.id);
    const hinted = hintTargetId === t.id;
    return `<g class="gm2-hotspot" data-scene-target="${esc(t.id)}" role="button" tabindex="0" aria-label="${esc(t.label)} (${esc(t.hint)})">
      ${drawNaturalObject(t.label, pos.x, pos.y, accent, found, hinted)}
    </g>`;
  }).join('');

  return `<div class="gm2-scene-wrap">
    <svg class="gm2-scene-svg" viewBox="0 0 560 320" role="img" aria-label="${esc(scene.title)} 숨은그림 장면">
      ${renderBackdrop(scene)}
      ${targetsHtml}
    </svg>
  </div>`;
}

export function render() {
  ensureGm1CSS();
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-hidden-root"></div>`;
}

export function mount(root, ctx) {
  clearStaleToasts();
  let sceneIdx = 0;
  let playMode = 'sound'; // 'sound' (소리 듣기) | 'caption' (자막 카드 · 소리 끔) | 'lips' (3D 입모양 · 소리 끔)
  let stepIdx = 0;
  let foundIds = new Set();
  let hintTargetId = '';
  let firstTryHits = 0;
  let hadMissThisTarget = false;
  let missedWords = [];
  let stopAudio = () => {};
  let headCtl = null;
  let isFallback3D = ctx?.query?.get('no3d') === '1';
  let nextTimer = 0;
  let disposed = false;

  const disposeHead = () => {
    if (headCtl) {
      try { headCtl.dispose(); } catch { /* ignore */ }
      headCtl = null;
    }
  };

  const clearTimers = () => {
    stopAudio();
    stopSpeak();
    disposeHead();
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const currentScene = () => HIDDEN_SCENES[sceneIdx % HIDDEN_SCENES.length];
  const currentTarget = () => {
    const sc = currentScene();
    return sc.targets[stepIdx % sc.targets.length];
  };

  const triggerCue = () => {
    const t = currentTarget();
    if (!t) return;
    stopAudio();
    stopSpeak();

    if (playMode === 'sound') {
      // 소리 듣기 모드: 실제 환경음 + tts-play.js say() 재생 (자막 스포일러 없음)
      playSceneSound(t.label, t.cue, { subtitleOnly: false });
      stopAudio = speakKo(t.cue, { rate: 0.94, silentAudio: false });
    } else if (playMode === 'lips') {
      // 입모양 보기 모드: 소리 완전 꺼짐 + 3D 얼굴(미지원 시 2D 입모양 가이드)이 실제로 입모양 말함
      if (headCtl) {
        headCtl.setText(t.cue);
        headCtl.play(0.92);
      }
      const lipBox = root.querySelector('#gm2-hidden-lip');
      stopAudio = speakKo(t.cue, {
        rate: 0.92,
        silentAudio: true,
        onFrame: (f) => updateLipGuide(lipBox, f),
        onSyllable: (s) => updateLipGuide(lipBox, null, s),
      });
    }
    // 'caption' 모드는 소리 끔 + 자막 카드만 표시
  };

  const drawStart = () => {
    clearTimers();
    const sc = currentScene();
    ctx.setFocusProgress(0, sc.targets.length);
    const best = getBest('hidden', 0);

    root.querySelector('#gm2-hidden-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="talk" data-stagger aria-label="소리 숨은그림 미리보기">
          <span class="gm2-tag" data-type="talk">생활 소리 · ${HIDDEN_SCENES.length}장면</span>
          <h1 class="gm2-h1">소리 숨은그림</h1>
          <div class="gm2-start-art">${renderSceneSvg(sc)}</div>
          <span class="gm2-best-pill num">내 최고 기록 ${best} / 4소리</span>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="장면과 모드 고르기">
          <h2 class="gm2-h2">장면 고르기 (${HIDDEN_SCENES.length}개)</h2>
          <div class="gm2-scene-picker" role="group" aria-label="20개 장면 목록">
            ${HIDDEN_SCENES.map((s, i) => `
              <button type="button" class="gm2-scene-chip" data-pick-scene="${i}" aria-pressed="${i === sceneIdx}" data-ripple>
                <span>${esc(s.title)}</span>
              </button>
            `).join('')}
          </div>
          <div class="gm2-seg-3" role="group" aria-label="소리 모드 선택">
            <button type="button" class="gm2-seg-btn" data-play-mode="sound" aria-pressed="${playMode === 'sound'}" data-ripple>소리 듣기</button>
            <button type="button" class="gm2-seg-btn" data-play-mode="caption" aria-pressed="${playMode === 'caption'}" data-ripple>자막 카드</button>
            <button type="button" class="gm2-seg-btn" data-play-mode="lips" aria-pressed="${playMode === 'lips'}" data-ripple>입모양 보기</button>
          </div>
          <button type="button" class="btn btn-primary" id="gm2-hidden-start" data-ripple>
            ${icon('play', { size: 'sm', fill: true })}
            <span>${esc(sc.title)} 시작</span>
          </button>
          <div class="gm1-sub-links">
            <a class="btn btn-tertiary" href="#/practice/listen">듣기 연습으로</a>
            <a class="btn btn-tertiary" href="#/play">다른 놀이 고르기</a>
          </div>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-pick-scene]').forEach((b) => {
      b.addEventListener('click', () => {
        sceneIdx = Number(b.dataset.pickScene);
        haptic('select');
        drawStart();
      });
    });
    root.querySelectorAll('[data-play-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        playMode = b.dataset.playMode;
        haptic('select');
        drawStart();
      });
    });
    root.querySelector('#gm2-hidden-start')?.addEventListener('click', () => {
      haptic('select');
      startScene();
    });
    staggerIn(root);
  };

  const startScene = () => {
    stepIdx = 0;
    foundIds = new Set();
    hintTargetId = '';
    firstTryHits = 0;
    hadMissThisTarget = false;
    missedWords = [];
    drawPlay();
  };

  const mount3DLipIfNeeded = (target) => {
    disposeHead();
    if (playMode !== 'lips' || isFallback3D) return;
    const canvas = root.querySelector('#gm2-hidden-3d');
    const loading = root.querySelector('#gm2-hidden-3d-loading');
    const fbLip = root.querySelector('#gm2-hidden-lip');
    if (!canvas) return;
    headCtl = mountHead3D(canvas, {
      text: target.cue,
      camera: 'mouth',
      onState(st) {
        if (disposed) return;
        if (st === 'ready') {
          if (loading) loading.hidden = true;
          headCtl?.play(0.92);
        } else if (st === 'fail') {
          isFallback3D = true;
          if (loading) loading.hidden = true;
          if (canvas.parentElement) canvas.parentElement.hidden = true;
          if (fbLip) fbLip.hidden = false;
        }
      },
    });
  };

  const drawPlay = () => {
    clearTimers();
    const sc = currentScene();
    const target = currentTarget();
    ctx.setFocusProgress(stepIdx + 1, sc.targets.length);

    let clueBlock = '';
    let heading = '';
    let primaryBtnIcon = 'speaker';
    let primaryBtnLabel = '소리 다시 듣기';
    let nextModeLabel = '자막 카드';

    if (playMode === 'sound') {
      heading = '방금 들린 소리의 주인공을 찾아보세요';
      clueBlock = `<div class="gm2-prompt-card" id="gm2-hidden-cue" style="display:flex;align-items:center;gap:12px">
        ${icon('waveform', { size: 'md' })}
        <span>소리를 듣고 그림에서 알맞은 사물을 눌러 보세요</span>
      </div>`;
      primaryBtnIcon = 'speaker';
      primaryBtnLabel = '소리 다시 듣기';
      nextModeLabel = '자막 카드';
    } else if (playMode === 'caption') {
      heading = '자막 카드 모드 (소리 꺼짐)';
      clueBlock = `<div class="gm2-prompt-card" id="gm2-hidden-cue">“${esc(target.cue)}”</div>`;
      primaryBtnIcon = 'search';
      primaryBtnLabel = '위치 힌트 표시';
      nextModeLabel = '입모양 보기';
    } else {
      heading = '3D 입모양 모드 (소리 꺼짐)';
      clueBlock = `${!isFallback3D ? `<div class="gm3-3d-box" aria-label="3D 입모양 무대">
          <canvas id="gm2-hidden-3d"></canvas>
          <div class="gm3-3d-loading" id="gm2-hidden-3d-loading">3D 입모양 준비 중…</div>
        </div>` : ''}
        <div id="gm2-hidden-lip-wrap"${!isFallback3D ? '' : ''}>
          ${renderLipGuideHtml(target.cue, { id: 'gm2-hidden-lip', active: true })}
        </div>`;
      primaryBtnIcon = 'replay';
      primaryBtnLabel = '입모양 다시 보기';
      nextModeLabel = '소리 듣기';
    }

    root.querySelector('#gm2-hidden-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="talk" aria-label="숨은그림 장면">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="talk">${esc(sc.title)} · 사물을 눌러 보세요</span>
            <span class="gm2-best-pill num">찾음 ${foundIds.size} / ${sc.targets.length}</span>
          </div>
          <div id="gm2-hidden-svg">${renderSceneSvg(sc, { foundIds, hintTargetId })}</div>
          <div class="gm2-ctrl-bar">
            <button type="button" class="gm2-ctrl-btn" id="gm2-hidden-replay" data-ripple>
              ${icon(primaryBtnIcon, { size: 'sm', fill: true })}
              <span>${primaryBtnLabel}</span>
            </button>
            <button type="button" class="gm2-ctrl-btn" id="gm2-hidden-sub" aria-pressed="${playMode !== 'sound'}" data-ripple>
              ${icon(playMode === 'lips' ? 'lips' : 'chat-text', { size: 'sm' })}
              <span>${nextModeLabel}</span>
            </button>
          </div>
        </section>

        <section class="gm2-card" aria-label="들린 소리 단서와 수집 도감">
          <h2 class="gm2-h2">${heading}</h2>
          ${clueBlock}
          <div class="gm2-hw-box__head">
            <span class="gm2-stat-box__label">발견한 소리 도감</span>
            <button type="button" class="btn btn-head-link" id="gm2-hidden-hint-btn">위치 힌트</button>
          </div>
          <div class="gm2-found-grid" role="list" aria-label="발견한 소리 도감">
            ${sc.targets.map((t, i) => {
              const found = foundIds.has(t.id);
              const shortCue = t.cue.split(' ')[0];
              return `<div class="gm2-found-slot${found ? ' is-found' : ' is-empty'}" role="listitem">
                <span class="gm2-tile__num num">${found ? icon('check', { size: 'xs' }) : icon('waveform', { size: 'xs' })}</span>
                <span>${found ? `${esc(t.label)} · ${esc(shortCue)}` : `${i + 1}번 소리`}</span>
              </div>`;
            }).join('')}
          </div>
          <div class="gm2-feedback" id="gm2-hidden-fb" role="status" aria-live="polite" hidden></div>
        </section>
      </div>
    `;

    const showHintCircle = () => {
      hintTargetId = target.id;
      root.querySelector('#gm2-hidden-svg').innerHTML = renderSceneSvg(sc, { foundIds, hintTargetId });
      bindHotspots();
      const fb = root.querySelector('#gm2-hidden-fb');
      if (fb) {
        fb.hidden = false;
        fb.className = 'gm2-feedback is-retry';
        fb.textContent = `위치 힌트 · ${target.hint}에 점선 원을 표시했어요`;
      }
    };

    const handlePick = (tid) => {
      if (foundIds.has(tid)) return;
      const fb = root.querySelector('#gm2-hidden-fb');
      const stageEl = root.querySelector('.gm2-stage-card');

      if (tid === target.id) {
        foundIds.add(tid);
        hintTargetId = '';
        if (!hadMissThisTarget) firstTryHits += 1;
        celebrateHit(stageEl);
        root.querySelector('#gm2-hidden-svg').innerHTML = renderSceneSvg(sc, { foundIds });
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-ok';
          fb.textContent = `찾았어요! ${target.label} · “${target.cue}”`;
        }
        nextTimer = window.setTimeout(() => {
          if (stepIdx + 1 < sc.targets.length) {
            stepIdx += 1;
            hadMissThisTarget = false;
            drawPlay();
          } else {
            drawResult();
          }
        }, 850);
      } else {
        hadMissThisTarget = true;
        hintTargetId = target.id;
        if (!missedWords.includes(target.label)) missedWords.push(target.label);
        gentleRetry(stageEl);
        root.querySelector('#gm2-hidden-svg').innerHTML = renderSceneSvg(sc, { foundIds, hintTargetId });
        bindHotspots();
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-retry';
          fb.innerHTML = `<span>힌트 · ${esc(target.hint)} 쪽 점선 원을 눌러 보세요</span><button type="button" class="btn btn-head-link" id="gm2-hs-again">${playMode === 'sound' ? '다시 듣기' : '다시 보기'}</button>`;
          fb.querySelector('#gm2-hs-again')?.addEventListener('click', triggerCue);
        }
      }
    };

    const bindHotspots = () => {
      root.querySelectorAll('[data-scene-target]').forEach((g) => {
        g.addEventListener('click', () => handlePick(g.dataset.sceneTarget));
        g.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePick(g.dataset.sceneTarget);
          }
        });
      });
    };

    bindHotspots();
    root.querySelector('#gm2-hidden-hint-btn')?.addEventListener('click', () => {
      haptic('select');
      showHintCircle();
    });
    root.querySelector('#gm2-hidden-replay')?.addEventListener('click', () => {
      haptic('select');
      if (playMode === 'caption') showHintCircle();
      else triggerCue();
    });
    root.querySelector('#gm2-hidden-sub')?.addEventListener('click', () => {
      playMode = playMode === 'sound' ? 'caption' : playMode === 'caption' ? 'lips' : 'sound';
      haptic('select');
      drawPlay();
    });

    mount3DLipIfNeeded(target);
    triggerCue();
  };

  const drawResult = () => {
    clearTimers();
    const sc = currentScene();
    ctx.setFocusProgress(sc.targets.length, sc.targets.length);
    const { best, isNew } = saveBest('hidden', firstTryHits);
    const hardWords = missedWords.length
      ? missedWords.slice(0, 3)
      : sc.targets.slice(0, 3).map((t) => `${t.label} · ${t.cue.split(' ')[0]}`);

    root.querySelector('#gm2-hidden-root').innerHTML = renderResultScreen({
      title: `소리 숨은그림 · ${sc.title}`,
      score: firstTryHits,
      unit: ` / ${sc.targets.length}소리`,
      best,
      isNewBest: isNew,
      type: 'talk',
      hardWords,
    });

    bindResultScreen(root, {
      score: firstTryHits,
      note: '소리 숨은그림',
      onReplay() {
        sceneIdx = (sceneIdx + 1) % HIDDEN_SCENES.length;
        startScene();
      },
    });
    staggerIn(root);
  };

  drawStart();
  return () => {
    disposed = true;
    clearTimers();
  };
}
