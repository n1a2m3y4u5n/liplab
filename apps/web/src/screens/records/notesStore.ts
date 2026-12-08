import { createStore } from '../../state/store';

/** 내 귀 노트: the learner's own context notes. Stored on this device until the API exists. */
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

const SEED: EarNote[] = [
  { id: 's1', kind: 'device', date: '2024-03-14', title: '양쪽 보청기 착용 시작', body: '처음엔 내 목소리가 울리듯 들렸음.' },
  { id: 's2', kind: 'mapping', date: '2026-06-02', title: '보청기 교체 · 새 기기 조절', body: '고음 쪽 이득을 조금 올림.' },
  { id: 's3', kind: 'mapping', date: '2026-11-20', title: '조절 받음 (고음 크기 올림)', body: '며칠 동안 ㅅ·ㅊ이 날카롭게 들렸고 연습이 힘들었음. 나흘쯤 지나 익숙해짐.' },
  { id: 's4', kind: 'situation', date: '2026-11-28', title: '카페 주문', body: '음악이 커서 금액을 놓침. 화면 보고 확인.', level: 4, helped: ['자막·문자'] },
  { id: 's5', kind: 'fatigue', date: '2026-12-03', title: '회의 두 번 뒤', body: '오후에 머리가 띵하고 말소리가 뭉개짐.', level: 4 },
  { id: 's6', kind: 'situation', date: '2026-12-05', title: '동네 병원 접수', body: '마스크 쓴 직원. 생년월일은 들었는데 시간 안내를 놓침.', level: 3, helped: ['마스크 내려 달라고 함', '다시 말해 달라고 함'] },
];

export const earNotes = createStore('liplab.earNotes.v1', { notes: SEED });

export const addNote = (n: Omit<EarNote, 'id'>) =>
  earNotes.set((s) => ({ notes: [{ ...n, id: `n${Date.now().toString(36)}` }, ...s.notes] }));
export const removeNote = (id: string) => earNotes.set((s) => ({ notes: s.notes.filter((n) => n.id !== id) }));

export const byDateDesc = (a: EarNote, b: EarNote) => b.date.localeCompare(a.date);
