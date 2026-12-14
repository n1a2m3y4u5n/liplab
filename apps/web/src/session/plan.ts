import { MIN_N, MIN_TALKERS, State, THRESHOLD, initialSnr, snrSessionStart, snrThreshold, weightedSnr, type SnrState } from '@liplab/engine';
import { josa, ro } from '../lib/josa';
import { dueReview } from './review';
import { contrastKeys, emphasisFor, hearingNote, soundDifficulty, type HearingModel } from '../hearing/audibility';
import { familyIn } from '../listen/learner';
import { PHONEMES } from '../data/phonemes';
import { earNotes } from '../state/notes';
import { hearingLine, type Band, type Profile } from '../state/profile';
import {
  attemptsOf, contrastPoint, focusIds, listeningOnly, masteryBy, phonemeMastery, summarizeBy, summarizeFor, targetPhoneme,
  type Attempt, type PhonemeMastery, type SessionLog, type Summary, type Voice,
} from '../state/practice';

/**
 * Today's listening practice, decided once and shared by Home (what it says), Start (the first preview)
 * and Session (what it plays). One source, so the card never promises something the session doesn't do.
 *
 * The ladder is a short, honest subset of 02-learning-design §3 limited to syllables that have recorded
 * clips today (session/deck.ts checks); the full adaptive engine (@liplab/engine selection + staircase) replaces the deck builder
 * when the content pipeline lands. Steps are recommended, never locked.
 */
export type Step = {
  id: string;
  title: string; // '높은 소리 구별' — no letter group in the title (decision 0015: no middle dots); the letters are in focus
  focus: string; // 'ㅅ·ㅈ·ㅊ' — short label used in headings and logs
  where: string; // plain-words explanation of where the difference is
  freq: 'low' | 'mid' | 'high'; // where on the frequency axis the difference mostly lives
  sets: string[][]; // option sets; every syllable has a clip
};

export const LADDER: Step[] = [
  {
    id: 'detect', title: '말소리 알아차리기', focus: 'ㅏ·ㅜ', freq: 'low',
    where: '소리가 한 번인지 두 번인지, 크게 다른 모음인지 골라요.',
    sets: [['아', '우'], ['배', '배추'], ['나', '나비'], ['우', '우산'], ['모', '모자']],
  },
  {
    id: 'vowels', title: '큰 모음 구별', focus: 'ㅏ·ㅣ·ㅜ', freq: 'low',
    where: '입을 크게 벌리는 ㅏ, 옆으로 당기는 ㅣ, 앞으로 모으는 ㅜ는 소리 모양이 크게 달라요.',
    sets: [['아', '이'], ['이', '우'], ['아', '이', '우'], ['사', '시', '수'], ['가', '구']],
  },
  {
    id: 'o-u', title: '둥근 모음 구별', focus: 'ㅗ·ㅜ', freq: 'low',
    where: 'ㅗ와 ㅜ는 둘 다 입을 모아서 낮은 소리 쪽에서 비슷하게 들려요.',
    sets: [['오', '우'], ['고', '구'], ['소', '수']],
  },
  // 자음은 방식 → 위치 → 높은 소리 순서(02-learning-design §4.1 대조 크기, §6.1 L3). 방식·위치 짝은 소리 지도의 빗금
  // (들리기 어려운 곳) 밖에서도 구별되는 큰 차이라, 자음 연습의 첫 자리로 둔다(언어재활사 2차 채점 2026-12-09).
  // 방식 묶음은 자리가 같은 짝부터: 코 울림 ㅁ/ㅂ·ㄴ/ㄷ(보청기·인공와우로도 가장 잘 남는 차이) → 바람 ㅅ/ㄷ → 셋.
  // 예전 마/다·마/사는 입술↔혀끝 자리 차이가 섞여 뺐다(언어재활사 3차 채점 4번). 글자 칸은 세 방식의 대표 ㅁ·ㅅ·ㄷ 그대로.
  {
    id: 'manner', title: '소리 내는 방식 구별', focus: 'ㅁ·ㅅ·ㄷ', freq: 'low',
    where: '코로 울리는 ㅁ·ㄴ, 바람이 새는 ㅅ, 막았다 터지는 ㄷ·ㅂ은 소리를 내는 방식이 달라요.',
    sets: [['마', '바'], ['나', '다'], ['사', '다'], ['마', '사', '다']],
  },
  {
    id: 'place', title: '소리 나는 자리 구별', focus: 'ㅂ·ㄷ·ㄱ', freq: 'mid',
    where: '입술(ㅂ), 혀끝(ㄷ), 혀 뒤(ㄱ)처럼 막는 자리가 달라 소리가 시작되는 모양이 달라요.',
    sets: [['바', '다'], ['다', '가'], ['바', '가'], ['바', '다', '가']],
  },
  {
    // '첫소리 구별'은 방식·자리도 첫소리라 뜻이 겹쳐 쓰지 않는다(같이 쓰는 이름, 2026-12-09)
    id: 's-j-ch', title: '높은 소리 구별', focus: 'ㅅ·ㅈ·ㅊ', freq: 'high',
    where: '높은 소리라 작고 짧게 들려요. 첫소리의 바람 소리 길이가 달라요.',
    sets: [['사', '자'], ['사', '자', '차'], ['소', '조', '초'], ['시', '지', '치']],
  },
  {
    id: 'aspirated', title: '거센소리 구별', focus: 'ㅂ·ㅍ·ㄷ·ㅌ', freq: 'mid',
    where: 'ㅍ·ㅌ은 터질 때 바람이 더 세게 나와요. 소리가 시작되는 부분이 길어요.',
    sets: [['바', '파'], ['다', '타'], ['공', '콩'], ['자', '차']],
  },
  {
    id: 'tense', title: '된소리 구별', focus: 'ㅆ·ㅉ·ㄲ', freq: 'high',
    where: '된소리는 목을 조여 짧고 단단하게 시작해요. 예사소리와 길이로 구별해요.',
    sets: [['사', '싸'], ['자', '짜'], ['가', '까'], ['사', '싸', '짜'], ['바', '빠'], ['다', '따'], ['바', '빠', '파'], ['다', '따', '타']],
  },
  {
    id: 'finals', title: '받침 구별', focus: 'ㄴ·ㄹ·ㅁ·ㅇ', freq: 'low',
    where: '소리가 끝나는 부분이 달라요. 코로 울리는 ㄴ·ㅁ·ㅇ과 혀를 대는 ㄹ이에요.',
    sets: [['산', '상'], ['살', '삼'], ['산', '살', '삼', '상'], ['간', '감', '강'], ['감', '갈']],
  },
];

