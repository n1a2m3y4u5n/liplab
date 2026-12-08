/**
 * Curriculum map (02-learning-design §6). Prototype content until the item bank exists.
 * A contrast unit (대조 단위) is the smallest thing the engine tracks mastery for (§4.3).
 */
import type { Band } from '../components/Doka';

export type UnitId = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'L7';

export type ContrastUnit = {
  id: string;
  unit: UnitId;
  /** difficulty step inside the unit (one knob at a time, §4.1) */
  step: string;
  /** what is being told apart, shown as-is */
  set: string[];
  /** where in the syllable, when it matters */
  where?: string;
  /** example items (syllables/words) */
  examples: string[];
  /** frequency band of the cue that tells them apart — drives colour */
  band: Band;
  /** phoneme ids (data/phonemes) involved, for links from the sound map */
  phonemes: string[];
};

export type ListenUnit = {
  id: UnitId;
  title: string;
  /** Erber stage */
  stage: string;
  /** access bands this unit is meant for (§3) */
  bands: string;
  /** short glyph set drawn inside the path node */
  glyph: string;
  summary: string;
  steps: string[];
};

export const UNITS: ListenUnit[] = [
  { id: 'L0', title: '생활 소리', stage: '감지·구별', bands: '1', glyph: '소리', summary: '초인종, 전화벨, 물 끓는 소리처럼 생활 속 소리를 알아차려요.', steps: ['있음·없음', '무슨 소리', '소리 수·길이'] },
  { id: 'L1', title: '말소리의 모양', stage: '구별', bands: '1~2', glyph: '가나', summary: '음절 수, 길고 짧음, 질문과 대답의 높낮이를 구별해요.', steps: ['음절 수', '길이', '높낮이', 'Ling-6'] },
  { id: 'L2', title: '모음', stage: '구별·확인', bands: '2~3', glyph: 'ㅏㅣ', summary: '크게 다른 모음부터 ㅓ/ㅗ, ㅐ/ㅔ 같은 작은 차이까지 가요.', steps: ['큰 대조', '작은 대조', '이중모음'] },
  { id: 'L3', title: '자음', stage: '구별·확인', bands: '2~3', glyph: 'ㅅㅈ', summary: '소리 내는 방식, 위치, 높은 소리, 가/까/카, 받침 순서로 가요.', steps: ['방식', '위치', '높은 소리', '평음·경음·격음', '받침'] },
  { id: 'L4', title: '낱말', stage: '확인', bands: '2~3', glyph: '낱말', summary: '1음절부터 3음절까지, 가족·음식·병원 같은 주제별로 들어요.', steps: ['1음절', '2음절 주제별', '3음절'] },
  { id: 'L5', title: '구·문장', stage: '확인·이해', bands: '3~4', glyph: '문장', summary: '짧은 구에서 문장, 질문에 답하기까지. 핵심어로 채점해요.', steps: ['구', '짧은 문장', '질문에 답하기'] },
  { id: 'L6', title: '실생활', stage: '이해', bands: '4', glyph: '소음', summary: '소음 속 문장, 전화 음질, 안내 방송을 들어요.', steps: ['소음', '전화 음질', '안내 방송'] },
  { id: 'L7', title: '숫자 듣기', stage: '확인', bands: '2~4', glyph: '123', summary: '가격, 시간, 날짜, 전화번호, 호실을 들어요.', steps: ['가격', '시간·날짜', '번호'] },
];

const c = (unit: UnitId, step: string, set: string[], examples: string[], band: Band, phonemes: string[], where?: string): ContrastUnit => ({
  id: `${unit}-${set.join('-')}${where ? `-${where}` : ''}`.replace(/\s+/g, ''),
  unit, step, set, where, examples, band, phonemes,
});

