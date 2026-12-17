// 스무고개의 질문·대답 문장을 만드는 순수 규칙(화면 코드 없음). 화면(play-twenty.js)과 음원 수집(tools/tts/collect-all-lines.mjs)이 같이 쓴다.
// 여기서 만들어지는 모든 문장이 음원 목록(tts-play.js KNOWN_KEYS)에 있어야 한다(시험: tools/tts-lines.test.mjs).
export const tail = (w) => { const c = [...String(w || '').replace(/[^가-힣]+$/, '')].pop()?.charCodeAt(0) ?? 0; return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0; };
/** 수박 → 수박이었어요, 사과 → 사과였어요 */
export const was = (w) => `${w}${tail(w) ? '이었어요' : '였어요'}`;

export const CATEGORY_QUESTIONS = {
  음식: '먹을 수 있는 음식인가요?',
  생활용품: '집에서 자주 쓰는 물건인가요?',
  교통: '이동할 때 타거나 쓰는 것인가요?',
  장소: '사람이 찾아가는 장소인가요?',
  자연: '자연 속에서 볼 수 있나요?',
  동물: '살아 움직이는 동물인가요?',
  옷: '몸에 입거나 걸치는 것인가요?',
  취미: '여가나 취미에 쓰나요?',
  도구: '무언가 만들거나 고치는 도구인가요?',
};

const FEATURE_QUESTIONS = {
  음식: ['차갑게 먹거나 시원한 편인가요?', '따뜻하게 조리해서 먹는 편인가요?'],
  생활용품: ['욕실이나 세면대 근처에서 쓰나요?', '손에 들고 매일 사용하는 물건인가요?'],
  교통: ['여러 사람이 함께 타는 대중교통인가요?', '바퀴가 달려 길이나 선로를 달리나요?'],
  장소: ['건물 안에서 볼일을 보는 곳인가요?', '야외에서 바람을 쐬는 공간인가요?'],
  자연: ['하늘이나 날씨와 관련된 것인가요?', '계절에 따라 모습이 뚜렷이 변하나요?'],
  동물: ['네 발로 걷거나 뛰어다니나요?', '물이나 하늘 가까이에서 자주 보나요?'],
  옷: ['추운 날씨에 몸을 따뜻하게 해 주나요?', '외출할 때 챙겨 입거나 신나요?'],
  취미: ['소리를 내거나 손으로 직접 만드나요?', '실내에서 차분히 즐길 수 있나요?'],
  도구: ['집안일이나 수리에 자주 쓰나요?', '측정하거나 살펴보는 데 쓰나요?'],
};

function hintToQuestion(hint) {
  const clean = String(hint || '').replace(/[.?!]$/, '').trim();
  if (/이에요$|예요$/.test(clean)) return `${clean.replace(/(이에요|예요)$/, '')}인가요?`;
  if (/있어요$/.test(clean)) return `${clean.replace(/있어요$/, '있나요')}?`;
  if (/없어요$/.test(clean)) return `${clean.replace(/없어요$/, '없나요')}?`;
  if (/해요$/.test(clean)) return `${clean.replace(/해요$/, '하나요')}?`;
  if (/돼요$/.test(clean)) return `${clean.replace(/돼요$/, '되나요')}?`;
  if (/담아요$/.test(clean)) return `${clean.replace(/담아요$/, '담나요')}?`;
  if (/비벼요$/.test(clean)) return `${clean.replace(/비벼요$/, '비비나요')}?`;
  if (/올려요$/.test(clean)) return `${clean.replace(/올려요$/, '올리나요')}?`;
  if (/써요$/.test(clean)) return `${clean.replace(/써요$/, '쓰나요')}?`;
  if (/가요$/.test(clean)) return `${clean.replace(/가요$/, '가나요')}?`;
  if (/와요$/.test(clean)) return `${clean.replace(/와요$/, '오나요')}?`;
  if (/나요$/.test(clean)) return `${clean}?`;
  if (/어요$|아요$/.test(clean)) return `${clean.replace(/(어요|아요)$/, '나요')}?`;
  if (/요$/.test(clean)) return `${clean.slice(0, -1)}나요?`;
  return `${clean}인가요?`;
}

function summarizeClue(hint) {
  const s = String(hint || '').replace(/[.?!]$/, '').trim();
  return s.length > 16 ? `${s.slice(0, 15)}…` : s;
}

export function buildQuestions(item, seed) {
  const allCats = Object.keys(CATEGORY_QUESTIONS);
  const wrongCat = allCats[(allCats.indexOf(item.category) + 2 + (seed % 4)) % allCats.length];
  const featPair = FEATURE_QUESTIONS[item.category] || ['일상에서 자주 접하는 것인가요?', '손으로 직접 들고 쓰나요?'];
  const h0 = item.hints[0] || '';
  const h1 = item.hints[1] || '';
  const isWarmOrIndoor = /따뜻|뜨거|끓|굽|집|실내|부엌|욕실|겨울|가을|손/.test(`${h0} ${h1}`);
  const qs = [
    { id: 'q1', text: CATEGORY_QUESTIONS[item.category] || '우리 주변에 있는 것인가요?', yes: true, shortClue: `${item.category} 쪽`, reply: `네! ${item.category} 쪽이에요.` },
    { id: 'q2', text: CATEGORY_QUESTIONS[wrongCat] || '바다에서만 볼 수 있나요?', yes: false, shortClue: `${wrongCat} 아님`, reply: `아니요, ${wrongCat}${tail(wrongCat) ? '은' : '는'} 아니에요.` },
    { id: 'q3', text: featPair[0], yes: !isWarmOrIndoor, shortClue: summarizeClue(h0), reply: `${!isWarmOrIndoor ? '네!' : '아니요, 오히려'} ${h0}` },
    { id: 'q4', text: featPair[1], yes: isWarmOrIndoor, shortClue: summarizeClue(h1), reply: `${isWarmOrIndoor ? '네!' : '아니요, 참고로'} ${h1}` },
  ];
  return seed % 2 === 1 ? [qs[1], qs[0], qs[2], qs[3]] : qs;
}

export const FIRST_SAY = '무엇을 생각하고 있을까요? 질문해 보세요!';

/** 한 문항에서 나올 수 있는 모든 말: 질문 대답(seed 0~3 모두), 정답 문장, 힌트 문장 */
export function twentyLines(item) {
  const out = new Set();
  for (let seed = 0; seed < 4; seed += 1) for (const q of buildQuestions(item, seed)) out.add(q.reply);
  out.add(`정답이에요! ${was(item.answer)}.`);
  out.add(`힌트 하나 더! ${item.hints[2]}`);
  return [...out];
}