/**
 * 시작 단계(band)마다 사다리에 들어서는 자리. 3·4단계는 자음을 ㅅ·ㅈ·ㅊ가 아니라 방식 구별부터 한다(높은 소리가 덜 들려도
 * 구별되는 큰 차이). 4단계는 핵심을 잡음 속에서 한다. 자음 대비 가운데 방식이 잡음에 가장 강해서 잡음 속 첫 자리로도 쉽다.
 */
const ENTRY: Record<Exclude<Band, 0>, number> = { 1: 0, 2: 1, 3: 3, 4: 3 };
/** 시작 단계가 들어서는 사다리 자리(첫 화면 미리보기, 학습 탭) */
export const entryStep = (band: Band) => ENTRY[(band === 0 ? 1 : band) as Exclude<Band, 0>];

/**
 * 들어서는 자리가 바뀌어도 이미 한 연습은 빼앗지 않는다: 그 뒤 단계에 첫 시도가 PLACED_MIN 번 이상(짧은 연습 하나의 핵심쯤,
 * 몸풀기나 복습 카드로 우연히 나온 몇 장은 세지 않는다) 있으면 거기서부터 오른다. 시도는 연습의 단계가 아니라
 * 보기 묶음이 속한 단계(familyIn)로 센다.
 */
export const PLACED_MIN = 6;
/** 사다리 단계별 첫 시도 수(보기 묶음이 속한 단계로 센다) */
export function practisedSteps(sessions: SessionLog[]): Map<string, number> {
  const n = new Map<string, number>();
  for (const s of sessions) for (const t of s.trials) {
    if (t.retest || t.options.length < 2) continue;
    const f = familyIn(LADDER, t.options);
    n.set(f, (n.get(f) ?? 0) + 1);
  }
  return n;
}
function placedAt(practised: Map<string, number>, entry: number): number {
  for (let i = entry; i < LADDER.length; i++) if ((practised.get(LADDER[i]!.id) ?? 0) >= PLACED_MIN) return i;
  return entry;
}

/**
 * 몸풀기와 마무리(02-learning-design §5 '잘 아는 카드로, 성공으로 시작'). 이미 익숙한 대비만 쓴다: 오늘 단계와 그 아래에서,
 * 실제로 연습한 단계(첫 시도 PLACED_MIN 번 이상)의 묶음 가운데 소리가 모두 '익숙해요'인 것, 가까운 단계부터.
 * 소리 하나가 익숙해도 그 대비를 들어 본 적이 없으면 쓰지 않는다(ㅂ을 ㅍ과 구별해 익혔다고 ㅂ/ㄷ가 익숙한 것은 아니다).
 * 그런 묶음이 없으면(첫 연습 등) 가장 큰 대비: 아/이, 한 음절과 두 음절.
 */
export const WARM_START: string[][] = [['아', '이'], ['배', '배추'], ['모', '모자'], ['나', '나비']];
/**
 * `mastery`: `stepMastery`(소리+수업 키, 그 단계에서 익숙한지) 또는 `phonemeMastery`(소리 키). 수업 키가 있으면 그것을 읽는다.
 */
export function warmSets(stepIndex: number, mastery: ReturnType<typeof phonemeMastery>, practised: Map<string, number> = new Map()): string[][] {
  for (let i = stepIndex; i >= 0; i--) {
    if ((practised.get(LADDER[i]!.id) ?? 0) < PLACED_MIN) continue;
    const step = LADDER[i]!.id;
    const known = (set: string[]) => set.every((a) => {
      const id = targetPhoneme(a, set);
      return !!id && (mastery[stepKey(step, id)] ?? mastery[id])?.state === 'familiar';
    });
    const sets = LADDER[i]!.sets.filter(known);
    if (sets.length) return sets;
  }
  return WARM_START;
}