export const CONTRASTS: ContrastUnit[] = [
  // L0 생활 소리
  c('L0', '있음·없음', ['초인종', '조용함'], ['딩동', '—'], 'mid', []),
  c('L0', '무슨 소리', ['초인종', '전화벨'], ['딩동', '따르릉'], 'high', []),
  c('L0', '무슨 소리', ['물 끓는 소리', '알람'], ['보글', '삐삐'], 'high', []),
  c('L0', '무슨 소리', ['문 두드림', '이름 부름'], ['똑똑', '지은아'], 'low', []),
  c('L0', '소리 수·길이', ['한 번', '두 번'], ['똑', '똑똑'], 'low', []),
  c('L0', '소리 수·길이', ['길게', '짧게'], ['삐—', '삐'], 'low', []),
  // L1 말소리의 모양
  c('L1', '음절 수', ['가', '가나'], ['가', '가나'], 'low', ['a']),
  c('L1', '음절 수', ['가나', '가나다'], ['가나', '가나다'], 'low', ['a']),
  c('L1', '길이', ['아', '아—'], ['아', '아—'], 'low', ['a']),
  c('L1', '높낮이', ['네?', '네.'], ['네?', '네.'], 'low', []),
  c('L1', 'Ling-6', ['아', '우', '이'], ['아', '우', '이'], 'mid', ['a', 'u', 'i']),
  c('L1', 'Ling-6', ['쉬', '스'], ['쉬', '스'], 'high', ['s']),
  // L2 모음
  c('L2', '큰 대조', ['ㅏ', 'ㅣ'], ['아', '이'], 'mid', ['a', 'i']),
  c('L2', '큰 대조', ['ㅏ', 'ㅜ'], ['아', '우'], 'low', ['a', 'u']),
  c('L2', '큰 대조', ['ㅣ', 'ㅜ'], ['이', '우'], 'mid', ['i', 'u']),
  c('L2', '작은 대조', ['ㅓ', 'ㅗ'], ['어', '오'], 'low', ['eo', 'o']),
  c('L2', '작은 대조', ['ㅐ', 'ㅔ'], ['애', '에'], 'mid', []),
  c('L2', '작은 대조', ['ㅜ', 'ㅡ'], ['우', '으'], 'low', ['u', 'eu']),
  c('L2', '이중모음', ['ㅑ', 'ㅛ'], ['야', '요'], 'low', []),
  c('L2', '이중모음', ['ㅛ', 'ㅠ'], ['요', '유'], 'low', ['o', 'u']),
  // L3 자음
  c('L3', '방식', ['ㅁ', 'ㅅ', 'ㄷ'], ['마', '사', '다'], 'high', ['m', 's', 'd'], '첫소리'),
  c('L3', '방식', ['ㄴ', 'ㄷ'], ['나', '다'], 'mid', ['n', 'd'], '첫소리'),
  c('L3', '위치', ['ㅁ', 'ㄴ'], ['마', '나'], 'low', ['m', 'n'], '첫소리'),
  c('L3', '위치', ['ㅂ', 'ㄷ', 'ㄱ'], ['바', '다', '가'], 'mid', ['b', 'd', 'g'], '첫소리'),
  c('L3', '높은 소리', ['ㅅ', 'ㅈ'], ['사', '자'], 'high', ['s', 'j'], '첫소리'),
  c('L3', '높은 소리', ['ㅈ', 'ㅊ'], ['자', '차'], 'high', ['j', 'ch'], '첫소리'),
  c('L3', '높은 소리', ['ㅅ', 'ㅊ'], ['사', '차'], 'high', ['s', 'ch'], '첫소리'),
  c('L3', '평음·경음·격음', ['ㅂ', 'ㅃ', 'ㅍ'], ['바', '빠', '파'], 'mid', ['b', 'p'], '첫소리'),
  c('L3', '평음·경음·격음', ['ㄱ', 'ㄲ', 'ㅋ'], ['가', '까', '카'], 'mid', ['g', 'k'], '첫소리'),
  c('L3', '평음·경음·격음', ['ㄷ', 'ㄸ', 'ㅌ'], ['다', '따', '타'], 'mid', ['d', 't'], '첫소리'),
  c('L3', '평음·경음·격음', ['ㅅ', 'ㅆ'], ['사', '싸'], 'high', ['s'], '첫소리'),
  c('L3', '받침', ['ㄴ', 'ㅁ', 'ㅇ'], ['간', '감', '강'], 'low', ['n', 'm', 'ng'], '받침'),
  c('L3', '받침', ['ㄱ', 'ㄴ'], ['각', '간'], 'mid', ['g', 'n'], '받침'),
  c('L3', '받침', ['ㅁ', 'ㄹ'], ['감', '갈'], 'low', ['m', 'r'], '받침'),
  // L4 낱말
  c('L4', '1음절', ['손', '산', '선'], ['손', '산', '선'], 'high', ['s']),
  c('L4', '1음절', ['밥', '방', '반'], ['밥', '방', '반'], 'low', ['b', 'ng', 'n']),
  c('L4', '2음절 주제별', ['가족'], ['엄마', '아빠', '이모'], 'low', []),
  c('L4', '2음절 주제별', ['병원'], ['접수', '진료', '처방'], 'high', ['j', 'ch']),
  c('L4', '2음절 주제별', ['음식'], ['김치', '국수', '수저'], 'high', ['s', 'ch']),
  c('L4', '3음절', ['주민센터', '보건소'], ['주민센터', '보건소'], 'high', ['j', 's']),
  // L5 구·문장
  c('L5', '구', ['따뜻한 물', '차가운 물'], ['따뜻한 물', '차가운 물'], 'mid', []),
  c('L5', '짧은 문장', ['물 주세요', '불 켜 주세요'], ['물 주세요'], 'low', []),
  c('L5', '짧은 문장', ['주제 보고', '주제 없이'], ['오늘 날씨 좋네요'], 'mid', []),
  c('L5', '질문에 답하기', ['어디', '언제'], ['어디 가요?', '언제 와요?'], 'mid', []),
  c('L5', '질문에 답하기', ['누구', '뭐'], ['누구 왔어요?', '뭐 먹어요?'], 'mid', []),
  // L6 실생활
  c('L6', '소음', ['조용함', '소음 +5 dB'], ['짧은 문장'], 'mid', []),
  c('L6', '전화 음질', ['보통', '300~3400 Hz'], ['짧은 문장'], 'mid', []),
  c('L6', '안내 방송', ['지하철', '병원 호출'], ['이번 역은…', '○○○ 님'], 'high', []),
  // L7 숫자 듣기
  c('L7', '가격', ['삼천 원', '사천 원'], ['3,000원', '4,000원'], 'high', ['s', 'ch']),
  c('L7', '시간·날짜', ['세 시', '네 시'], ['3시', '4시'], 'high', ['s']),
  c('L7', '시간·날짜', ['칠 일', '팔 일'], ['7일', '8일'], 'high', ['ch', 'p']),
  c('L7', '번호', ['공일공', '공일일'], ['010', '011'], 'mid', ['g']),
  c('L7', '번호', ['삼백이 호', '이백삼 호'], ['302호', '203호'], 'high', ['s']),
];

