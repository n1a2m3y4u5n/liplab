import { createStore } from './store';
import type { Goal } from './profile';

/**
 * 실생활 체크 — a 1-minute self-report every 14 days about one real situation.
 * Premortem #5: users must be able to compare how real life *feels* over time, without the app claiming any effect.
 * It is a diary, not an outcome measure: never shown as "improvement", never combined into a score.
 */
export type Situation = 'family' | 'phone' | 'meeting' | 'noise' | 'public';
export type Rating = 1 | 2 | 3 | 4 | 5;
export type CheckIn = { at: string; situation: Situation; rating: Rating; note?: string };

export const SITUATIONS: Record<Situation, { label: string; where: string }> = {
  family: { label: '가족과 대화', where: '가족과 이야기할 때' },
  phone: { label: '전화', where: '전화할 때' },
  meeting: { label: '회의·수업', where: '회의나 수업에서' },
  noise: { label: '시끄러운 곳', where: '식당처럼 시끄러운 곳에서' },
  public: { label: '병원·관공서·가게', where: '병원·관공서·가게에서' },
};

export const RATING_LABEL: Record<Rating, string> = {
  1: '거의 못 알아들었어요',
  2: '많이 어려웠어요',
  3: '반쯤 알아들었어요',
  4: '대부분 알아들었어요',
  5: '거의 다 알아들었어요',
};

export const INTERVAL_DAYS = 14;

export const reallifeStore = createStore<{ entries: CheckIn[] }>('liplab.reallife.v1', { entries: [] });
export const useRealLife = reallifeStore.use;

/** Map onboarding goals to the situation we suggest first. */
export function suggestedSituation(goals: Goal[]): Situation {
  const order: [Goal, Situation][] = [['meeting', 'meeting'], ['phone', 'phone'], ['family', 'family'], ['noise', 'noise'], ['public', 'public']];
  for (const [g, s] of order) if (goals.includes(g)) return s;
  return 'family';
}

export function lastFor(entries: CheckIn[], s?: Situation): CheckIn | undefined {
  const list = s ? entries.filter((e) => e.situation === s) : entries;
  return list.length ? list[list.length - 1] : undefined;
}

/** Due when there is no entry yet (baseline) or the last one is 14+ days old. */
export function dueInfo(entries: CheckIn[], now = new Date()): { due: boolean; next: Date | null } {
  const last = lastFor(entries);
  if (!last) return { due: true, next: null };
  const next = new Date(last.at);
  next.setDate(next.getDate() + INTERVAL_DAYS);
  return { due: now >= next, next };
}
