import { State, initialSnr, snrSessionStart, snrThreshold, weightedSnr, type SnrState } from '@liplab/engine';
import { josa, ro } from '../lib/josa';
import { dueReview } from './review';
import { contrastKeys, emphasisFor, hearingNote, soundDifficulty, type HearingModel } from '../hearing/audibility';
import { familyIn } from '../listen/learner';
import type { Band, Profile } from '../state/profile';
import { listeningOnly, phonemeMastery, targetPhoneme, type SessionLog, type Voice } from '../state/practice';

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
  title: string; // '첫소리 구별' — no letter group in the title (decision 0015: no middle dots); the letters are in focus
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
  {
    id: 'manner', title: '방식 구별', focus: 'ㅁ·ㅅ·ㄷ', freq: 'low',
    where: '코로 울리는 ㅁ, 바람이 새는 ㅅ, 막았다 터지는 ㄷ은 소리를 내는 방식이 달라요.',
    sets: [['마', '다'], ['마', '사'], ['사', '다'], ['마', '사', '다']],
  },
  {
    id: 'place', title: '위치 구별', focus: 'ㅂ·ㄷ·ㄱ', freq: 'mid',
    where: '입술(ㅂ), 혀끝(ㄷ), 혀 뒤(ㄱ)처럼 막는 자리가 달라 소리가 시작되는 모양이 달라요.',
    sets: [['바', '다'], ['다', '가'], ['바', '가'], ['바', '다', '가']],
  },
  {
    id: 's-j-ch', title: '첫소리 구별', focus: 'ㅅ·ㅈ·ㅊ', freq: 'high',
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
    sets: [['사', '싸'], ['자', '짜'], ['가', '까'], ['사', '싸', '짜']],
  },
  {
    id: 'finals', title: '받침 구별', focus: 'ㄴ·ㄹ·ㅁ·ㅇ', freq: 'low',
    where: '소리가 끝나는 부분이 달라요. 코로 울리는 ㄴ·ㅁ·ㅇ과 혀를 대는 ㄹ이에요.',
    sets: [['산', '상'], ['살', '삼'], ['산', '살', '삼', '상']],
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
export function warmSets(stepIndex: number, mastery: ReturnType<typeof phonemeMastery>, practised: Map<string, number> = new Map()): string[][] {
  const known = (set: string[]) => set.every((a) => {
    const id = targetPhoneme(a, set);
    return !!id && mastery[id]?.state === 'familiar';
  });
  for (let i = stepIndex; i >= 0; i--) {
    if ((practised.get(LADDER[i]!.id) ?? 0) < PLACED_MIN) continue;
    const sets = LADDER[i]!.sets.filter(known);
    if (sets.length) return sets;
  }
  return WARM_START;
}

export type Segment = 'warm' | 'core' | 'review' | 'close';
export const SEGMENT_LABEL: Record<Segment, string> = { warm: '몸풀기', core: '핵심', review: '섞인 복습', close: '마무리' };

/** `p`: the learner model's chance of a right first try, on the cards it chose (listen/learner). */
export type PlanItem = { key: string; answer: string; options: string[]; voice: Voice; seg: Segment; contrast: string; noisy: boolean; p?: number };

/** Steady speech-shaped noise under the core items (band 4). Warm-up and close stay quiet as an anchor. */
export const NOISE_START_DB = 15;
export type NoisePlan = { kind: 'ssn'; start: number; threshold: number | null; state: SnrState };

/**
 * The SNR track rebuilt from the log (no extra storage): every noisy first-try item feeds the engine's
 * weighted up-down at the level it was actually played. Step sizes restart each session.
 */
export function snrTrack(sessions: SessionLog[]): { state: SnrState; threshold: number | null; start: number } {
  let s = initialSnr(NOISE_START_DB);
  for (const log of listeningOnly(sessions).sort((a, b) => a.startedAt - b.startedAt)) {
    s = { ...s, sessionReversals: 0 };
    for (const t of log.trials) {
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

/** 연습할 단계: 오르기 시작하는 자리(들어서는 자리, 또는 이미 연습한 단계)부터 소리가 아직 다 익숙하지 않은 첫 단계 */
function currentStep(band: Exclude<Band, 0>, m: ReturnType<typeof phonemeMastery>, practised: Map<string, number>): number {
  for (let i = placedAt(practised, ENTRY[band]); i < LADDER.length; i++) {
    if ([...stepIds(i)].some((id) => m[id]?.state !== 'familiar')) return i;
  }
  return LADDER.length - 1; // everything familiar: keep the last step as upkeep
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
  const mastery = phonemeMastery(sessions);
  const practised = practisedSteps(sessions);
  const auto = currentStep(listenBand, mastery, practised);
  const picked = pick ? LADDER.findIndex((s) => s.id === pick) : -1;
  const stepIndex = picked >= 0 ? picked : auto;
  const base = LADDER[stepIndex]!;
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
  const why = picked >= 0 && picked !== auto
    ? '학습 탭에서 직접 고른 단계예요. 추천 단계는 따로 그대로 있어요.'
    : first
    ? '시작점 체크에서 고른 첫 단계예요. 맞히기 쉬운 것부터 시작해요.'
    : top && lead!.card.state === State.Review // a scheduled recall, not a fresh miss
      ? `${daysAgo}일 전에 헷갈렸던 ‘${top.answer}’·‘${top.picked}’ 짝을 잊을 때쯤 다시 들어요. 맞히면 다음 복습은 더 뒤로 가요.`
      : top
        ? `지난 연습에서 ‘${top.answer}’${josa(top.answer, '을', '를')} ‘${top.picked}’${ro(top.picked)} 들은 적이 ${top.n}번 있어서 그 짝을 복습에 섞었어요.`
        : '이 단계의 소리가 아직 ‘익숙해짐’ 전이에요. 다른 목소리로도 들어 봐요.';
  const reviewPairs = due.map((c) => c.pair);
  const familiar = [...stepIds(stepIndex)].filter((id) => mastery[id]?.state === 'familiar');
  const warm = warmSets(stepIndex, mastery, practised);
  return { listening: band !== 0, first, step, stepIndex, minutes, counts, items, why, confusion: top, reviewPairs, noise, familiar, warm, hearing, ...(ear ? { hearingModel: ear } : {}) };
}