export const contrastsOf = (unit: UnitId) => CONTRASTS.filter((x) => x.unit === unit);
export const unitById = (id: string) => UNITS.find((u) => u.id === id);
export const contrastLabel = (x: ContrastUnit) => x.set.join(' / ');

/* ── 입모양 (§6.2) ───────────────────────────────────────────── */

/** Front-view mouth posture, all 0..1. Coarse teaching shapes pending SLP review. */
export type MouthShape = {
  /** vertical opening of the lips */
  open: number;
  /** corner-to-corner width (0 = very narrow/rounded, 0.5 = neutral, 1 = spread) */
  width: number;
  /** how round the opening is (0 = slit, 1 = circle) */
  round: number;
  /** lips pushed forward */
  protrude: number;
  /** teeth visible */
  teeth: 0 | 1 | 2;
  /** philtrum stretch (ㅜ) */
  philtrum: number;
  closed?: boolean;
};

export const MOUTH: Record<string, MouthShape> = {
  neutral: { open: 0.18, width: 0.5, round: 0.2, protrude: 0, teeth: 0, philtrum: 0 },
  ㅁ: { open: 0, width: 0.52, round: 0, protrude: 0, teeth: 0, philtrum: 0, closed: true },
  ㅂ: { open: 0, width: 0.5, round: 0, protrude: 0.05, teeth: 0, philtrum: 0, closed: true },
  ㅍ: { open: 0.04, width: 0.5, round: 0, protrude: 0.08, teeth: 0, philtrum: 0, closed: true },
  ㅗ: { open: 0.42, width: 0.3, round: 0.8, protrude: 0.6, teeth: 0, philtrum: 0.3 },
  ㅜ: { open: 0.26, width: 0.16, round: 1, protrude: 0.95, teeth: 0, philtrum: 0.75 },
  ㅠ: { open: 0.26, width: 0.16, round: 1, protrude: 0.95, teeth: 0, philtrum: 0.75 },
  ㅣ: { open: 0.16, width: 0.95, round: 0, protrude: 0, teeth: 2, philtrum: 0 },
  ㅡ: { open: 0.1, width: 0.82, round: 0, protrude: 0, teeth: 1, philtrum: 0 },
  ㅔ: { open: 0.3, width: 0.8, round: 0.1, protrude: 0, teeth: 1, philtrum: 0 },
  ㅐ: { open: 0.4, width: 0.78, round: 0.15, protrude: 0, teeth: 1, philtrum: 0 },
  ㅏ: { open: 0.9, width: 0.62, round: 0.45, protrude: 0, teeth: 1, philtrum: 0 },
  ㅓ: { open: 0.62, width: 0.5, round: 0.55, protrude: 0.1, teeth: 1, philtrum: 0 },
  ㅅ: { open: 0.12, width: 0.7, round: 0, protrude: 0.05, teeth: 2, philtrum: 0 },
  ㅈ: { open: 0.14, width: 0.6, round: 0.1, protrude: 0.25, teeth: 2, philtrum: 0.1 },
  ㅊ: { open: 0.16, width: 0.6, round: 0.1, protrude: 0.25, teeth: 2, philtrum: 0.1 },
  ㄱ: { open: 0.3, width: 0.55, round: 0.3, protrude: 0, teeth: 1, philtrum: 0 },
  ㅋ: { open: 0.3, width: 0.55, round: 0.3, protrude: 0, teeth: 1, philtrum: 0 },
  ㅎ: { open: 0.34, width: 0.55, round: 0.35, protrude: 0, teeth: 1, philtrum: 0 },
  ㅇ: { open: 0.3, width: 0.55, round: 0.3, protrude: 0, teeth: 1, philtrum: 0 },
};