export type Segment = 'warm' | 'core' | 'review' | 'close';
/** 연습 구간 이름(같이 쓰는 이름 2026-12-09: '몸풀기'·'핵심'은 시험 보는 느낌이라 바꿨다, 중도실청 3차 채점 3번) */
export const SEGMENT_LABEL: Record<Segment, string> = { warm: '가볍게 시작', core: '본 연습', review: '섞인 복습', close: '마무리' };

// ── 익숙해짐: 소리 + 수업 ─────────────────────────────────────────────────────────────────────────────────────
/**
 * 익숙해짐의 키: 소리 + 수업('manner:s'). ㅅ는 방식·높은 소리·된소리 세 수업에 나오는데, ㄷ와 견주어 익힌 ㅅ가 ㅊ와
 * 견줄 때도 익숙한 것은 아니다. 소리 하나로 세면 수업이 바뀌자마자 '연습 중으로 돌아갔어요'가 떠서 퇴보로 읽혔다
 * (언어재활사 3차 채점 3번). 답이 어느 수업의 것인지는 보기 묶음으로 정한다(listen/learner `familyIn`).
 */
export const stepKey = (stepId: string, phonemeId: string) => `${stepId}:${phonemeId}`;

/** 소리 + 수업 단위 익숙해짐(state/practice의 같은 규칙). 키는 `stepKey`. 사다리 밖 보기 묶음은 'other:' */
export function stepMastery(sessions: SessionLog[]): Record<string, PhonemeMastery> {
  const fam = new Map<string, string>();
  return masteryBy(sessions, (answer, options) => {
    const id = targetPhoneme(answer, options);
    if (!id) return null;
    const k = options.join('|');
    let f = fam.get(k);
    if (f === undefined) fam.set(k, (f = familyIn(LADDER, options)));
    return stepKey(f, id);
  });
}

/** 한 수업의 소리별 익숙해짐만(소리 지도 id → 상태). `sm`은 `stepMastery`의 결과 */
export function masteryIn(stepId: string, sm: Record<string, PhonemeMastery>): Record<string, PhonemeMastery> {
  const out: Record<string, PhonemeMastery> = {};
  const head = `${stepId}:`;
  for (const [k, v] of Object.entries(sm)) if (k.startsWith(head)) out[k.slice(head.length)] = v;
  return out;
}

/**
 * 소리 지도용: 소리마다 그 소리가 나오는 수업 수와 그 가운데 익숙한 수업 수. 모든 수업에서 익숙할 때만 꽉 채우고,
 * 그 전에는 수업 수만큼 나눠 칠할 수 있게(언어재활사 3차 채점 3번).
 */
export function soundAcrossSteps(sessions: SessionLog[]): Record<string, { steps: string[]; familiar: string[] }> {
  const sm = stepMastery(sessions);
  const out: Record<string, { steps: string[]; familiar: string[] }> = {};
  LADDER.forEach((s, i) => {
    for (const id of stepIds(i)) {
      const o = (out[id] ??= { steps: [], familiar: [] });
      o.steps.push(s.id);
      if (sm[stepKey(s.id, id)]?.state === 'familiar') o.familiar.push(s.id);
    }
  });
  return out;
}

/** `p`: the learner model's chance of a right first try, on the cards it chose (listen/learner). */
export type PlanItem = { key: string; answer: string; options: string[]; voice: Voice; seg: Segment; contrast: string; noisy: boolean; p?: number };

/** Steady speech-shaped noise under the core items (band 4). Warm-up and close stay quiet as an anchor. */
export const NOISE_START_DB = 15;
export type NoisePlan = { kind: 'ssn'; start: number; threshold: number | null; state: SnrState };

/**
 * The SNR track rebuilt from the log (no extra storage): every noisy first-try item feeds the engine's
 * weighted up-down at the level it was actually played. Step sizes restart each session. '모르겠어요' in noise is a
 * miss here (언어재활사 3차 채점 1번: pressing it at a hard level used to leave the noise where it was).
 */
export function snrTrack(sessions: SessionLog[]): { state: SnrState; threshold: number | null; start: number } {
  let s = initialSnr(NOISE_START_DB);
  for (const log of listeningOnly(sessions).sort((a, b) => a.startedAt - b.startedAt)) {
    s = { ...s, sessionReversals: 0 };
    for (const t of attemptsOf(log)) {
      if (t.snr === undefined || t.retest) continue;
      s = weightedSnr({ ...s, level: t.snr }, t.correct ? 1 : 0);
    }
  }
  const threshold = snrThreshold(s);
  const start = snrSessionStart(threshold, NOISE_START_DB);
  return { state: { ...s, level: start, sessionReversals: 0 }, threshold, start };
}

