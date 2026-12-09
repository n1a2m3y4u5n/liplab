import { useMemo } from 'react';
import { LIP_LESSONS, type UnitId } from '../data/curriculum';
import { todayPlan, type Plan } from '../session/plan';
import { lipsProgress, useLipsPlayed, type LessonState } from '../state/lips';
import { usePractice, type SessionLog } from '../state/practice';
import { useProfile } from '../state/profile';
import { SPEAK_FAMILIAR_DAYS, passDays } from '../state/speakDone';

/**
 * 학습 종류 넷 × 단계(결정 0018). 오늘 화면과 학습 탭이 같은 값을 읽는다.
 * - 잠그지 않는다. 내 수준에 맞는 자리에 '추천'만 붙인다(사장님 2026-12-09 "그 사람 학습 수준에 맞는 것을 추천하되
 *   다른 학습 유형도 선택해서 할 수 있게").
 * - 듣기 추천은 오늘 연습(todayPlan: 시작점 + 익숙해진 소리), 독화는 아직 안 본 첫 수업, 다 봤으면 아직 익숙하지 않은
 *   첫 수업의 문제. 말하기는 아직 익숙하지 않은 첫 수업(판정 기록), 상황 대화는 아직 끝까지 해 보지 않은 첫 수업.
 */
/* 이 파일은 가볍게 둔다(오늘 화면이 첫 묶음에 싣는다). 듣기 단원의 소리 자료가 드는 계산은 tracks.ts에. */


export type TrackId = 'listen' | 'lips' | 'speak' | 'talk';
export const TRACK_IDS: TrackId[] = ['listen', 'lips', 'speak', 'talk'];
/**
 * 진도 숫자의 이름(학습과학 3차 채점 1번: 모든 종류에서 '맞혀서 익숙해진 것'만 센다).
 * - 듣기: 짝이 모두 익숙해진 수업. 독화: 2단계 '입만 보고 고르기'에서 익숙해진 수업(1단계 '봤어요'는 따로 센다).
 * - 말하기: 다른 날 두 번 '알맞게' 해낸 수업(state/speakDone). 열어 보기만으로는 오르지 않는다.
 * - 상황 대화: 들을 말이나 되묻기를 끝까지 한 수업이라 '해 본 수업'.
 */
export const doneWord = (id: TrackId) => (id === 'talk' ? '해 본 수업' : '익숙해진 수업');

export type ItemState = 'new' | 'doing' | 'done' | 'soon';
export type Item = {
  key: string;
  title: string;
  /** 한 줄 설명: 무엇을 하는지 */
  detail: string;
  /** 글자 칩(ㅗ·ㅜ 같은 오늘의 소리), 없으면 비움 */
  tag?: string;
  to: string | null;
  state: ItemState;
  /** 상태 한 마디: '처음', '연습 중 2/3', '익숙해짐', '곧 열려요' */
  stateText: string;
  /** 진도 막대에 넣는지(소리 목록만 보여 주는 단원은 빼고) */
  counts: boolean;
  /** 학습 탭 '다음 수업' 큰 제목(없으면 title). 장소 이름만으로는 무엇을 하는지 안 보일 때 */
  lead?: string;
  /** 시작 단추 말(없으면 '<title> 시작') */
  go?: string;
  /**
   * 학습 탭 줄 오른쪽 값, 세는 것의 이름까지: '익숙한 짝 1/3', '익숙해요', '해낸 날 1/2', '봤어요'. 비우면 보이지 않는다
   * (학습과학 3차 채점 1·4번: '하는 중 0/3'은 무엇의 0/3인지 말하지 않았다)
   */
  value?: string;
  /** 무대 지도 칸의 큰 글자(소리 글자 'ㅁ·ㅅ·ㄷ', 단원 표시 '가나') */
  mark?: string;
  /** 수업 안에서 센 것: 익숙한 짝(듣기 사다리), 익숙한 연습(듣기 단원), 해낸 날(말하기) */
  got?: number;
  of?: number;
  /** 듣기 사다리 수업에서 첫 시도가 가장 낮은 짝('ㅅ/ㅊ', 0.5). 한 번도 듣지 않았으면 없음 */
  low?: { label: string; acc: number };
  /** 듣기 사다리 수업의 짝마다 상태(learn/pairs의 짝, 학습 탭 무대의 '지금' 칸에 짝 글자로 보인다) */
  parts?: { label: string; state: ItemState }[];
};
/**
 * word: 이 단계 줄 숫자의 이름('익숙한 수업', '본 수업', '해 본 수업'). tally: 종류 전체 진도에 넣는지
 * (독화 1단계 '봤어요'는 넣지 않는다).
 */