export type LipLesson = {
  id: string;
  n: number;
  title: string;
  jamo: string[];
  /** one line per jamo */
  notes: Record<string, string>;
  summary: string;
  /** glide: show start → end posture */
  glide?: Record<string, [string, string]>;
  limit?: string;
  seen?: boolean;
};

export const LIP_LESSONS: LipLesson[] = [
  {
    id: 'closed', n: 1, title: '입술이 닫히는 소리', jamo: ['ㅁ', 'ㅂ', 'ㅍ'], seen: true,
    summary: '셋 다 입술이 한 번 닫혀요. 모양보다 떨어지는 순간을 봐요.',
    notes: { ㅁ: '입술을 닫은 채로 소리가 코로 나와요.', ㅂ: '닫았다가 가볍게 떨어져요.', ㅍ: '가볍게 붙였다 떼요. 무는 모양이 아니에요. 바람이 조금 더 나와요.' },
  },
  {
    id: 'round', n: 2, title: '둥근 입술', jamo: ['ㅗ', 'ㅜ', 'ㅠ'], seen: true,
    summary: 'ㅗ는 입술을 내밀고 조금 둥글게, ㅜ는 더 작고 더 둥글게, ㅠ는 ㅣ에서 ㅜ로 미끄러져요.',
    notes: { ㅗ: '입술을 앞으로 내밀고 조금 둥글게. 입 안이 ㅜ보다 넓어요.', ㅜ: 'ㅗ보다 더 작고 더 둥글게. 인중이 길게 늘어나요.', ㅠ: 'ㅣ처럼 옆으로 편 입에서 시작해 ㅜ로 빠르게 모여요.' },
    glide: { ㅠ: ['ㅣ', 'ㅜ'] },
  },
  {
    id: 'spread', n: 3, title: '펴진 입술', jamo: ['ㅣ', 'ㅡ', 'ㅔ', 'ㅐ'],
    summary: '입꼬리가 옆으로 당겨져요. 벌어진 정도로 구별해요.',
    notes: { ㅣ: '입꼬리가 가장 많이 옆으로. 윗니 아랫니가 보여요.', ㅡ: '옆으로 펴지만 거의 닫혀 있어요.', ㅔ: 'ㅣ보다 조금 더 벌려요.', ㅐ: 'ㅔ보다 한 단계 더 벌려요. 둘은 입으로 거의 같아요.' },
  },
  {
    id: 'open', n: 4, title: '크게 벌림', jamo: ['ㅏ', 'ㅓ'],
    summary: '턱이 내려가요. ㅏ가 더 크게, ㅓ는 조금 덜 벌리고 둥글어요.',
    notes: { ㅏ: '턱이 가장 많이 내려가요.', ㅓ: 'ㅏ보다 덜 벌리고, 입술이 살짝 둥글어요.' },
  },
  {
    id: 'teeth', n: 5, title: '이가 보이는 소리', jamo: ['ㅅ', 'ㅈ', 'ㅊ'],
    summary: '윗니와 아랫니가 가까이 보여요. 셋은 입으로 비슷해서 소리와 함께 봐요.',
    notes: { ㅅ: '이가 살짝 보이고 입술은 편하게. 바람이 이 사이로 길게 새요.', ㅈ: '입술이 아주 조금 앞으로 나와요.', ㅊ: 'ㅈ과 같은 모양, 떨어질 때 바람이 세요.' },
  },
  {
    id: 'hidden', n: 6, title: '안 보이는 소리', jamo: ['ㄱ', 'ㅋ', 'ㅎ', 'ㅇ'],
    summary: '입으로는 구별되지 않아요. 앞뒤 말과 소리로 알아요.',
    notes: { ㄱ: '혀 뒤쪽에서 나서 입술에 드러나지 않아요.', ㅋ: 'ㄱ과 같은 자리, 바람만 더 나와요.', ㅎ: '목에서 바람이 나와요. 입모양은 뒤 모음을 따라가요.', ㅇ: '받침 ㅇ은 코로 울려요. 입은 거의 그대로예요.' },
    limit: '입모양만으로는 구별할 수 없어요. 이건 입모양의 한계예요. 듣기 연습과 문맥이 함께 필요해요.',
  },
];