export type Plan = {
  listening: boolean; // false for band 0 (eyes-first) — Home shows the visual tools instead
  first: boolean; // no session logged yet
  step: Step;
  stepIndex: number;
  minutes: number;
  counts: Record<Segment, number>;
  items: number;
  why: string;
  /** the most urgent due review pair, as it was last confused (drives the 'why' copy) */
  confusion: { answer: string; picked: string; n: number } | null;
  /** confused pairs due for spaced review today (FSRS, session/review.ts), most urgent first */
  reviewPairs: [string, string][];
  noise: NoisePlan | null;
  /** sound-map ids of this step that are already familiar (the deck's learner model leans to the others) */
  familiar?: string[];
  /** 몸풀기·마무리의 보기 묶음: 이미 익숙한 대비, 없으면 가장 큰 대비(warmSets) */
  warm?: string[][];
  /** what the audiogram changed in today's step (hearing/audibility), or null: nothing changed */
  hearing?: HearingPlan | null;
  /**
   * The audiogram's sound-audibility model (hearing/audibility `soundDifficulty`), present only when the profile has a
   * usable audiogram. The deck's learner model reads it as a starting prior for which of a step's items are harder for
   * this listener (session/deck). It never changes the step, the counts or anything the plan says.
   */
  hearingModel?: HearingModel;
  /** 지금 쉬어 가는 짝 전부(`restingSets`). 본 연습에서 빠지고, 복습에 나오면 입모양 힌트를 켠 채로 나온다 */
  resting?: RestingSet[];
  /** 추천 단계를 바로 앞 단계로 내렸을 때: 원래 단계와 그 단계의 쉬어 가는 짝 */
  stepBack?: { from: Step; rest: RestingSet[] } | null;
  /** 청력도에서 ㅅ가 빗금(들리기 어려울 수 있는 곳) 안이라 이 단계 끝으로 미룬 묶음(`holdHatched`) */
  heldBack?: string[][];
};

/**
 * An audiogram may only reorder and emphasise the current step's own sets: the hardest set that is still partly
 * audible moves to the front and is listed twice, so the deck (uniform over `step.sets`) draws it about twice as often.
 * Band, ladder entry, step choice and the mastery rule never look at the audiogram (currentStep reads LADDER, not
 * this copy). Not on the first session (it promises 'easy first'), not on the first step (its sets are also the
 * warm-up), and not when the step's sets hardly differ for this listener (hearing/audibility POLICY).
 */
export type HearingPlan = { emphasis: string[]; note: string };

function withHearing(step: Step, stepIndex: number, first: boolean, m: HearingModel | null): { step: Step; hearing: HearingPlan | null } {
  if (first || stepIndex === 0 || !m) return { step, hearing: null };
  const e = emphasisFor(m, step.sets);
  if (!e) return { step, hearing: null };
  const order = step.sets.map((set, i) => ({ set, d: e.scores[i]! })).sort((a, b) => b.d - a.d).map((x) => x.set);
  const keys = (contrastKeys(e.set)?.keys ?? []).filter((k): k is string => !!k);
  const note = hearingNote(m, 'emphasis', keys);
  if (!note) return { step, hearing: null };
  return { step: { ...step, sets: [...order, e.set] }, hearing: { emphasis: e.set, note } };
}

const ITEMS_PER_MINUTES: Record<number, number> = { 5: 12, 10: 24, 15: 36 };

export function recentConfusions(sessions: SessionLog[]): { answer: string; picked: string; n: number }[] {
  const pairs = new Map<string, { answer: string; picked: string; n: number }>();
  for (const s of listeningOnly(sessions).sort((a, b) => b.endedAt - a.endedAt).slice(0, 5)) {
    for (const t of s.trials) {
      if (t.retest || t.correct) continue;
      const k = `${t.answer}|${t.picked}`;
      const v = pairs.get(k) ?? { answer: t.answer, picked: t.picked, n: 0 };
      v.n++;
      pairs.set(k, v);
    }
  }
  return [...pairs.values()].sort((a, b) => b.n - a.n);
}

const stepIds = (i: number) => new Set(LADDER[i]!.sets.flatMap((set) => set.map((a) => targetPhoneme(a, set))).filter((x): x is string => !!x));
const idsOfSets = (sets: readonly string[][]) => new Set(sets.flatMap((set) => set.map((a) => targetPhoneme(a, set))).filter((x): x is string => !!x));

/**
 * 곁가지 단계: 둥근 모음 ㅗ/ㅜ는 차이가 작아(보청기·인공와우 모두) 자음 앞에서 길을 막았다. 큰 모음 다음은 바로 자음으로
 * 가고, ㅗ/ㅜ는 학습 탭에서 골라 하거나 헷갈리면 복습으로 돈다(언어재활사 3차 채점 4번).
 */
export const SIDE_STEPS: ReadonlySet<string> = new Set(['o-u']);

/** 연습할 단계: 오르기 시작하는 자리(들어서는 자리, 또는 이미 연습한 단계)부터 그 수업에서 소리가 아직 다 익숙하지 않은 첫 단계 */
function currentStep(band: Exclude<Band, 0>, sm: Record<string, PhonemeMastery>, practised: Map<string, number>): number {
  for (let i = placedAt(practised, ENTRY[band]); i < LADDER.length; i++) {
    if (SIDE_STEPS.has(LADDER[i]!.id)) continue;
    if ([...stepIds(i)].some((id) => sm[stepKey(LADDER[i]!.id, id)]?.state !== 'familiar')) return i;
  }
  return LADDER.length - 1; // everything familiar: keep the last step as upkeep
}

