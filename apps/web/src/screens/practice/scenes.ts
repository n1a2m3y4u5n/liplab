import { HOSPITAL, type Phrase, type RepairScenario } from '../../data/curriculum';
import { STARTER_CARDS, type Situation as CardSituation } from '../../state/cards';

/**
 * 상황 대화 수업 하나(결정 0020, 고치기 3차): ① 들을 말(입 보고 고른 뒤 글자 확인) → ② 되묻기 → ③ 카드 담기.
 * 병원은 data/curriculum의 HOSPITAL을 그대로 쓴다. 은행은 새로 지어내지 않고 place/places.ts 은행 준비의
 * 들을 말('번호표 뽑으셨어요', '신분증 주시겠어요', '비밀번호 눌러 주세요', '여기 서명해 주세요')과 할 일
 * ('금액은 화면이나 영수증으로', '“30만 원 맞죠?”처럼 되말해 확인', '진동벨')을 창구에서 실제로 듣는 말로 이었다.
 *
 * 3단계 '여러 사람과 전화'(인공와우 사용자 3차 채점 5번 "내가 매일 힘든 곳은 회의와 전화"):
 * - 회의: 날짜·숫자·이름이 든 말. 되묻기에 '둘 중 하나로 묻기'("금요일이요, 목요일이요?")를 더했고, 카드는 대화 탭
 *   '모든 카드'의 회의 4장(state/cards SEED m-turns·m-hand·m-notes·m-caption)을 글자 그대로 가져온다.
 * - 전화: 입이 안 보여서 입 보고 고르기를 빼고(call), 들을 말은 미리 읽는 대본이다. 되묻기와 되말해 확인이 중심이고,
 *   카드는 전화 4장(p-text·p-confirm·p-numbers·p-relay). 이 문장들의 소리 클립은 아직 없다(지어낸 소리를 넣지 않는다).
 */
export type Scene = {
  id: 'hospital' | 'bank' | 'meeting' | 'phone';
  title: string;
  /** 들을 말 판의 제목: 말이 오가는 처음과 끝 */
  span: string;
  phrases: Phrase[];
  scenarios: RepairScenario[];
  cards: string[];
  /** 새로 담는 카드가 들어갈 묶음 */
  situation: CardSituation;
  /** 전화처럼 입이 안 보이는 곳: ① 입 보고 고르기를 빼고, 얼굴 자리에 통화에서 들을 말(대본)을 둔다 */
  call?: boolean;
};

/** 대화 탭 '모든 카드'의 기본 카드 글(state/cards SEED). 기본 카드 글이 바뀌면 장면 카드도 함께 따라간다 */
const starter = (id: string): string => {
  const c = STARTER_CARDS.find((x) => x.id === id);
  if (!c) throw new Error(`기본 카드 ${id}가 없어요`);
  return c.text;
};
/** 장면에 잇는 기본 카드: 회의 4장, 전화 4장 */
export const MEETING_CARD_IDS = ['m-turns', 'm-hand', 'm-notes', 'm-caption'] as const;
export const PHONE_CARD_IDS = ['p-text', 'p-confirm', 'p-numbers', 'p-relay'] as const;