/* ── 말하기 (§6.3) ───────────────────────────────────────────── */

export type SpeakUnit = { id: string; n: number; title: string; what: string; feedback: string; ready: boolean };
export const SPEAK_UNITS: SpeakUnit[] = [
  { id: 'S1', n: 1, title: '목소리 크기', what: '목표 크기 띠 안에서 말해요.', feedback: '실시간 크기 막대', ready: true },
  { id: 'S2', n: 2, title: '높낮이', what: '질문은 끝을 올리고, 대답은 내려요.', feedback: '본보기 곡선 위에 내 높낮이', ready: true },
  { id: 'S3', n: 3, title: '길이와 박자', what: '음절 박자, 길고 짧은 소리.', feedback: '음절 막대 타이밍', ready: false },
  { id: 'S4', n: 4, title: '모음 만들기', what: 'ㅏ·ㅣ·ㅜ·ㅗ·ㅓ·ㅡ를 만들어요.', feedback: '모음 지도 위 내 점', ready: false },
  { id: 'S5', n: 5, title: '낱말·문장', what: '듣기에서 배운 낱말을 말해요.', feedback: '음소별 참고 점수', ready: false },
];

/* ── 대화 준비 (§6.4) ─────────────────────────────────────────── */

export type Phrase = { text: string; key: string; part: string; heard: number; first: number };
export type RepairScenario = {
  id: string;
  place: string;
  said: string;
  /** what reached the ear: null = a part that was missed */
  heard: (string | null)[];
  options: { text: string; kind: 'vague' | 'open' | 'specific' }[];
  best: number;
  why: string;
};
export type SituationPack = {
  id: string;
  title: string;
  where: string;
  phrases: number;
  ready: boolean;
};

export const PACKS: SituationPack[] = [
  { id: 'hospital', title: '병원', where: '접수 · 진료 · 수납', phrases: 30, ready: true },
  { id: 'pharmacy', title: '약국', where: '처방전 · 복약 안내', phrases: 30, ready: false },
  { id: 'bank', title: '은행', where: '번호표 · 창구', phrases: 30, ready: false },
  { id: 'office', title: '주민센터', where: '민원 창구', phrases: 30, ready: false },
  { id: 'meeting', title: '회의', where: '여러 사람 · 화면', phrases: 30, ready: false },
  { id: 'phone', title: '전화', where: '예약 · 확인 전화', phrases: 30, ready: false },
  { id: 'restaurant', title: '식당 주문', where: '주문 · 계산', phrases: 30, ready: false },
  { id: 'taxi', title: '택시', where: '목적지 · 요금', phrases: 30, ready: false },
  { id: 'interview', title: '면접', where: '질문 · 되묻기', phrases: 30, ready: false },
  { id: 'school', title: '학교 상담', where: '선생님과 상담', phrases: 30, ready: false },
];