// ── 쉬어 가는 짝과 단계 내리기(언어재활사 3차 채점 2번) ─────────────────────────────────────────────────────────────
const DAY = 86_400_000;
/**
 * 우연 수준에 오래 머무는 짝은 쉬어 간다: 소리만으로 낸 첫 시도가 `minTries`번 이상, 목소리 `minVoices`명 이상인데 최근
 * `window`번의 비율이 `restLimit` 이하. 본 연습에서 빼고 복습에서만 입모양 힌트를 켠 채 낸다. `reopenDays`일이 지나거나
 * 조절·맵핑 노트가 새로 생기면 다시 열고, 그때부터 새로 센다. 좌절 고리(50%에서 같은 짝을 계속 권함)를 끊는다.
 */
export const REST = { minTries: 16, minVoices: 3, window: 24, reopenDays: 28 } as const;
/** 쉬어 갈 비율: 보기 둘이면 60% 이하, 셋이면 45% 이하, 넷이면 40% 이하(우연 수준 50%·33%·25%보다 조금 위) */
export const restLimit = (options: number) => (options <= 2 ? 0.6 : options === 3 ? 0.45 : 0.4);

export type RestingSet = {
  /** 그 묶음이 속한 사다리 단계 */
  step: string;
  set: string[];
  /** 쉬기 시작한 때(조건을 채운 첫 시도), 다시 여는 때 */
  since: number;
  until: number;
  /** 최근 첫 시도 수, 그 비율('모르겠어요'는 보기 수 분의 1), 목소리 수 */
  n: number;
  rate: number;
  voices: number;
  /** 가장 자주 바꿔 들은 두 음절(없으면 묶음의 앞 둘): 노트 제안과 이유 줄에 쓴다 */
  pair: [string, string];
};

const setKey = (xs: readonly string[]) => [...xs].sort().join('|');

/** 내 귀 노트의 조절·맵핑 날짜(그날 0시). 이 날 뒤로 쉬던 짝을 다시 연다 */
export function refitTimes(): number[] {
  try {
    return earNotes.get().notes.filter((n) => n.kind === 'mapping' && /^\d{4}-\d{2}-\d{2}$/.test(n.date)).map((n) => {
      const [y, m, d] = n.date.split('-').map(Number) as [number, number, number];
      return new Date(y, m - 1, d).getTime();
    });
  } catch {
    return [];
  }
}

/**
 * 지금 쉬어 가는 짝(사다리 묶음). 소리만으로 낸 첫 시도만 센다: 다시 듣기와 입모양 힌트를 본 답은 빼고, '모르겠어요'는
 * 보기 수 분의 1로 넣는다. 조건이 풀리면(최근 비율이 올라가면) 바로 쉬지 않는다.
 */
export function restingSets(sessions: SessionLog[], now: number, refits: readonly number[] = []): RestingSet[] {
  const home = new Map<string, { step: string; set: string[]; at: number }>();
  LADDER.forEach((s, i) => s.sets.forEach((set) => { if (!home.has(setKey(set))) home.set(setKey(set), { step: s.id, set, at: i }); }));
  const bySet = new Map<string, Attempt[]>();
  for (const log of listeningOnly(sessions)) {
    for (const t of attemptsOf(log)) {
      if (t.retest || t.hinted) continue;
      const k = setKey(t.options);
      if (!home.has(k)) continue;
      let list = bySet.get(k);
      if (!list) bySet.set(k, (list = []));
      list.push(t);
    }
  }
  const reopenAt = (since: number) => Math.min(since + REST.reopenDays * DAY, ...refits.filter((r) => r > since));
  const voicesIn = (w: Attempt[]) => new Set(w.filter((t) => t.voice !== 'synth').map((t) => t.voice)).size;
  const rateOf = (w: Attempt[]) => w.reduce((a, t) => a + t.credit, 0) / w.length;
  const out: (RestingSet & { at: number })[] = [];
  for (const [k, ts] of bySet) {
    ts.sort((a, b) => a.at - b.at);
    const { step, set, at } = home.get(k)!;
    const limit = restLimit(set.length);
    let win: Attempt[] = [];
    let since: number | null = null;
    for (const t of ts) {
      if (since !== null && t.at >= reopenAt(since)) {
        since = null;
        win = [];
      }
      win.push(t);
      if (win.length > REST.window) win.shift();
      const holds = win.length >= REST.minTries && voicesIn(win) >= REST.minVoices && rateOf(win) <= limit;
      if (!holds) since = null;
      else if (since === null) since = t.at;
    }
    if (since === null || now >= reopenAt(since)) continue;
    const swaps = new Map<string, number>();
    for (const t of win) if (!t.correct && t.picked) swaps.set(setKey([t.answer, t.picked]), (swaps.get(setKey([t.answer, t.picked])) ?? 0) + 1);
    const top = [...swaps].sort((a, b) => b[1] - a[1])[0]?.[0].split('|');
    const pair = (top && top.length === 2 ? set.filter((x) => top.includes(x)) : set.slice(0, 2)) as [string, string];
    out.push({ step, set: [...set], since, until: reopenAt(since), n: win.length, rate: rateOf(win), voices: voicesIn(win), pair, at });
  }
  return out.sort((a, b) => a.at - b.at || a.set.length - b.set.length).map(({ at: _at, ...r }) => r);
}