const BANK: Omit<Scene, 'id' | 'title' | 'span' | 'situation'> = {
  phrases: [
    { text: '번호표 뽑으셨어요?', key: '번호표', part: '대기' },
    { text: '어떤 업무 보러 오셨어요?', key: '업무', part: '대기' },
    { text: '앉아서 기다려 주세요.', key: '기다려', part: '대기' },
    { text: '237번 고객님, 3번 창구로 오세요.', key: '3번 창구', part: '대기' },
    { text: '신분증 주시겠어요?', key: '신분증', part: '창구' },
    { text: '통장 가져오셨어요?', key: '통장', part: '창구' },
    { text: '비밀번호 눌러 주세요.', key: '비밀번호', part: '창구' },
    { text: '여기 서명해 주세요.', key: '서명', part: '창구' },
    { text: '얼마 찾으시겠어요?', key: '얼마', part: '금액·마무리' },
    { text: '30만 원 맞으세요?', key: '30만 원', part: '금액·마무리' },
    { text: '영수증 드릴까요?', key: '영수증', part: '금액·마무리' },
    { text: '더 필요하신 거 있으세요?', key: '필요', part: '금액·마무리' },
  ],
  cards: [
    '천천히 한 번 더 말씀해 주세요',
    '글로 써 주시겠어요?',
    '제가 소리를 잘 못 들어요. 번호표 대신 진동벨이 있을까요?',
    '금액은 화면으로 보여 주세요',
    '번호를 화면에서 볼 수 있을까요?',
    '제 쪽을 보고 말씀해 주세요',
  ],
  scenarios: [
    {
      id: 'call', place: '대기석, 번호를 부를 때', said: '237번 고객님, 3번 창구로 오세요.',
      heard: ['237번 고객님,', null, '창구로 오세요.'],
      options: [
        { text: '네?', kind: 'vague' },
        { text: '몇 번 창구로 가면 돼요?', kind: 'open' },
        { text: '(아무 창구로 그냥 간다)', kind: 'vague' },
      ],
      best: 1,
      why: '번호는 들었고 창구만 놓쳤어요. 놓친 부분만 물으면 상대는 숫자 하나만 다시 말하면 돼요.',
    },
    {
      id: 'amount', place: '출금 창구, 금액을 확인할 때', said: '30만 원 찾으시는 거 맞으세요?',
      heard: ['30', null, '찾으시는 거 맞으세요?'],
      options: [
        { text: '네, 맞아요.', kind: 'vague' },
        { text: '얼마라고 하셨어요?', kind: 'open' },
        { text: '30만 원이요? 금액을 화면으로 보여 주시겠어요?', kind: 'specific' },
      ],
      best: 2,
      why: '금액은 짐작으로 “네” 하면 안 돼요. 들은 숫자로 확인하고, 화면이나 영수증으로 한 번 더 봐요.',
    },
    {
      id: 'pin', place: '유리 창구, 마주 앉은 직원', said: '비밀번호 네 자리 눌러 주세요.',
      heard: ['비밀번호', null, null],
      options: [
        { text: '네?', kind: 'vague' },
        { text: '비밀번호 누르라는 말씀이세요?', kind: 'specific' },
        { text: '다시 한 번 말씀해 주세요.', kind: 'vague' },
      ],
      best: 1,
      why: '들은 낱말 하나로 확인하면 상대는 “네”만 하면 돼요. 유리 너머라 잘 안 들리면 글로 부탁해도 돼요.',
    },
  ],
};

/**
 * 회의: 날짜·숫자·이름처럼 놓치면 곤란한 말을 꼭 잡을 말로 둔다. 장소 준비 '회의·수업'의 들을 말('화면 보이세요',
 * '다음 안건으로 넘어갈게요', '질문 있으세요')을 그대로 넣었다.
 */
