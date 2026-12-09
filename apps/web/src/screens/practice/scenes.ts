import { HOSPITAL, type Phrase, type RepairScenario } from '../../data/curriculum';
import type { Situation as CardSituation } from '../../state/cards';

/**
 * 상황 대화 수업 하나(결정 0020, 고치기 3차): ① 들을 말(입 보고 고른 뒤 글자 확인) → ② 되묻기 → ③ 카드 담기.
 * 병원은 data/curriculum의 HOSPITAL을 그대로 쓴다. 은행은 새로 지어내지 않고 place/places.ts 은행 준비의
 * 들을 말('번호표 뽑으셨어요', '신분증 주시겠어요', '비밀번호 눌러 주세요', '여기 서명해 주세요')과 할 일
 * ('금액은 화면이나 영수증으로', '“30만 원 맞죠?”처럼 되말해 확인', '진동벨')을 창구에서 실제로 듣는 말로 이었다.
 */
export type Scene = {
  id: 'hospital' | 'bank';
  title: string;
  /** 들을 말 판의 제목: 말이 오가는 처음과 끝 */
  span: string;
  phrases: Phrase[];
  scenarios: RepairScenario[];
  cards: string[];
  /** 새로 담는 카드가 들어갈 묶음 */
  situation: CardSituation;
};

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

export const SCENES: Record<Scene['id'], Scene> = {
  hospital: { id: 'hospital', title: '병원', span: '접수부터 수납까지', situation: 'hospital', ...HOSPITAL },
  bank: { id: 'bank', title: '은행', span: '번호표부터 금액 확인까지', situation: 'office', ...BANK },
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