/** 단계의 쉬어 가는 짝, 그리고 그 단계를 내려야 하는지(짝 절반 이상이 쉬어 간다) */
const restOf = (i: number, rest: readonly RestingSet[]) => rest.filter((r) => r.step === LADDER[i]!.id && LADDER[i]!.sets.some((s) => setKey(s) === setKey(r.set)));
const heavy = (i: number, rest: readonly RestingSet[]) => {
  const n = restOf(i, rest).length;
  return n > 0 && n * 2 >= LADDER[i]!.sets.length;
};

/** 쉬어 가는 짝의 소리 이름 'ㅅ·ㅊ'(바꿔 들은 두 음절의 다른 자리 글자) */
function restJamo(rest: readonly RestingSet[]): string {
  const js: string[] = [];
  for (const r of rest) {
    for (const syl of r.pair) {
      const p = contrastPoint(syl, r.set);
      if (p && p.pos !== '음절 수' && !js.includes(p.jamo)) js.push(p.jamo);
    }
  }
  return js.join('·');
}

/** 오늘 화면 이유 한 줄: 단계를 내린 까닭(판정하는 말투가 아니라 연습 말투) */
export function restLine(rest: readonly RestingSet[]): string | null {
  const j = restJamo(rest);
  if (!j) return null;
  return `${j}${josa(j, '은', '는')} 지금 소리만으로는 어려울 수 있어요. 더 큰 차이부터 다시 다져요.`;
}

/** 내 귀 노트에 올릴 제안 한 줄(상담 준비 말투): 다음 조절 때 들은 그대로 말해 보기 */
export function restNoteIdea(rest: readonly RestingSet[]): string | null {
  const r = rest[0];
  if (!r) return null;
  const [a, b] = r.pair;
  return `다음 조절(맵핑) 때 ‘${a}${josa(a, '과', '와')} ${b}${josa(b, '이', '가')} 비슷하게 들려요’라고 말해 보기`;
}

// ── 청력도에서 ㅅ가 빗금 안일 때(언어재활사 3차 채점 4번) ──────────────────────────────────────────────────────────
const S_SOUND = PHONEMES.find((p) => p.id === 's')!;
/** 더 잘 들리는 귀의 역치(dB HL)를 log 주파수에서 이어 읽는다(소리 지도의 선과 같은 점들) */
function thresholdAt(line: { hz: number; db: number }[], hz: number): number {
  const pts = [...line].sort((a, b) => a.hz - b.hz);
  if (hz <= pts[0]!.hz) return pts[0]!.db;
  if (hz >= pts.at(-1)!.hz) return pts.at(-1)!.db;
  const j = pts.findIndex((p) => p.hz >= hz);
  const a = pts[j - 1]!;
  const b = pts[j]!;
  const f = (Math.log2(hz) - Math.log2(a.hz)) / (Math.log2(b.hz) - Math.log2(a.hz));
  return a.db + f * (b.db - a.db);
}
/** ㅅ가 소리 지도의 빗금(내 선보다 작은 소리) 안에 그려지는지. 인공와우·청력도 없음은 모른다(false) */
export function sHatched(p: Partial<Pick<Profile, 'audiogram' | 'device'>>): boolean {
  if (!soundDifficulty(p)) return false;
  const line = hearingLine(p.audiogram ?? null);
  return !!line && S_SOUND.db < thresholdAt(line, S_SOUND.hz);
}

/**
 * ㅅ가 빗금 안이면, 단계에서 ㅅ를 견주는 묶음은 그 단계의 다른 소리가 모두 익숙해질 때까지 미룬다(단계 끝에 둔다).
 * 그래서 첫 연습(방식 구별)이 '들리기 어려운 소리'로 시작하지 않는다. 남는 묶음이 없으면 미루지 않는다.
 */
function holdHatched(step: Step, sm: Record<string, PhonemeMastery>): { step: Step; held: string[][] } {
  const isS = (set: string[]) => set.some((a) => targetPhoneme(a, set) === 's');
  const held = step.sets.filter(isS);
  const rest = step.sets.filter((s) => !isS(s));
  if (!held.length || !rest.length) return { step, held: [] };
  const others = [...idsOfSets(rest)].filter((id) => id !== 's');
  if (others.every((id) => sm[stepKey(step.id, id)]?.state === 'familiar')) return { step, held: [] };
  return { step: { ...step, sets: rest, focus: focusFor(step.focus, rest) }, held };
}

/** 글자 칸에서 남은 묶음이 더는 견주지 않는 글자를 뺀다(시작 화면 동그라미도 실제로 나오는 소리만) */
function focusFor(focus: string, sets: string[][]): string {
  const ids = idsOfSets(sets);
  const keep = focus.split('·').map((x) => x.trim()).filter((j) => [...focusIds(j)].some((id) => ids.has(id)));
  return keep.length ? keep.join('·') : focus;
}

