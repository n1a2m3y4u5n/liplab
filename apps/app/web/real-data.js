// 실제 서비스 모드(전시 아님)의 처음 값 — 작업 REAL
// data.js·dc3-extra.js 에는 시안(그림 맞추기용) 값이 들어 있다(영숙님, 7일 연습, 랭킹 이웃 …).
// 전시 모드는 exhibit.js 가 그 시안 값을 채워 쓰고, 실제 모드는 부팅 때 여기서 '처음이에요' 상태로 되돌린다.
// 이 뒤에는 learn-store.js(applyLearning)가 내 실제 기록으로만 값을 채운다.
import { USER, TODAY, OPEN_METRICS, PHONEMES, RANK_SEASON, QUICK_CARDS, LISTEN_STEPS } from './data.js';
import { TYPE_PROGRESS, PAST_SESSIONS, CAL_MONTH, SPEAK_DONE_SET, TOP_CONFUSED } from './screens/dc3-extra.js';

const ORD = ['첫째', '둘째', '셋째', '넷째', '다섯째'];

/** 이번 주(월~일) 시즌 이름과 남은 날 — 날짜에서 계산한다 */
export function seasonOf(now = new Date()) {
  const dow = (now.getDay() + 6) % 7; // 월=0
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  // 그 주의 목요일이 든 달·주차로 이름 붙인다(달 경계 주가 두 번 나오지 않게)
  const thu = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 3);
  const nth = Math.min(5, Math.ceil(thu.getDate() / 7));
  return { name: `${thu.getMonth() + 1}월 ${ORD[nth - 1]} 주 시즌`, daysLeft: Math.max(1, Math.round((sun.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000) + 1) };
}

/** 소리 체크가 찾은 시작점(0~4) → 듣기 여섯 단계 중 지금 단계(1~6) */
export const STEP_OF_POINT = [1, 1, 2, 4, 4]; // 시작 단계는 4단계까지(curriculum.js START_STAGE 와 같다)

/** 듣기 여섯 단계를 시작점에서 다시 정한다: 지금 단계만 'now', 나머지는 아직 안 한 단계('next') */
export function stepsForStart(point) {
  const now = STEP_OF_POINT[Number.isInteger(point) && point >= 0 && point < STEP_OF_POINT.length ? point : 3];
  return LISTEN_STEPS.map((s) => (s.n === now ? { state: 'now', progress: [0, 6] } : { state: 'next', progress: null }));
}

let done = false;
export function applyRealDefaults(now = new Date()) {
  if (done) return;
  done = true;
  USER.name = '';
  USER.greeting = '오늘의 연습';
  USER.device = '';
  USER.week.forEach((d) => { d.state = 'none'; });
  USER.weekDays = 0;
  USER.weekMinutes = 0;
  USER.familiar = 0;
  USER.earNoteDate = '';

  TODAY.title = '오늘의 연습';
  TODAY.meta = '';
  TODAY.pair = [];
  TODAY.go = '오늘의 학습';
  TODAY.review.pairs.length = 0;
  TODAY.review.line = '복습 예약 없음';

  OPEN_METRICS.clarity = 0;
  OPEN_METRICS.clarityNext = 10;
  OPEN_METRICS.realTier = '';
  OPEN_METRICS.realNext = '';
  OPEN_METRICS.monthDays = 0;
  OPEN_METRICS.adaptiveNote = '';

  PHONEMES.forEach((p) => { p.state = 'todo'; });
  SPEAK_DONE_SET.clear();
  TOP_CONFUSED.length = 0;
  TYPE_PROGRESS.forEach((t) => { t.done = 0; });
  PAST_SESSIONS.length = 0;

  LISTEN_STEPS.forEach((s, i) => {
    const b = stepsForStart(3)[i];
    s.state = b.state;
    if (b.progress) s.progress = b.progress; else delete s.progress;
  });

  const y = now.getFullYear(); const m = now.getMonth();
  CAL_MONTH.title = `${y}년 ${m + 1}월`;
  CAL_MONTH.startOffset = (new Date(y, m, 1).getDay() + 6) % 7;
  CAL_MONTH.daysInMonth = new Date(y, m + 1, 0).getDate();
  CAL_MONTH.today = now.getDate();
  CAL_MONTH.practiced.clear();

  // 랭킹: 서버 순위가 없으니 다른 사람·지난 리그 기록은 두지 않는다(내 기록은 기기에서)
  const s = seasonOf(now);
  RANK_SEASON.name = s.name;
  RANK_SEASON.theme = '';
  RANK_SEASON.daysLeft = s.daysLeft;
  RANK_SEASON.league = '새싹 리그';
  RANK_SEASON.leagueTier = 1;
  RANK_SEASON.myBest = 0;
  RANK_SEASON.myScore = 0;
  RANK_SEASON.history = [];
  RANK_SEASON.neighbors = [];

  // 자주 쓰는 말 중 예시 이름이 들어간 카드는 뺀다(내 이름은 카드 화면이 내 계정 이름으로 만든다)
  for (let i = QUICK_CARDS.length - 1; i >= 0; i--) if (typeof QUICK_CARDS[i] === 'string' && QUICK_CARDS[i].includes('김영숙')) QUICK_CARDS.splice(i, 1);
}
