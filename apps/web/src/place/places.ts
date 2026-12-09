import type { Situation as CardSituation } from '../state/cards';

/**
 * Where people with hearing loss most often struggle (docs/00-discovery/research-lived-experience.md §5: noise is the
 * largest unmet need; seat choice, light on the speaker's face and asking ahead are the tips that recur in HLAA, RNID
 * and clinic guidance). Each place gets four things to do, in the order they happen, and one request worth carrying
 * as a card. Plain advice, no promises about hearing.
 *
 * 병원·은행·관공서 (2026-12-09, 결정 0017-7): one shared '창구' entry became three, so each tile on the 대화 tab opens its
 * own preparation. Nothing new was made up for them: the tips are the old 창구 tips, narrowed to the place with the
 * starter cards of that situation (state/cards SEED: h-name, h-mask, h-medicine, o-bell, o-point, o-interp, o-turn)
 * and the 병원 practice pack's lines (data/curriculum HOSPITAL: amounts are best read on a screen or receipt).
 */
export type PlaceId = 'hospital' | 'bank' | 'office' | 'restaurant' | 'meeting' | 'transit' | 'home' | 'hall' | 'other';

export type Tip = { head: string; why: string };
/** hear: 그곳에서 처음 듣기 쉬운 말(한글만). 대화 탭의 장소 준비에서 3D 얼굴로 입모양을 미리 본다(결정 0020) */
export type Place = { id: PlaceId; label: string; tips: Tip[]; ask: { text: string; situation: CardSituation }; helps: string[]; hear: string[] };