const MEETING: Omit<Scene, 'id' | 'title' | 'span' | 'situation'> = {
  phrases: [
    { text: '화면 보이세요?', key: '화면', part: '시작' },
    { text: '오늘 안건은 세 가지예요.', key: '세 가지', part: '시작' },
    { text: '지난주 회의록 보셨어요?', key: '회의록', part: '시작' },
    { text: '박 과장님 먼저 말씀해 주세요.', key: '박 과장', part: '시작' },
    { text: '이번 건 금요일까지 가능할까요?', key: '금요일', part: '안건' },
    { text: '이 부분은 김 대리님이 맡아 주세요.', key: '김 대리', part: '안건' },
    { text: '예산은 이백만 원 안으로 맞춰 주세요.', key: '이백만 원', part: '안건' },
    { text: '다음 안건으로 넘어갈게요.', key: '다음 안건', part: '안건' },
    { text: '회의를 2시에서 3시로 옮길게요.', key: '3시', part: '일정·마무리' },
    { text: '다음 회의는 목요일 오전 10시예요.', key: '목요일', part: '일정·마무리' },
    { text: '질문 있으세요?', key: '질문', part: '일정·마무리' },
    { text: '정리한 내용은 메일로 보낼게요.', key: '메일', part: '일정·마무리' },
  ],
  cards: [
    ...MEETING_CARD_IDS.map(starter),
    '날짜와 숫자는 화면이나 채팅에 적어 주세요',
    starter('g-face'),
  ],
  scenarios: [
    {
      id: 'friday', place: '마감 이야기, 팀 회의 중', said: '이번 건 금요일까지 가능할까요?',
      heard: ['이번 건', null, '요일까지 가능할까요?'],
      options: [
        { text: '네, 가능해요.', kind: 'vague' },
        { text: '언제까지라고 하셨어요?', kind: 'open' },
        { text: '금요일이요, 목요일이요?', kind: 'either' },
      ],
      best: 2,
      why: '‘요일’까지는 들었고 금요일인지 목요일인지만 헷갈려요. 둘 중 하나로 물으면 상대는 한 낱말로 답하고, 회의도 끊기지 않아요.',
    },
    {
      id: 'move', place: '시간 변경, 회의 끝 무렵', said: '회의를 2시에서 3시로 옮길게요.',
      heard: ['회의를 2시에서', null, '옮길게요.'],
      options: [
        { text: '3시요, 4시요?', kind: 'either' },
        { text: '(2시에 그대로 들어간다)', kind: 'vague' },
        { text: '몇 시로 옮기신다고요?', kind: 'open' },
      ],
      best: 2,
      why: '바뀐 시간은 하나도 못 들었어요. 짐작할 후보가 없으면 둘 중 하나로 찍지 말고 놓친 부분만 물어요. 바뀐 시간은 채팅으로도 받아 두세요.',
    },
    {
      id: 'who', place: '일 나누기, 팀 회의 중', said: '이 부분은 김 대리님이 맡아 주세요.',
      heard: ['이 부분은', null, '맡아 주세요.'],
      options: [
        { text: '누가 맡는다고 하셨어요?', kind: 'open' },
        { text: '(내가 맡는 줄 알고 받아 적는다)', kind: 'vague' },
        { text: '네?', kind: 'vague' },
      ],
      best: 0,
      why: '누가 맡는지가 이 말의 핵심이에요. 짐작해서 받아 적지 말고 그 부분만 물어요.',
    },
  ],
};

/**
 * 전화: 본인 확인, 택배, 예약 변경 전화에서 듣는 말. 입이 안 보이므로 되묻기는 놓친 곳만 묻기와 들은 말로 되말해
 * 확인하기, 그리고 날짜·숫자는 문자로 받기를 연습한다.
 */
