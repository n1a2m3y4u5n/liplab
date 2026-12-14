// 내 상황 만들기 입력: 자유 글 + 선택해서 더하기(칩). 순수 코드라 화면 없이 시험할 수 있다.
// 개인정보는 보내기 전에 여기서 먼저 가리고(○○), 서버(modules/gen/service.py mask_pii)가 한 번 더 가린다. 두 쪽 규칙은 같게 둔다.

export const MAX_TEXT = 300;
export const MAX_ITEMS = 5;

export const PLACE_CHIPS = ['병원', '약국', '은행', '카페', '마트', '주민센터', '대중교통', '식당', '택배·우편', '학교', '회사', '전화'];
export const WHO_CHIPS = ['의사', '간호사', '접수 직원', '약사', '창구 직원', '점원', '선생님', '팀장', '면접관', '상담원', '기사님'];
export const TONES = ['친절', '바쁨', '빠름', '사투리 섞임'];
export const ENVS = ['시끄러움', '마스크', '전화', '멀리서', '여럿이 말함'];
export const HEARINGS = ['보청기', '인공와우', '독화 위주'];
export const GOALS = ['예약 잡기', '설명 듣기', '부탁하기', '거절하기', '항의하기'];

/** 칸 안에서 몇 초마다 바뀌는 예시 */
export const EXAMPLES = [
  '내일 이비인후과 첫 진료인데 의사 선생님이 마스크를 쓰고 있을 것 같아요',
  '회사 회의에서 팀장님께 일정 미뤄 달라고 해야 해요',
  '아이 학교 상담에서 선생님과 이야기해요',
  '은행에서 통장을 새로 만들어야 하는데 창구가 많이 시끄러워요',
  '택배 기사님과 전화로 배송 시간을 정해야 해요',
];

/* ───────── 개인정보 가림 ───────── */
const SURNAMES = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용';
const PII = [
  ['주민번호', /\d{6}[-\s]?[1-4]\d{6}/g],
  ['전화번호', /(?<!\d)0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g],
  ['이메일', /[\w.+-]+@[\w-]+\.[\w.-]+/g],
  ['카드·계좌번호', /(?<!\d)\d{4}[-\s]\d{4}[-\s]\d{4}[-\s]\d{4}(?!\d)|(?<!\d)\d{9,}(?!\d)/g],
  ['이름', new RegExp(`[${SURNAMES}][가-힣]{2}\\s?(?:님|씨(?!앗|름|발|족|알|구))`, 'g')],
];
/** 전화번호·주민번호·이메일·카드/계좌번호·'김지은 님' 같은 이름을 ○○로 가린다. { text, kinds } */
export function maskPII(text) {
  let out = String(text ?? '');
  const kinds = [];
  for (const [kind, re] of PII) {
    re.lastIndex = 0;
    if (re.test(out)) { kinds.push(kind); re.lastIndex = 0; out = out.replace(re, '○○'); }
  }
  return { text: out, kinds };
}
/** 칸마다 가림 안내 문장. 가릴 것이 없으면 빈 글 */
export function piiNotice(setup) {
  const all = new Set();
  for (const v of [setup.text, setup.place, setup.who, ...setup.wants, ...setup.words]) maskPII(v).kinds.forEach((k) => all.add(k));
  if (!all.size) return '';
  const names = [...all].join('·'); const c = names.slice(-1).charCodeAt(0);
  return `${names}${(c - 0xac00) % 28 ? '이' : '가'} 있어서 ○○로 가려서 보내요`;
}

/* ───────── 입력 상태 ───────── */
export const emptySetup = () => ({ text: '', place: '', who: '', wants: [], tone: '', env: [], hearing: '', goal: '', words: [] });

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** 대화를 만들 수 있는지: 자유 글이 있거나, 장소·상대 중 하나라도 골랐으면 된다(세 칸 필수 아님) */
export function canMake(s) {
  return clip(s.text, MAX_TEXT).length >= 2 || !!clip(s.place, 20) || !!clip(s.who, 20);
}

/** 받침이 있으면 '과', 없으면 '와' */
const gwa = (w) => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '과' : '와'; };

/** 서버에 보낼 상황 글. 자유 글이 없으면 고른 장소·상대로 한 문장을 만든다 */
export function composeText(s) {
  const t = clip(s.text, MAX_TEXT);
  if (t.length >= 2) return t;
  const place = clip(s.place, 20); const who = clip(s.who, 20);
  if (place && who) return `${place}에서 ${who}${gwa(who)} 이야기해요`;
  return place ? `${place}에서 이야기해요` : who ? `${who}${gwa(who)} 이야기해요` : '';
}

/** 서버 요청 몸통(가림 처리 끝). 빈 칸은 보내지 않는다 */
export function toApiBody(s, { turns = 8, level = 'auto' } = {}) {
  const m = (v) => maskPII(v).text;
  const list = (a, each) => [...new Set((a || []).map((x) => m(clip(x, each))).filter(Boolean))].slice(0, MAX_ITEMS);
  const body = { situation: m(composeText(s)).slice(0, MAX_TEXT), turns, difficulty: level };
  const place = m(clip(s.place, 20)); if (place) body.place = place;
  const who = m(clip(s.who, 20)); if (who) body.other_role = who;
  const wants = list(s.wants, 40); if (wants.length) body.wants = wants;
  if (TONES.includes(s.tone)) body.tone = s.tone;
  const env = (s.env || []).filter((e) => ENVS.includes(e)); if (env.length) body.env = [...new Set(env)];
  if (HEARINGS.includes(s.hearing)) body.hearing_style = s.hearing;
  if (GOALS.includes(s.goal)) body.goal = s.goal;
  const words = list(s.words, 12); if (words.length) body.must_words = words;
  return body;
}

/** 옛 저장값({ blanks:{where,who,say} } 또는 { title, place, role })을 새 입력 상태로 */
export function fromSaved(item) {
  const s = emptySetup();
  if (!item) return s;
  if (item.setup) return { ...s, ...item.setup, wants: [...(item.setup.wants || [])], env: [...(item.setup.env || [])], words: [...(item.setup.words || [])] };
  const b = item.blanks;
  if (b) {
    s.text = clip(`${b.where}에서 ${b.who}에게 "${b.say}" 하고 말할래요.`, MAX_TEXT);
    s.place = clip(b.where, 20); s.who = clip(b.who, 20);
    return s;
  }
  s.text = clip(item.title || '', MAX_TEXT);
  return s;
}

/** 이 입력으로 만든 대화의 이름(저장 목록용) */
export function titleOf(s) { return clip(composeText(s), 40) || '내 상황'; }

/** 내 정보의 '쓰는 기기'를 청취 방식 칩으로. 모르면 빈 값 */
export function hearingFromProfile(v) {
  return v === '보청기' ? '보청기' : v === '인공와우' ? '인공와우' : '';
}
