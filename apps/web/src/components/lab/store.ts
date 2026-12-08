import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/** 녹음 파일과 검사 결과는 IndexedDB(이 기기)에만 저장해요. */
export type Rec = { key: string; speaker: string; syllable: string; blob: Blob; dur: number; at: number };
export type Session = {
  id: string; participant: string; route: string; gainDb: number; startedAt: number; seed: number;
  speakerId: string; speakerLabel: string; voicePref: 'f' | 'm'; sets: string[]; total: number;
};
export type Trial = {
  id: string; sessionId: string; participant: string; order: number; set: string; syllable: string;
  options: string; source: 'A' | 'B'; voice: string; rep: number; choice: string; correct: boolean;
  rtMs: number; replayed: boolean; at: number;
};

const DB = 'liplab-lab-listen';
const STORES = { recs: 'recordings', trials: 'trials', sessions: 'sessions' } as const;
type StoreName = (typeof STORES)[keyof typeof STORES];

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB 없음'));
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore(STORES.recs, { keyPath: 'key' });
        d.createObjectStore(STORES.trials, { keyPath: 'id' });
        d.createObjectStore(STORES.sessions, { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    dbp.catch(() => { dbp = null; });
  }
  return dbp;
}

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open();
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode);
    const rq = fn(tx.objectStore(store));
    tx.oncomplete = () => res(rq.result);
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const recKey = (speaker: string, syllable: string) => `${speaker}|${syllable}`;
export const putRec = async (r: Rec) => { await run(STORES.recs, 'readwrite', (s) => s.put(r)); emit(); };
export const delRec = async (key: string) => { await run(STORES.recs, 'readwrite', (s) => s.delete(key)); emit(); };
export const putSession = async (s: Session) => { await run(STORES.sessions, 'readwrite', (t) => t.put(s)); emit(); };
export const putTrial = async (t: Trial) => { await run(STORES.trials, 'readwrite', (s) => s.put(t)); emit(); };
export const clearResults = async () => {
  await run(STORES.trials, 'readwrite', (s) => s.clear());
  await run(STORES.sessions, 'readwrite', (s) => s.clear());
  emit();
};

export type LabData = { recs: Rec[]; trials: Trial[]; sessions: Session[]; ready: boolean; error: boolean };

export function useLabData(): LabData {
  const [d, setD] = useState<LabData>({ recs: [], trials: [], sessions: [], ready: false, error: false });
  const load = useCallback(async () => {
    try {
      const [recs, trials, sessions] = await Promise.all([
        run<Rec[]>(STORES.recs, 'readonly', (s) => s.getAll()),
        run<Trial[]>(STORES.trials, 'readonly', (s) => s.getAll()),
        run<Session[]>(STORES.sessions, 'readonly', (s) => s.getAll()),
      ]);
      trials.sort((a, b) => a.at - b.at);
      sessions.sort((a, b) => a.startedAt - b.startedAt);
      setD({ recs, trials, sessions, ready: true, error: false });
    } catch {
      setD((p) => ({ ...p, ready: true, error: true }));
    }
  }, []);
  useEffect(() => {
    void load();
    listeners.add(load);
    return () => { listeners.delete(load); };
  }, [load]);
  return d;
}

/* 설정(localStorage): 화자 이름, 선택한 묶음 */
export type Speaker = { id: string; label: string };
export type Settings = { speakers: [Speaker, Speaker]; activeSpeaker: string; testSpeaker: string; sets: string[] };

const KEY = 'liplab.lab.listen.v1';
const DEFAULTS: Settings = {
  speakers: [{ id: 's1', label: '남1' }, { id: 's2', label: '여1' }],
  activeSpeaker: 's1',
  testSpeaker: 's1',
  sets: ['sjc', 'sss', 'bpp', 'gkk', 'dtt', 'euo', 'ouy'],
};

let cur: Settings = DEFAULTS;
try {
  const raw = localStorage.getItem(KEY);
  if (raw) cur = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
} catch { /* 저장소를 못 써도 화면은 떠야 해요 */ }
const sl = new Set<() => void>();

export const settingsStore = {
  get: () => cur,
  set(p: Partial<Settings>) {
    cur = { ...cur, ...p };
    try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* 무시 */ }
    sl.forEach((l) => l());
  },
  subscribe(l: () => void) { sl.add(l); return () => { sl.delete(l); }; },
};
export const useLabSettings = () => useSyncExternalStore(settingsStore.subscribe, settingsStore.get);