export const HOSPITAL = {
  phrases: [
    { text: '성함이 어떻게 되세요?', key: '성함', part: '접수', heard: 6, first: 4 },
    { text: '생년월일 말씀해 주세요.', key: '생년월일', part: '접수', heard: 5, first: 3 },
    { text: '처음 오셨어요?', key: '처음', part: '접수', heard: 4, first: 4 },
    { text: '신분증 보여 주세요.', key: '신분증', part: '접수', heard: 4, first: 2 },
    { text: '어디가 불편해서 오셨어요?', key: '불편', part: '접수', heard: 3, first: 2 },
    { text: '앉아서 기다리시면 불러 드릴게요.', key: '기다리시면', part: '접수', heard: 3, first: 3 },
    { text: '언제부터 아프셨어요?', key: '언제부터', part: '진료', heard: 3, first: 1 },
    { text: '열이 나세요?', key: '열', part: '진료', heard: 2, first: 2 },
    { text: '숨을 크게 들이쉬세요.', key: '숨', part: '진료', heard: 2, first: 1 },
    { text: '드시는 약 있으세요?', key: '약', part: '진료', heard: 1, first: 1 },
    { text: '사흘 치 처방해 드릴게요.', key: '사흘', part: '수납·약', heard: 1, first: 0 },
    { text: '수납은 1층에서 하세요.', key: '1층', part: '수납·약', heard: 1, first: 1 },
    { text: '다음 주 수요일에 다시 오세요.', key: '수요일', part: '수납·약', heard: 0, first: 0 },
    { text: '식후 30분에 드세요.', key: '식후', part: '수납·약', heard: 0, first: 0 },
  ] as Phrase[],
  cards: [
    '천천히 한 번 더 말씀해 주세요',
    '마스크를 잠깐 내려 주실 수 있나요?',
    '글로 써 주시겠어요?',
    '제 쪽을 보고 말씀해 주세요',
    '순서가 되면 어깨를 살짝 쳐 주세요',
    '번호를 화면에서 볼 수 있을까요?',
  ],
  scenarios: [
    {
      id: 'time', place: '접수 창구', said: '3시 반에 다시 오세요.',
      heard: [null, '반에 다시 오세요.'],
      options: [
        { text: '네?', kind: 'vague' },
        { text: '몇 시에 다시 오라고 하셨어요?', kind: 'open' },
        { text: '3시 반이라고 하셨나요?', kind: 'specific' },
      ],
      best: 2,
      why: '들은 부분을 말하며 확인하면 상대는 “네, 3시 반이요”만 하면 돼요. 숫자처럼 잘 못 들은 한 조각을 콕 집는 게 가장 짧아요.',
    },
    {
      id: 'room', place: '진료실 앞', said: '김지은 님, 2번 진료실로 들어오세요.',
      heard: ['김지은 님,', null, '진료실로 들어오세요.'],
      options: [
        { text: '죄송한데 다시 한 번만요.', kind: 'vague' },
        { text: '몇 번 진료실이요?', kind: 'open' },
        { text: '저 지금 못 들었어요.', kind: 'vague' },
      ],
      best: 1,
      why: '무엇을 못 들었는지 알 때는 그 부분만 물어요. 상대가 전체를 다시 말하지 않아도 돼요.',
    },
    {
      id: 'mask', place: '수납 창구 · 마스크', said: '오늘 진료비는 사천이백 원입니다.',
      heard: ['오늘', null, null, '입니다.'],
      options: [
        { text: '네?', kind: 'vague' },
        { text: '얼마라고 하셨어요? 화면에 보여 주실 수 있나요?', kind: 'specific' },
        { text: '(그냥 카드를 낸다)', kind: 'vague' },
      ],
      best: 1,
      why: '많이 놓쳤을 때는 어떻게 보여 줄지 함께 부탁해요. 금액은 화면이나 영수증으로 보는 게 가장 정확해요.',
    },
  ] as RepairScenario[],
};
