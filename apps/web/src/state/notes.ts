import { createStore } from './store';

/** 내 귀 노트: the learner's own context notes (device, mapping, hard situations, tired ears). On this device only. */
export type NoteKind = 'device' | 'mapping' | 'situation' | 'fatigue';
export type EarNote = {
  id: string;
  kind: NoteKind;
  /** yyyy-mm-dd */
  date: string;
  title: string;
  body?: string;
  /** 1–5: how hard the situation was / how tired the ears were */
  level?: number;
  /** situation notes: what helped */
  helped?: string[];
};

export const KIND_LABEL: Record<NoteKind, string> = {
  device: '기기',
  mapping: '맵핑·조절',
  situation: '상황',
  fatigue: '피로',
};

export const HELPS = ['입모양 보기', '자막·문자', '다시 말해 달라고 함', '조용한 곳으로 옮김', '마스크 내려 달라고 함', '메모로 받음'];

const KEY = 'liplab.earNotes.v1';
/**
 * Before 2026-12-09 the store started with six invented sample notes (ids s1–s6) and saved them alongside the
 * first real note. Those are dropped on load; real notes always have `n…` ids.
 */
const SAMPLE_IDS = new Set(['s1', 's2', 's3', 's4', 's5', 's6']);
export const withoutSamples = (notes: EarNote[]) => notes.filter((n) => !SAMPLE_IDS.has(n.id));

export const earNotes = createStore<{ notes: EarNote[] }>(KEY, { notes: [] });
{
  const notes = earNotes.get().notes;
  const clean = withoutSamples(notes);
  if (clean.length !== notes.length) earNotes.set({ notes: clean });
}
export const useEarNotes = earNotes.use;

export const addNote = (n: Omit<EarNote, 'id'>) =>
  earNotes.set((s) => ({ notes: [{ ...n, id: `n${Date.now().toString(36)}` }, ...s.notes] }));
export const removeNote = (id: string) => earNotes.set((s) => ({ notes: s.notes.filter((n) => n.id !== id) }));
/**
 * 지운 노트를 그대로(같은 id, 같은 자리) 되살린다. 노트는 이 기기에만 있어서 '되돌리기' 말고는 되찾을 길이 없다
 * (접근성 3차 채점 1번, WCAG 3.3.4). 이미 있으면 아무것도 하지 않는다.
 */
export const restoreNote = (n: EarNote, at?: number) =>
  earNotes.set((s) => {
    if (s.notes.some((x) => x.id === n.id)) return s;
    const notes = [...s.notes];
    notes.splice(at === undefined ? 0 : Math.max(0, Math.min(at, notes.length)), 0, n);
    return { notes };
  });

export const byDateDesc = (a: EarNote, b: EarNote) => b.date.localeCompare(a.date);
