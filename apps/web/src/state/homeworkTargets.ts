import { CONTRASTS, LIP_LESSONS, PACKS, SPEAK_UNITS, UNITS, contrastLabel } from '../data/curriculum';
import { addDays, fmtIso, fromIso } from '../lib/dates';
import { countable } from './homework';

/**
 * Homework targets as people read them: a title, a short group word and where the practice is. Ids are the curriculum
 * ids the API accepts (apps/api …/homework/targets.py). Imported only by lazy screens (the curriculum is its own chunk).
 */
export type TargetGroup = 'listen' | 'lips' | 'speak' | 'situation';
export type TargetInfo = { id: string; group: TargetGroup; code: string; title: string; to: string; countable: boolean };

export const GROUP_WORD: Record<TargetGroup, string> = { listen: '듣기', lips: '입모양', speak: '말하기', situation: '상황 대화' };

const all: TargetInfo[] = [
  ...UNITS.map((u) => ({ id: u.id, group: 'listen' as const, code: u.id, title: u.title, to: `/practice/listen/${u.id}`, countable: countable(u.id) })),
  ...LIP_LESSONS.map((l) => ({
    id: `lips:${l.id}`, group: 'lips' as const, code: `입${l.n}`, title: l.title, to: `/practice/lips/${l.id}`, countable: true,
  })),
  ...SPEAK_UNITS.map((s) => ({ id: s.id, group: 'speak' as const, code: s.id, title: s.title, to: `/practice/speak/${s.id}`, countable: false })),
  ...PACKS.map((p) => ({
    id: `pack:${p.id}`, group: 'situation' as const, code: p.title, title: `${p.title} (${p.where})`, to: `/practice/situations/${p.id}`, countable: false,
  })),
];
const byId = new Map(all.map((t) => [t.id, t]));

export const targetInfo = (id: string): TargetInfo =>
  byId.get(id) ?? { id, group: 'listen', code: id, title: id, to: '/practice', countable: false };

/**
 * What a teacher can pick: listening units that have practice in the app (the ones the log can count), every
 * lipreading lesson, the speaking units, and the situation packs that are ready.
 */
export const PICKABLE: { group: TargetGroup; items: TargetInfo[] }[] = [
  { group: 'listen', items: all.filter((t) => t.group === 'listen' && t.countable) },
  { group: 'lips', items: all.filter((t) => t.group === 'lips') },
  { group: 'speak', items: all.filter((t) => t.group === 'speak') },
  { group: 'situation', items: all.filter((t) => t.group === 'situation' && PACKS.find((p) => `pack:${p.id}` === t.id)?.ready) },
];

/** '듣기 L3 자음', '입모양 입1 입술이 닫히는 소리' */
export const targetLabel = (id: string) => {
  const t = targetInfo(id);
  return t.group === 'situation' ? `${GROUP_WORD.situation} · ${t.title}` : `${GROUP_WORD[t.group]} ${t.code} ${t.title}`;
};

/** Sound pairs a teacher might name for a listening unit (offered, never required). */
export const focusIdeas = (target: string): string[] =>
  [...new Set(CONTRASTS.filter((x) => x.unit === target).map(contrastLabel))].slice(0, 12);

/** '12월 9일' from a Korean calendar day ('2026-12-09'), without time-zone drift. */
export const dayKo = (isoDay: string) => fromIso(isoDay).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
export const isoDay = (d: Date) => fmtIso(d);
export const inDays = (n: number, from = new Date()) => fmtIso(addDays(from, n));
