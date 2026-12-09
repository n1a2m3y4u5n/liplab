import { addDays, startOfDay } from '../lib/dates';
import { createStore } from './store';

/**
 * 입으로 볼 것: 독화와 상황 대화의 간격 복습 대기열(학습과학 검토 2026-12-09, 고치기 4차 learning 2).
 *
 * - 독화 연습에서 틀린 짝(정답 '오'를 '우'로 고름), 병원·은행 '들을 말'에서 놓친 말, 아무 말 입모양 '맞혀 보기'에서
 *   놓친 말을 같은 규칙으로 넣는다. 놓치면 다음 날(1일), 그날 입만 보고 맞히면 3일 뒤, 또 맞히면 7일 뒤, 또 맞히면 졸업.
 *   다시 놓치면 처음(1일)부터.
 * - 날이 오기 전에 다시 본 것은 연습일 뿐 복습으로 세지 않는다(듣기 짝 복습 session/review.ts와 같은 규칙).
 * - 소리와 함께 본 문제는 맞혀도 앞으로 보내지 않는다('익숙해요'처럼 입만 볼 때만 센다). 놓친 것은 넣는다.
 * - 이 기기에만 저장한다(localStorage, 서버로 보내지 않음). 녹음·사진은 없고 글자만 남는다.
 */

/** 놓친 뒤 다음에 다시 나오는 날까지의 간격(일): 놓침 → 1일, 한 번 맞힘 → 3일, 두 번 → 7일, 세 번 → 졸업 */
export const LIP_REVIEW_GAPS = [1, 3, 7] as const;

/** 어디에서 놓쳤는지: 독화 수업 연습, 상황 대화 들을 말(병원·은행·회의, 전화는 입 보고 고르기가 없다), 아무 말 입모양 맞혀 보기 */
export type LipReviewFrom = 'lips' | 'hospital' | 'bank' | 'meeting' | 'phone' | 'say';

export type LipReviewItem = {
  id: string;
  /** 얼굴이 말할 말(한글과 띄어쓰기만) */
  say: string;
  /** 짝: 대신 고른 말(독화 짝 '오 ⇄ 우', 맞혀 보기에서 고른 문장). 상황 대화에서 놓친 말은 없음 */
  vs?: string;
  /** 보여 줄 원문(숫자·문장부호가 있는 상황 대화 문장). 없으면 say를 그대로 보인다 */
  show?: string;
  from: LipReviewFrom;
  /** LIP_REVIEW_GAPS의 몇째 간격에 있는지(0 = 막 놓침) */
  step: number;
  /** 다시 나오는 날(그날 0시, ms) */
  due: number;
  /** 처음 넣은 때, 마지막으로 놓친 때(ms), 놓친 횟수 */
  added: number;
  lastMiss: number;
  misses: number;
};

export type LipReviewMiss = Pick<LipReviewItem, 'say' | 'vs' | 'show' | 'from'>;

/** 같은 짝은 순서와 상관없이 하나(오·우 = 우·오), 놓친 말은 말 하나에 하나 */
export const lipReviewId = (say: string, vs?: string): string =>
  vs ? `pair:${[say, vs].sort().join('|')}` : `line:${say}`;

const dueAfter = (now: number, days: number) => addDays(startOfDay(now), days).getTime();

/** 놓침: 없으면 넣고, 있으면 처음 간격(1일)으로 되돌린다 */
export function missLip(items: LipReviewItem[], m: LipReviewMiss, now: number): LipReviewItem[] {
  const id = lipReviewId(m.say, m.vs);
  const prev = items.find((x) => x.id === id);
  const show = m.show ?? prev?.show;
  const next: LipReviewItem = {
    id,
    say: m.say,
    ...(m.vs ? { vs: m.vs } : {}),
    ...(show ? { show } : {}),
    from: m.from,
    step: 0,
    due: dueAfter(now, LIP_REVIEW_GAPS[0]),
    added: prev?.added ?? now,
    lastMiss: now,
    misses: (prev?.misses ?? 0) + 1,
  };
  return [next, ...items.filter((x) => x.id !== id)];
}

/**
 * 입만 보고 맞힘: 그 말이 대기열에 있고 날이 왔으면 다음 간격으로, 마지막 간격까지 맞히면 졸업(빠진다).
 * 날이 오기 전이거나 대기열에 없으면 그대로.
 */
export function hitLip(items: LipReviewItem[], id: string, now: number): LipReviewItem[] {
  const it = items.find((x) => x.id === id);
  if (!it || it.due > now) return items;
  const step = it.step + 1;
  if (step >= LIP_REVIEW_GAPS.length) return items.filter((x) => x.id !== id);
  return items.map((x) => (x.id === id ? { ...x, step, due: dueAfter(now, LIP_REVIEW_GAPS[step]!) } : x));
}

/**
 * 보기 여럿 중 `answer`를 입만 보고 맞혔을 때: 그 문제가 시험한 대기열의 것을 모두 앞으로 보낸다.
 * 짝은 두 말이 다 보기에 있고 정답이 그중 하나일 때, 놓친 말은 정답이 그 말일 때.
 */
export function hitAnswer(items: LipReviewItem[], answer: string, options: readonly string[], now: number): LipReviewItem[] {
  const tested = items.filter((x) => (x.vs
    ? options.includes(x.say) && options.includes(x.vs) && (answer === x.say || answer === x.vs)
    : x.say === answer));
  return tested.reduce((acc, x) => hitLip(acc, x.id, now), items);
}

/** 오늘(지금까지) 다시 볼 것, 오래 기다린 것부터 */
export const dueLips = (items: LipReviewItem[], now: number): LipReviewItem[] =>
  items.filter((x) => x.due <= now).sort((a, b) => a.due - b.due || b.misses - a.misses);

/** 앞으로 `days`일, 날마다 다시 나올 수(0번째 = 오늘과 이미 지난 것) */
export function lipForecast(items: LipReviewItem[], now: number, days: number): number[] {
  const today = startOfDay(now).getTime();
  const out = Array<number>(days).fill(0);
  for (const x of items) {
    const d = Math.max(0, Math.round((startOfDay(x.due).getTime() - today) / 86_400_000));
    if (d < days) out[d]! += 1;
  }
  return out;
}

/** 보여 줄 말: 상황 대화 원문이 있으면 원문 */
export const lipShown = (x: Pick<LipReviewItem, 'say' | 'show'>) => x.show ?? x.say;

type LipReviewState = { items: LipReviewItem[] };
/** 이 기기에만 남는다. 오래 쌓이지 않게 60개까지 */
const MAX = 60;
export const lipReviewStore = createStore<LipReviewState>('liplab.lipsReview.v1', { items: [] });
export const useLipReview = () => lipReviewStore.use((s) => s.items);

export const lipReviewActions = {
  miss(m: LipReviewMiss, now = Date.now()) {
    if (!m.say.trim() || m.say === m.vs) return;
    lipReviewStore.set((s) => ({ items: missLip(s.items, m, now).slice(0, MAX) }));
  },
  /** 입만 보고 맞힌 문제 하나(보기 `options` 중 `answer`) */
  hit(answer: string, options: readonly string[] = [answer], now = Date.now()) {
    const items = lipReviewStore.get().items;
    const next = hitAnswer(items, answer, options, now);
    if (next !== items) lipReviewStore.set({ items: next });
  },
  clear() {
    lipReviewStore.set({ items: [] });
  },
};