// ── 마침 화면: 오늘 수업의 숫자와 다음 목표(학습과학 3차 채점 4번, UX 리서처 4번) ─────────────────────────────────────
/**
 * 한 연습을 그 수업의 대비로 센다: 보기 묶음이 연습한 단계의 것(`familyIn`)인 문항이 '본 연습'이다. 가볍게 시작·마무리
 * (더 쉬운 단계의 묶음)와 다른 단계의 복습 짝은 전체(`items`)에만 든다. 사다리 밖 기록은 예전처럼 글자 칸(focus)으로.
 */
export function summarizeStep(log: Pick<SessionLog, 'unit' | 'focus' | 'trials'>): Summary {
  if (!LADDER.some((s) => s.id === log.unit)) return summarizeFor(log, log.focus);
  return summarizeBy(log, (_a, options) => familyIn(LADDER, options) === log.unit);
}

/** 익숙해지기까지 남은 것: 기준(85%), 문항 수(8번), 목소리(2명), 힌트 뒤 소리만으로 다시 맞히기 */
export type Goal = {
  /** 소리 지도 id와 글자 */
  id: string;
  jamo: string;
  /** 오늘 그 소리를 견준 짝(음절 둘), 없으면 null */
  pair: [string, string] | null;
  acc: number;
  trials: number;
  missing: 'acc' | 'trials' | 'talkers' | 'retests';
};

/**
 * 오늘 수업에서 아직 익숙하지 않은 소리 하나와 남은 조건. 오늘 헷갈린 짝의 소리를 먼저, 없으면 비율이 가장 낮은 소리.
 * 그 수업의 소리가 모두 익숙하면 null.
 */
export function nextGoal(sessions: SessionLog[], log: SessionLog): Goal | null {
  const i = LADDER.findIndex((s) => s.id === log.unit);
  if (i < 0) return null;
  const m = masteryIn(log.unit, stepMastery(sessions.filter((s) => s.endedAt <= log.endedAt)));
  const today = attemptsOf(log).filter((t) => !t.retest && familyIn(LADDER, t.options) === log.unit);
  const heard = new Set(today.map((t) => targetPhoneme(t.answer, t.options)).filter((x): x is string => !!x));
  const open = [...stepIds(i)].filter((id) => heard.has(id) && m[id] && m[id]!.state !== 'familiar');
  if (!open.length) return null;
  const missOf = (id: string) => today.filter((t) => !t.correct && t.picked && targetPhoneme(t.answer, t.options) === id).length;
  const id = [...open].sort((a, b) => missOf(b) - missOf(a) || m[a]!.acc - m[b]!.acc)[0]!;
  const x = m[id]!;
  const jamo = PHONEMES.find((p) => p.id === id)?.label ?? '';
  // 짝: 그 소리를 놓친 답(정답/고른 답), 없으면 그 소리가 정답이던 문항의 다른 보기
  const miss = today.find((t) => !t.correct && t.picked && targetPhoneme(t.answer, t.options) === id);
  const seen = today.find((t) => targetPhoneme(t.answer, t.options) === id);
  const pair: [string, string] | null = miss ? [miss.answer, miss.picked] : seen ? [seen.answer, seen.options.find((o) => o !== seen.answer)!] : null;
  const missing: Goal['missing'] = x.acc * 100 < THRESHOLD ? 'acc' : x.trials < MIN_N ? 'trials' : (x.talkers ?? 0) < MIN_TALKERS ? 'talkers' : 'retests';
  return { id, jamo, pair, acc: x.acc, trials: x.trials, missing };
}

/** 다음 목표 한 줄: "‘바/파’에서 ㅍ은 지금 75%예요. 85%를 넘으면 익숙해져요." */
export function goalLine(g: Goal): string {
  const where = g.pair ? `‘${g.pair[0]}/${g.pair[1]}’에서 ` : '';
  const head = `${where}${g.jamo}${josa(g.jamo, '은', '는')} 지금 ${Math.round(g.acc * 100)}%예요.`;
  const tail = g.missing === 'acc' ? ` ${THRESHOLD}%를 넘으면 익숙해져요.`
    : g.missing === 'trials' ? ` ${MIN_N - g.trials}번 더 들으면 익숙해질 수 있어요.`
    : g.missing === 'talkers' ? ' 다른 목소리로도 들으면 익숙해져요.'
    : ' 힌트 없이 소리만으로 다시 맞히면 익숙해져요.';
  return head + tail;
}