export const PLACES: Place[] = [
  {
    id: 'hospital',
    label: '병원',
    tips: [
      { head: '호출 방법을 먼저 물어요', why: '대기실에서는 이름이나 번호를 부르는 소리를 놓치기 쉬워요. 화면 호출이나 손짓으로 알려 달라고 해요.' },
      { head: '마스크를 잠깐 내려 달라고 해요', why: '마스크는 소리도 줄이고 입모양도 가려요. 어려우면 글로 부탁해요.' },
      { head: '날짜, 시간, 약 먹는 법은 적어 달라고 해요', why: '숫자는 비슷하게 들리는 것이 많아 한 번 들은 것으로 확신하기 어려워요.' },
      { head: '들은 것을 한 번 되말해 확인해요', why: '“화요일 세 시 맞죠?”처럼 들은 부분을 말하면 상대가 그 부분만 고쳐 줘요.' },
    ],
    ask: { text: '제 이름을 부르실 때 손짓으로도 알려 주세요', situation: 'hospital' },
    helps: ['글로 받음', '손짓 호출', '되말해 확인', '마스크 내려 달라고 함'],
    hear: ['성함이 어떻게 되세요', '어디가 불편하세요', '언제부터 그러셨어요', '처방전 받아 가세요'],
  },
  {
    id: 'bank',
    label: '은행',
    tips: [
      { head: '번호표 호출을 어떻게 하는지 물어요', why: '번호를 소리로만 부르면 놓치기 쉬워요. 화면 호출이나 진동벨이 있는지 물어요.' },
      { head: '유리 너머면 글로 부탁해요', why: '창구 유리는 소리도 줄이고 입모양도 가려요.' },
      { head: '금액과 날짜는 화면이나 종이로 확인해요', why: '숫자는 비슷하게 들리는 것이 많아요. 금액은 화면이나 영수증으로 보는 게 가장 정확해요.' },
      { head: '들은 것을 한 번 되말해 확인해요', why: '“30만 원 맞죠?”처럼 들은 부분을 말하면 상대가 그 부분만 고쳐 줘요.' },
    ],
    ask: { text: '제가 소리를 잘 못 들어요. 번호표 대신 진동벨이 있을까요?', situation: 'office' },
    helps: ['글로 받음', '화면이나 진동벨 호출', '되말해 확인', '금액을 화면으로 봄'],
    hear: ['번호표 뽑으셨어요', '신분증 주시겠어요', '비밀번호 눌러 주세요', '여기 서명해 주세요'],
  },
  {
    id: 'office',
    label: '관공서',
    tips: [
      { head: '호출 방법을 먼저 물어요', why: '번호를 소리로만 부르면 놓치기 쉬워요. 화면 호출이나 손짓으로 알려 달라고 해요.' },
      { head: '유리나 마스크 너머면 글로 부탁해요', why: '창구 유리와 마스크는 소리도 줄이고 입모양도 가려요.' },
      { head: '적어야 할 곳은 손가락으로 짚어 달라고 해요', why: '서류 설명을 말로만 들으면 어느 칸인지 놓치기 쉬워요.' },
      { head: '통역이 필요하면 신청할 수 있는지 물어요', why: '수어 통역이나 문자 통역을 신청할 수 있는지 미리 물어 두면 편해요.' },
    ],
    ask: { text: '제 차례가 되면 손짓으로 알려 주세요', situation: 'office' },
    helps: ['글로 받음', '손짓 호출', '짚어서 알려 줌', '통역 신청'],
    hear: ['번호표 뽑으셨어요', '신분증 주시겠어요', '여기 적어 주세요', '저쪽 창구로 가세요'],
  },
  {
    id: 'restaurant',
    label: '식당·카페',
    tips: [
      { head: '벽이나 구석을 등지고 앉아요', why: '뒤에서 오는 소음이 줄고, 보청기나 인공와우의 앞쪽 마이크가 상대를 향해요.' },
      { head: '창문을 등지고 앉아요', why: '빛이 상대 얼굴에 들어야 입모양이 보여요. 상대가 창을 등지면 얼굴이 어두워요.' },
      { head: '주방, 계산대, 스피커, 문에서 먼 자리', why: '그릇 소리와 음악은 말소리와 같은 높이에 있어서 더 많이 가려요.' },
      { head: '붐비지 않는 시간이나 칸막이 자리', why: '손님이 적은 시간에는 같은 자리도 훨씬 조용해요. 자리 고르기로 두 자리를 재 보세요.' },
    ],
    ask: { text: '음악 소리를 조금 줄여 주실 수 있을까요?', situation: 'restaurant' },
    helps: ['벽을 등진 자리', '창문을 등진 자리', '소음에서 먼 자리', '음악을 줄여 달라고 함'],
    hear: ['몇 분이세요', '드시고 가세요', '포장해 가세요', '카드 꽂아 주세요'],
  },
  {
    id: 'meeting',
    label: '회의·수업',
    tips: [
      { head: '말하는 사람과 화면이 함께 보이는 앞자리', why: '얼굴과 자료를 번갈아 보느라 놓치는 말이 줄어요.' },
      { head: '안건이나 자료를 미리 받아요', why: '나올 낱말을 알고 있으면 덜 들려도 짐작하기 쉬워요.' },
      { head: '자막이나 문자 변환을 켜 달라고 해요', why: '화상 회의는 자막 켜기를 시작 전에 부탁해 두면 편해요.' },
      { head: '한 번에 한 사람씩 말해 달라고 처음에 말해요', why: '겹쳐 말하는 순간이 가장 어려워요. 시작할 때 한 번 부탁하는 게 덜 번거로워요.' },
    ],
    ask: { text: '한 번에 한 분씩 말씀해 주시면 잘 따라갈 수 있어요.', situation: 'meeting' },
    helps: ['앞자리', '자료를 미리 받음', '자막이나 문자', '한 사람씩 말하기'],
    hear: ['다음 안건으로 넘어갈게요', '질문 있으세요', '화면 보이세요', '다음 주까지 해 주세요'],
  },
  {
    id: 'transit',
    label: '차·대중교통',
    tips: [
      { head: '안내 방송은 화면과 앱으로 확인해요', why: '엔진과 바람 소리가 안내 방송의 낮은 소리를 많이 덮어요.' },
      { head: '차 안에서는 몸을 돌려 얼굴이 보이는 자리', why: '운전석 옆에서는 옆얼굴만 보여요. 중요한 이야기는 내려서 해요.' },
      { head: '창문을 닫고 음악과 라디오를 꺼요', why: '바람 소리와 음악이 줄면 말소리가 덜 묻혀요.' },
      { head: '더 잘 들리는 쪽에 상대가 오게 앉아요', why: '두 귀가 다르게 들리면 자리만 바꿔도 차이가 커요.' },
    ],
    ask: { text: '중요한 이야기는 내려서 마주 보고 해 주세요.', situation: 'general' },
    helps: ['화면 안내', '얼굴이 보이는 자리', '창문과 음악 끔', '잘 들리는 쪽'],
    hear: ['어디까지 가세요', '카드 대 주세요', '이번 역은 시청입니다', '내리실 분 계세요'],
  },
  {
    id: 'home',
    label: '집·가족 모임',
    tips: [
      { head: 'TV와 음악을 끄고 이야기해요', why: '배경 소리를 줄이는 것만으로 가장 큰 차이가 나요.' },
      { head: '부엌 물소리와 환풍기 옆을 피해요', why: '물과 바람 소리는 ㅅ, ㅊ 같은 높은 소리를 가려요.' },
      { head: '모두의 얼굴이 보이는 자리', why: '여럿이 모이면 누가 말하는지 보여야 따라갈 수 있어요.' },
      { head: '대화하는 법을 가족과 미리 나눠요', why: '“마주 보고, 입 가리지 말고, 바꿔 말해 주기”를 한 번 보여 주면 덜 반복하게 돼요.' },
    ],
    ask: { text: '한 사람씩, 저를 보고 말해 주세요.', situation: 'general' },
    helps: ['TV와 음악 끔', '얼굴이 보이는 자리', '한 사람씩 말하기', '함께 카드를 보여 줌'],
    hear: ['밥 먹었어', '이리 와 봐', '언제 와', '잘 지냈어'],
  },
  {
    id: 'hall',
    label: '강의·공연·예배',
    tips: [
      { head: '스피커 바로 앞보다 얼굴이 보이는 앞쪽 가운데', why: '스피커 앞은 크기만 크고 울림이 많아요. 말하는 사람 얼굴이 보이는 곳이 나아요.' },
      { head: '청각 보조 장치가 있는지 물어요', why: '유도 루프나 FM 장치가 있으면 보청기의 T코일(텔레코일)로 바로 들을 수 있어요.' },
      { head: '대본이나 자료를 미리 받아요', why: '노래 가사나 설교 본문을 알고 들으면 훨씬 잘 따라가요.' },
      { head: '자막이 있는 회차를 골라요', why: '공연과 영화는 자막이나 문자 해설 회차가 따로 있는 경우가 많아요.' },
    ],
    ask: { text: '청각 보조 장치(유도 루프나 FM)가 있나요?', situation: 'general' },
    helps: ['앞쪽 가운데', '보조 장치', '자료를 미리 받음', '자막 회차'],
    hear: ['자리에 앉아 주세요', '휴대폰을 꺼 주세요', '다 같이 일어나 주세요', '잠시 쉬었다 할게요'],
  },
];