const PHONE: Omit<Scene, 'id' | 'title' | 'span' | 'situation'> = {
  phrases: [
    { text: '여보세요, 예약 확인차 전화드렸어요.', key: '예약 확인', part: '받기·본인 확인' },
    { text: '성함이 어떻게 되세요?', key: '성함', part: '받기·본인 확인' },
    { text: '본인 확인을 위해 생년월일 말씀해 주세요.', key: '생년월일', part: '받기·본인 확인' },
    { text: '휴대폰 번호 뒷자리 네 자리 불러 주세요.', key: '뒷자리', part: '받기·본인 확인' },
    { text: '택배인데요, 지금 댁에 계세요?', key: '택배', part: '택배' },
    { text: '문 앞에 두고 갈까요?', key: '문 앞', part: '택배' },
    { text: '오늘 오후 2시에서 4시 사이에 가요.', key: '2시에서 4시', part: '택배' },
    { text: '경비실에 맡겨 둘게요.', key: '경비실', part: '택배' },
    { text: '그날은 예약이 다 찼어요.', key: '다 찼어요', part: '예약 변경' },
    { text: '목요일 3시로 바꿔 드릴까요?', key: '목요일 3시', part: '예약 변경' },
    { text: '바뀐 예약은 문자로 보내 드릴게요.', key: '문자', part: '예약 변경' },
    { text: '다른 궁금한 점 있으세요?', key: '궁금한 점', part: '예약 변경' },
  ],
  cards: [
    ...PHONE_CARD_IDS.map(starter),
    starter('g-slow'),
    '제가 잘 못 들어서 몇 번 되물을 수 있어요',
  ],
  scenarios: [
    {
      id: 'birth', place: '본인 확인, 병원 예약 전화', said: '본인 확인을 위해 생년월일 앞 여섯 자리 말씀해 주세요.',
      heard: ['본인 확인을 위해', null, '말씀해 주세요.'],
      options: [
        { text: '네?', kind: 'vague' },
        { text: '(이름을 말한다)', kind: 'vague' },
        { text: '무엇을 말씀드리면 될까요?', kind: 'open' },
      ],
      best: 2,
      why: '무엇을 말해 달라는지만 놓쳤어요. 짐작해서 다른 걸 말하면 통화가 길어져요. 그 부분만 물어요.',
    },
    {
      id: 'parcel', place: '택배 기사, 도착 시간 안내', said: '오늘 오후 2시에서 4시 사이에 가요.',
      heard: ['오늘 오후 2시에서', null, '사이에 가요.'],
      options: [
        { text: '네, 알겠습니다.', kind: 'vague' },
        { text: '2시에서 몇 시 사이요?', kind: 'open' },
        { text: '다시 한 번 말씀해 주세요.', kind: 'vague' },
      ],
      best: 1,
      why: '들은 ‘2시’는 되말하고 놓친 끝 시간만 물어요. 상대는 숫자 하나만 다시 말하면 돼요.',
    },
    {
      id: 'change', place: '예약 변경, 날짜를 바꿀 때', said: '예약을 목요일 3시로 바꿔 드릴게요.',
      heard: ['예약을', null, '3시로 바꿔 드릴게요.'],
      options: [
        { text: '네, 감사합니다.', kind: 'vague' },
        { text: '목요일이요, 금요일이요?', kind: 'either' },
        { text: '3시요? 바뀐 날짜는 문자로 보내 주시겠어요?', kind: 'specific' },
      ],
      best: 2,
      why: '요일은 하나도 못 들었으니 둘 중 하나로 찍지 말아요. 들은 ‘3시’로 확인하고, 날짜는 문자로 받아 두면 정확해요.',
    },
  ],
};

export const SCENES: Record<Scene['id'], Scene> = {
  hospital: { id: 'hospital', title: '병원', span: '접수부터 수납까지', situation: 'hospital', ...HOSPITAL },
  // 새로 담는 카드는 '모든 카드'의 은행 묶음으로(예전 'office'는 은행 묶음이 생기기 전 값)
  bank: { id: 'bank', title: '은행', span: '번호표부터 금액 확인까지', situation: 'bank', ...BANK },
  meeting: { id: 'meeting', title: '회의', span: '안건부터 일정 바꾸기까지', situation: 'meeting', ...MEETING },
  phone: { id: 'phone', title: '전화', span: '본인 확인부터 예약 변경까지', situation: 'phone', call: true, ...PHONE },
};

export const sceneById = (id: string | undefined): Scene | null => (id && id in SCENES ? SCENES[id as Scene['id']] : null);

/** 말이 오가는 순서대로의 칸(접수 → 진료 → 수납·약) */
export function partsOf(s: Scene): { name: string; list: Phrase[] }[] {
  const m = new Map<string, Phrase[]>();
  s.phrases.forEach((p) => m.set(p.part, [...(m.get(p.part) ?? []), p]));
  return [...m.entries()].map(([name, list]) => ({ name, list }));
}

/**
 * 입 보고 고르기의 보기 셋: 정답(꼭 잡을 말)과 같은 칸의 다른 꼭 잡을 말 둘. 문장 안에 들어 있는 말이나 정답과
 * 겹치는 말(번호·번호표)은 빼고, 정답 자리는 문장마다 돌린다. 늘 같은 보기가 나와 다시 해도 흔들리지 않는다.
 */
export function choicesFor(s: Scene, i: number): string[] {
  const p = s.phrases[i]!;
  const fits = (k: string) => k !== p.key && !p.text.includes(k) && !k.includes(p.key) && !p.key.includes(k);
  const same = s.phrases.filter((q) => q.part === p.part).map((q) => q.key);
  const at = same.indexOf(p.key);
  const pool = [...same.slice(at + 1), ...same.slice(0, at), ...s.phrases.map((q) => q.key)].filter(fits);
  const others = [...new Set(pool)].slice(0, 2);
  const out = [...others];
  out.splice(i % 3, 0, p.key);
  return out;
}