export function todayPlan(
  p: Pick<Profile, 'band' | 'minutes'> & Partial<Pick<Profile, 'audiogram' | 'device'>>,
  all: SessionLog[],
  now = Date.now(),
  /** 학습 탭에서 직접 고른 듣기 단계(결정 0018). 없거나 모르는 id면 앱이 고른다. */
  pick?: string | null,
): Plan {
  const sessions = listeningOnly(all); // lipreading practice doesn't move the listening ladder
  const band = (p.band ?? 2) as Band;
  const first = sessions.length === 0;
  const listenBand = (band === 0 ? 1 : band) as Exclude<Band, 0>;
  // 익숙해짐은 소리 + 수업 단위(stepMastery): 앞 수업에서 익힌 ㅅ가 다음 수업의 ㅅ를 미리 채우지 않는다
  const sm = stepMastery(sessions);
  const practised = practisedSteps(sessions);
  const auto = currentStep(listenBand, sm, practised);
  // 쉬어 가는 짝: 단계 짝의 절반 이상이 쉬어 가면 추천 단계를 바로 앞 단계(곁가지 ㅗ/ㅜ는 건너뜀)로 내린다
  const resting = first ? [] : restingSets(sessions, now, refitTimes());
  let rec = auto;
  if (heavy(auto, resting)) {
    for (let i = auto - 1; i >= 0; i--) {
      if (SIDE_STEPS.has(LADDER[i]!.id) || heavy(i, resting)) continue;
      rec = i;
      break;
    }
  }
  const stepBack = rec !== auto ? { from: LADDER[auto]!, rest: restOf(auto, resting) } : null;
  const picked = pick ? LADDER.findIndex((s) => s.id === pick) : -1;
  const stepIndex = picked >= 0 ? picked : rec;
  const ladderStep = LADDER[stepIndex]!;
  // 쉬어 가는 짝은 본 연습에서 뺀다(남는 묶음이 있을 때만). 복습에는 그대로 나온다
  const restHere = restOf(stepIndex, resting).map((r) => setKey(r.set));
  const active = ladderStep.sets.filter((s) => !restHere.includes(setKey(s)));
  const awake: Step = active.length && active.length < ladderStep.sets.length ? { ...ladderStep, sets: active, focus: focusFor(ladderStep.focus, active) } : ladderStep;
  // 청력도에서 ㅅ가 빗금 안이면 ㅅ 묶음은 그 단계 끝으로(시작 화면 동그라미도 실제로 나오는 소리만)
  const { step: base, held } = sHatched(p) ? holdHatched(awake, sm) : { step: awake, held: [] as string[][] };
  const track = band === 4 ? snrTrack(sessions) : null;
  const noise: NoisePlan | null = track ? { kind: 'ssn', start: track.start, threshold: track.threshold, state: track.state } : null;
  const quiet: Step = noise
    ? {
        ...base,
        title: `잡음 속 ${base.title}`,
        where: `말소리처럼 고르게 깔리는 ‘쉬’ 소리를 섞어 들어요. 처음엔 말소리가 훨씬 크고, 맞히면 잡음을 조금씩 키워요.`,
      }
    : base;
  // null without an audiogram, with too few points, or with a cochlear implant (hearing/audibility)
  const ear = p.audiogram ? soundDifficulty(p) : null;
  const { step, hearing } = withHearing(quiet, stepIndex, first, ear);
  const minutes = first ? 5 : p.minutes;
  const items = ITEMS_PER_MINUTES[minutes] ?? 12;
  const due = first ? [] : dueReview(sessions, now);
  const review = due.length ? Math.min(Math.max(2, Math.round(items * 0.2)), Math.max(2, due.length * 3)) : 0;
  const counts: Record<Segment, number> = { warm: 2, core: items - 3 - review, review, close: 1 };
  const lead = due[0] ?? null;
  const top = lead ? { answer: lead.lastMiss.answer, picked: lead.lastMiss.picked, n: lead.lapses } : null;
  const daysAgo = lead ? Math.max(1, Math.round((now - lead.lastMiss.at) / 86_400_000)) : 0;
  const backLine = stepBack && picked < 0 ? restLine(stepBack.rest) : null;
  const why = picked >= 0 && picked !== rec
    ? '학습 탭에서 직접 고른 단계예요. 추천 단계는 따로 그대로 있어요.'
    : first
    ? '시작점 체크에서 고른 첫 단계예요. 맞히기 쉬운 것부터 시작해요.'
    : backLine
    ? backLine
    : top && lead!.card.state === State.Review // a scheduled recall, not a fresh miss
      ? `${daysAgo}일 전에 헷갈렸던 ‘${top.answer}’·‘${top.picked}’ 짝을 잊을 때쯤 다시 들어요. 맞히면 다음 복습은 더 뒤로 가요.`
      : top
        ? `지난 연습에서 ‘${top.answer}’${josa(top.answer, '을', '를')} ‘${top.picked}’${ro(top.picked)} 들은 적이 ${top.n}번 있어서 그 짝을 복습에 섞었어요.`
        : '이 단계의 소리가 아직 ‘익숙해짐’ 전이에요. 다른 목소리로도 들어 봐요.';
  const reviewPairs = due.map((c) => c.pair);
  const familiar = [...stepIds(stepIndex)].filter((id) => sm[stepKey(ladderStep.id, id)]?.state === 'familiar');
  const warm = warmSets(stepIndex, sm, practised);
  return {
    listening: band !== 0, first, step, stepIndex, minutes, counts, items, why, confusion: top, reviewPairs, noise, familiar, warm, hearing,
    ...(ear ? { hearingModel: ear } : {}), resting, stepBack: picked < 0 ? stepBack : null, heldBack: held,
  };
}