/**
 * 목록에 없는 곳(사장님 2026-12-09 "기본으로 만들어진 쟤네 빼고 다른 상황에서는 못쓰는거잖아"): 어디서나 통하는 준비.
 * 먼저 알리기, 밝은 자리, 미리 적어 가기, 숫자는 글로 — 위 여덟 곳의 공통 조언만 모았다(새로 지어낸 약속 없음).
 */
export const OTHER: Place = {
  id: 'other',
  label: '다른 곳',
  tips: [
    { head: '도착하면 잘 못 듣는다고 먼저 알려요', why: '처음에 한 번 말해 두면 상대가 얼굴을 보고 천천히 말해 줘요. 카드로 보여 줘도 돼요.' },
    { head: '상대 얼굴이 밝게 보이는 자리', why: '창을 등지고 앉으면 상대 얼굴에 빛이 들어 입모양이 잘 보여요.' },
    { head: '물어볼 말을 미리 적어 가요', why: '물어볼 것을 적어 두면 되묻는 횟수가 줄고, 대답도 글로 받기 쉬워요.' },
    { head: '숫자와 시간은 글로 받아요', why: '숫자는 비슷하게 들리는 것이 많아 한 번 들은 것으로 확신하기 어려워요.' },
  ],
  ask: { text: '제가 잘 못 들어요. 얼굴을 보고 천천히 말씀해 주세요.', situation: 'general' },
  helps: ['먼저 알림', '밝은 자리', '미리 적어 감', '글로 받음'],
  hear: ['성함이 어떻게 되세요', '잠시만 기다려 주세요', '이쪽으로 오세요', '다시 말씀드릴까요'],
};

/** 적은 곳 이름의 낱말로 가까운 준비를 찾는다. 한 글자 이름(집·절·역·차)은 그 글자만 적었을 때만 맞춘다 */
const WORDS: [PlaceId, string[], string[]][] = [
  ['hospital', ['병원', '의원', '치과', '한의원', '약국', '보건소', '검진', '진료', '응급실', '이비인후과'], []],
  ['bank', ['은행', '증권', '대출', '통장', '보험'], []],
  ['office', ['관공서', '주민센터', '행정복지센터', '구청', '군청', '시청', '동사무소', '우체국', '세무서', '법원', '경찰서', '민원', '등기소', '출입국', '고용센터'], []],
  ['restaurant', ['식당', '카페', '음식점', '술집', '레스토랑', '빵집', '편의점', '마트', '시장', '가게', '매장', '미용실', '백화점'], []],
  ['meeting', ['회의', '수업', '학교', '강의실', '면접', '회사', '직장', '교육', '학원', '세미나', '상담'], []],
  ['transit', ['버스', '지하철', '택시', '기차', '공항', '비행기', '자동차', '운전', '터미널', '정류장', '기차역', '지하철역'], ['역', '차']],
  ['home', ['가족', '모임', '명절', '친척', '생일', '집들이', '시댁', '처가', '본가'], ['집']],
  ['hall', ['강의', '강연', '공연', '예배', '교회', '성당', '사찰', '영화', '콘서트', '결혼식', '장례식', '박물관', '전시', '미사', '법회'], ['절']],
];

export function matchPlace(text: string): Place | null {
  const t = text.replace(/\s+/g, '').toLowerCase();
  if (!t) return null;
  const exact = PLACES.find((p) => p.label.replace(/\s+/g, '') === t);
  if (exact) return exact;
  for (const [id, words, single] of WORDS) {
    if (single.includes(t) || words.some((w) => t.includes(w))) return PLACES.find((p) => p.id === id)!;
  }
  return null;
}

/** 'counter' was the shared 병원·관공서 창구 entry before the split; old links land on 병원. */
const ALIAS: Record<string, PlaceId> = { counter: 'hospital' };

export const placeById = (id: string | null | undefined) => {
  const key = id ? (ALIAS[id] ?? id) : id;
  return PLACES.find((p) => p.id === key) ?? PLACES[0]!;
};