export type Level = { n: number; title: string; what: string; items: Item[]; done: number; doing: number; total: number; soon: boolean; word: string; tally: boolean };
export type TrackView = {
  id: TrackId;
  name: string;
  /** 진도 숫자의 이름(doneWord) */
  word: string;
  /** 한 줄: 이 학습이 무엇인지 */
  what: string;
  levels: Level[];
  /** 지금 단계(0부터) */
  at: number;
  /** 이 종류에서 다음에 할 것(추천) */
  next: Item | null;
  done: number;
  /** 시작했지만 아직 익숙해지지 않은 수업 */
  doing: number;
  total: number;
};

export const TRACK_NAME: Record<TrackId, string> = { listen: '듣기', lips: '독화', speak: '말하기', talk: '상황 대화' };
export const TRACK_WHAT: Record<TrackId, string> = {
  listen: '소리를 귀로 구별해요. 큰 차이부터 작은 차이로',
  lips: '소리 없이 입모양만 보고 알아들어요',
  speak: '내 목소리의 크기·높낮이·입모양을 눈으로 보며 말해요',
  talk: '병원 같은 곳에서 오갈 말을 미리 읽고, 못 들었을 때 되묻는 법',
};

export const level = (n: number, title: string, what: string, items: Item[], o: { word?: string; tally?: boolean } = {}): Level => {
  const counted = items.filter((i) => i.counts);
  return {
    n, title, what, items,
    done: counted.filter((i) => i.state === 'done').length,
    doing: counted.filter((i) => i.state === 'doing').length,
    total: counted.length,
    soon: items.length > 0 && items.every((i) => i.state === 'soon'),
    word: o.word ?? '익숙한 수업',
    tally: o.tally ?? true,
  };
};
export const finish = (id: TrackId, levels: Level[], at: number, next: Item | null): TrackView => {
  const tally = levels.filter((l) => l.tally);
  return {
    id, name: TRACK_NAME[id], word: doneWord(id), what: TRACK_WHAT[id], levels, at, next,
    done: tally.reduce((n, l) => n + l.done, 0),
    doing: tally.reduce((n, l) => n + l.doing, 0),
    total: tally.reduce((n, l) => n + l.total, 0),
  };
};
export const soon = (key: string, title: string, detail: string): Item => ({ key, title, detail, to: null, state: 'soon', stateText: '곧 열려요', counts: false });

/* ── 듣기 단계(메타) ─────────────────────────────── */

/** 사다리 단계가 들어가는 듣기 단계(0부터) */
// 방식·위치 구별(2026-12-09 사다리에 더함)은 자음 단계의 첫 자리
export const LADDER_LEVEL: Record<string, number> = { detect: 0, vowels: 1, 'o-u': 1, manner: 2, place: 2, 's-j-ch': 2, aspirated: 2, tense: 2, finals: 2 };
export const LISTEN_LEVELS: { title: string; what: string; units: UnitId[] }[] = [
  { title: '소리 알아차리기', what: '소리가 있는지, 몇 번인지, 무슨 소리인지', units: ['L0', 'L1'] },
  { title: '모음', what: 'ㅏ·ㅣ·ㅜ처럼 크게 다른 모음부터 ㅗ/ㅜ까지', units: ['L2'] },
  { title: '자음', what: '소리 내는 방식과 자리, 첫소리, 거센소리, 된소리, 받침', units: ['L3'] },
  { title: '낱말과 숫자', what: '낱말을 듣고 고르기, 가격·시간·번호', units: ['L4', 'L7'] },
  { title: '문장', what: '짧은 구에서 문장, 질문에 답하기까지', units: ['L5'] },
  { title: '실생활', what: '소음 속, 전화 음질, 안내 방송', units: ['L6'] },
];

