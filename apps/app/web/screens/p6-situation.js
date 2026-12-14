// P6 · 상황 대화
// - 장소가 정해져 있으면(?place=hospital) 바로 대화 화면 (한 사람씩 크게). 대화 화면은 p9-play.js 와 같은 것을 쓴다.
// - 장소가 없으면 이름만 있는 장소 목록 + '내 상황 만들기'
import { nHead, nRow, nButton } from '../nd.js';
import { SITUATION_SCENES } from './practice-extra.js';
import { renderTalk, mountTalk } from './p9-play.js';

export const nd = true;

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

/* 장소마다 말을 거는 사람 (한 대화 안에서 자리가 바뀌면 이름도 바뀐다) */
const WHO = {
  hospital: { role: '의사', parts: { 접수: '접수 직원', '수납·약': '수납 직원' } },
  bank: { role: '창구 직원', parts: { 대기: '안내 직원' } },
  meeting: { role: '동료' },
};
const ALL_SCENES = [
  ...SITUATION_SCENES.map((s) => ({ ...s, role: WHO[s.id]?.role ?? '직원', who: WHO[s.id]?.parts ?? {} })),
  ...EXTRA_SCENES,
];
export function findScene(id) { return ALL_SCENES.find((s) => s.id === id) || null; }
const wanted = (ctx) => findScene(ctx.query.get('place') || ctx.query.get('start') || ctx.query.get('scene'));

export function render(ctx) {
  const scene = wanted(ctx);
  if (scene) {
    // 대화 화면은 메뉴 없이 꽉 차게. 장소 목록과 주소가 같아서 배치를 여기서 바꾼다
    document.getElementById('app').dataset.layout = 'focus';
    return renderTalk(ctx, scene);
  }
  return `<div class="n-page">
    ${nHead({ title: '상황 대화', back: '#/practice' })}
    <div class="nk-places">
      <div class="n-rows">${ALL_SCENES.map((s) => nRow({ label: s.title, href: `#/practice/situation?place=${encodeURIComponent(s.id)}` })).join('')}</div>
      ${nButton({ label: '내 상황 만들기', kind: 'main', href: '#/practice/my-situation', block: true, cls: 'nk-places__new' })}
    </div>
  </div>`;
}

export function mount(view, ctx) {
  const scene = wanted(ctx);
  return scene ? mountTalk(view, ctx, scene) : undefined;
}