/* ── 독화: 입모양 익히기 → 입만 보고 고르기 → 문장 읽기 ─────────────── */

export function lipsTrack(sessions: SessionLog[], played: Record<string, number>): TrackView {
  const prog = lipsProgress(sessions, played) as Record<string, { state: LessonState }>;
  const st = (id: string): LessonState => prog[id]?.state ?? 'new';
  const look = LIP_LESSONS.map((l): Item => {
    const seen = st(l.id) !== 'new';
    const tag = l.jamo.join('·');
    return { key: `lips:${l.id}`, title: l.title, detail: l.summary, tag, mark: tag, to: `/practice/lips/${l.id}`, state: seen ? 'done' : 'new', stateText: seen ? '봤어요' : '처음', value: seen ? '봤어요' : '', counts: true };
  });
  const read = LIP_LESSONS.map((l): Item => {
    const s = st(l.id);
    const state: ItemState = s === 'familiar' ? 'done' : s === 'practising' ? 'doing' : 'new';
    const tag = l.jamo.join('·');
    return {
      key: `lipsq:${l.id}`,
      title: `${l.title} 고르기`,
      detail: l.limit ? '입으로는 비슷해서 소리와 함께 골라요' : `${l.jamo.join(', ')}이 든 낱말을 입모양만 보고 골라요`,
      tag,
      mark: tag,
      to: `/practice/lips/${l.id}/practice`,
      state,
      stateText: state === 'done' ? '익숙해짐' : state === 'doing' ? '연습 중' : '처음',
      value: state === 'done' ? '익숙해요' : state === 'doing' ? '연습 중' : '',
      counts: true,
    };
  });
  // 진도는 2단계에서 익숙해진 수업만 센다. 1단계는 '본 수업'으로 따로(학습과학 3차 채점 1번)
  const levels = [
    level(1, '입모양 익히기', '소리마다 입술·턱·이가 어떻게 움직이는지 3D 얼굴로 봐요', look, { word: '본 수업', tally: false }),
    level(2, '입만 보고 고르기', '소리 없이 말하는 입을 보고 낱말을 골라요', read),
    level(3, '문장 읽기', '짧은 문장을 입모양과 앞뒤 말로 알아들어요', [soon('lips:sentence', '짧은 문장 읽기', '병원·가게에서 자주 듣는 문장')]),
  ];
  const at = look.some((i) => i.state === 'new') ? 0 : 1;
  // 하던 수업(연습 중)이 있으면 그것을 먼저 이어 간다: 새 수업보다 끝맺기가 먼저(학습과학 검토 2026-12-09)
  const doing = read.find((i) => i.state === 'doing');
  const next = doing ?? (at === 0 ? look.find((i) => i.state === 'new')! : (read.find((i) => i.state !== 'done') ?? read[0]!));
  return finish('lips', levels, at, next);
}

/* ── 말하기: 목소리 → 박자와 모음 → 문장 ─────────────────────────── */

/** 말하기 묶음(학습 탭의 단계). 말하기 목록 화면(screens/practice/Speak.tsx)도 이 순서·이름으로 묶는다 */
export const SPEAK: { title: string; what: string; units: [string, string, string, string][] }[] = [
  { title: '목소리', what: '크기와 높낮이를 눈으로 맞춰요', units: [
    ['S1', '목소리 크기', '목표 크기 띠 안에서 말해요', '/practice/speak/S1'],
    ['S2', '높낮이', '질문은 끝을 올리고, 대답은 내려요', '/practice/speak/S2'],
  ] },
  { title: '박자와 모음', what: '음절 박자와 모음의 입모양', units: [
    ['S3', '길이와 박자', '박자에 맞춰 음절을 하나씩 말해요', '/practice/speak/S3'],
    ['S4', '모음 만들기', 'ㅏ·ㅣ·ㅜ·ㅗ·ㅓ·ㅡ를 입 벌림과 혀 위치로', '/practice/speak/S4'],
    ['mirror', '입모양 거울', '카메라로 내 입이 벌어진 정도를 재요', '/practice/speak/mirror'],
  ] },
  { title: '문장', what: '짧은 문장을 읽고 높낮이를 봐요', units: [
    ['S5', '문장 읽기', '문장을 소리 내어 읽고 그래프와 참고 점수를 봐요', '/practice/speak/S5'],
  ] },
];

/** 판정이 없는 도구(카메라 입모양 거울): 수업 줄에는 두되 진도에 넣지 않는다 */
const SPEAK_TOOLS = new Set(['mirror']);

/**
 * 말하기 진도는 판정 기록(state/speakDone)으로 센다: 다른 날 두 번 '알맞게' 해내면 익숙해요, 한 번이면 '해낸 날 1/2'.
 * 화면을 열어 보기만 해서는 오르지 않는다(학습과학 3차 채점 1번). done은 단원 id('S1')마다 해낸 시각들.
 */
export function speakTrack(done: Record<string, number[]>): TrackView {
  const levels = SPEAK.map((L, li) =>
    level(li + 1, L.title, L.what, L.units.map(([id, title, detail, to]): Item => {
      if (SPEAK_TOOLS.has(id)) return { key: `speak:${id}`, title, detail, to, state: 'new', stateText: '도구', value: '', counts: false };
      const days = passDays(done, id);
      const state: ItemState = days >= SPEAK_FAMILIAR_DAYS ? 'done' : days > 0 ? 'doing' : 'new';
      return {
        key: `speak:${id}`, title, detail, to, state, got: Math.min(days, SPEAK_FAMILIAR_DAYS), of: SPEAK_FAMILIAR_DAYS,
        stateText: state === 'done' ? '익숙해짐' : state === 'doing' ? `해낸 날 ${days}/${SPEAK_FAMILIAR_DAYS}` : '처음',
        value: state === 'done' ? '익숙해요' : state === 'doing' ? `해낸 날 ${days}/${SPEAK_FAMILIAR_DAYS}` : '',
        counts: true,
      };
    })),
  );
  // 다음 수업: 아직 익숙하지 않은 첫 수업(다 익숙하면 첫 수업). 지금 단계: 그 수업이 든 단계
  const items = levels.flatMap((l) => l.items).filter((i) => i.counts);
  const next = items.find((i) => i.state !== 'done') ?? items[0]!;
  const at = Math.max(0, levels.findIndex((l) => l.items.includes(next)));
  return finish('speak', levels, at, next);
}

/* ── 상황 대화: 장소별 ─────────────────────────────────────────── */

/** 열린 상황 대화 수업 하나(screens/practice/scenes.ts). '해 봤어요'는 들을 말이나 되묻기를 끝까지 했을 때 */
const talkItem = (opened: Record<string, number>, id: string, title: string, detail: string, lead: string): Item => {
  const done = !!opened[`talk:${id}`];
  return {
    key: `talk:${id}`, title, detail, lead, go: `${title} 대화 시작`, to: `/practice/situations/${id}`,
    state: done ? 'done' : 'new', stateText: done ? '해 봤어요' : '처음', value: done ? '해 봤어요' : '', counts: true,
  };
};

export function talkTrack(opened: Record<string, number>): TrackView {
  // 학습 탭 큰 제목은 장소만이 아니라 무엇을 하는지까지('병원' 한 낱말 + '병원 시작'은 할 일이 안 보였다, 전문가 3차 채점)
  const hospital = talkItem(opened, 'hospital', '병원', '접수부터 수납까지 듣게 될 말, 못 들었을 때 되묻기', '병원 접수부터 수납까지');
  const bank = talkItem(opened, 'bank', '은행', '번호표부터 금액 확인까지 듣게 될 말, 되묻기', '은행 번호표부터 금액 확인까지');
  // 3단계(인공와우 사용자 3차 채점 5번): 회의를 먼저, 전화는 입이 안 보여서 되묻기와 되말해 확인 중심
  const meeting = talkItem(opened, 'meeting', '회의', '날짜·숫자·이름이 오가는 말, 둘 중 하나로 되묻기', '회의 안건부터 일정 바꾸기까지');
  const phone = talkItem(opened, 'phone', '전화', '본인 확인·택배·예약 변경 전화에서 되묻기와 되말해 확인', '전화 본인 확인부터 예약 변경까지');
  // 단계 이름은 장소가 아니라 내용으로(인공와우 사용자 검토: '병원'이 한 화면에 네다섯 번 되풀이됐다)
  const word = '해 본 수업';
  const levels = [
    level(1, '접수·진료·수납', '가장 자주, 가장 중요하게 듣는 곳부터', [hospital], { word }),
    level(2, '생활 속 창구', '은행 먼저, 약국과 주민센터는 곧', [
      bank,
      soon('talk:pharmacy', '약국', '처방전, 복약 안내'),
      soon('talk:office', '주민센터', '민원 창구'),
    ], { word }),
    level(3, '여러 사람과 전화', '날짜·숫자·이름을 놓치지 않게, 회의 먼저', [meeting, phone], { word }),
  ];
  // 지금 단계: 아직 해 보지 않은 수업이 있는 첫 단계. 다음 수업: 아직 해 보지 않은 첫 수업(다 했으면 병원)
  const open = [hospital, bank, meeting, phone];
  const next = open.find((i) => i.state === 'new') ?? hospital;
  const at = Math.max(0, levels.findIndex((l) => l.items.includes(next)));
  return finish('talk', levels, at, next);
}

/* ── 오늘의 추천(가벼움): 오늘 화면의 큰 판 ───────────── */

export type Recommendation = {
  plan: Plan;
  recommended: TrackId;
  /** 추천 종류의 지금 단계 */
  level: { n: number; title: string };
  /** 듣기 밖의 종류일 때 다음 수업 */
  next: Item | null;
};

/** 듣기 사다리 단계가 든 듣기 단계(0부터). 학습 탭의 '지금 단계'와 같은 규칙 */
export const listenAt = (plan: Plan) => LADDER_LEVEL[plan.step.id] ?? 0;

export function useRecommend(): Recommendation {
  const sessions = usePractice((s) => s.sessions);
  const band = useProfile((p) => p.band);
  const minutes = useProfile((p) => p.minutes);
  const audiogram = useProfile((p) => p.audiogram);
  const device = useProfile((p) => p.device);
  const played = useLipsPlayed();
  return useMemo(() => {
    const plan = todayPlan({ band, minutes, audiogram, device }, sessions, Date.now());
    if (plan.listening) {
      const at = listenAt(plan);
      return { plan, recommended: 'listen', level: { n: at + 1, title: LISTEN_LEVELS[at]!.title }, next: null };
    }
    // 시작점 0('눈으로 먼저'): 독화부터
    const t = lipsTrack(sessions, played);
    const lv = t.levels[t.at]!;
    return { plan, recommended: 'lips', level: { n: lv.n, title: lv.title }, next: t.next };
  }, [sessions, band, minutes, audiogram, device, played]);
}

