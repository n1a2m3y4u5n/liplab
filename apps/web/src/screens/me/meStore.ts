import { useSyncExternalStore } from 'react';
import { createStore } from '../../state/store';
import { makeToken } from '../../state/cards';

/** Local state for the 나 area: consent log, launch opt-ins, invites, link code. Local until the API exists. */
export type ConsentEntry = { key: 'health' | 'family-voice' | 'launch-news' | 'founder-intent'; on: boolean; at: string; version: string; note?: string };
export type Invite = { id: string; who: string; token: string; createdAt: string };

type MeState = {
  consentLog: ConsentEntry[];
  launchNews: { on: boolean; at: string | null };
  founderIntent: { on: boolean; at: string | null };
  invites: Invite[];
  linkCode: { code: string; createdAt: string };
  therapistSees: Record<string, boolean>;
  /** true = the user opened the labelled example of a teacher link (no teacher service exists yet) */
  therapistConnected: boolean;
  hiddenVoices: string[];
};

export const CONSENT_VERSION = { health: 'v1 · 2026-12', voice: 'v1 · 2026-12', launch: 'v1 · 2026-12' } as const;

const code = () => makeToken(6).toUpperCase();
export const meStore = createStore<MeState>('liplab.me.v1', {
  consentLog: [],
  launchNews: { on: false, at: null },
  founderIntent: { on: false, at: null },
  invites: [],
  linkCode: { code: '', createdAt: new Date(0).toISOString() },
  therapistSees: { records: true, map: true, effort: true, notes: false },
  therapistConnected: false,
  hiddenVoices: [],
});
export const useMe = meStore.use;
if (!meStore.get().linkCode.code) meStore.set({ linkCode: { code: code(), createdAt: new Date().toISOString() } });

const now = () => new Date().toISOString();
export const meActions = {
  log: (e: Omit<ConsentEntry, 'at'>) => meStore.set((s) => ({ consentLog: [{ ...e, at: now() }, ...s.consentLog].slice(0, 50) })),
  setLaunchNews: (on: boolean) => {
    meStore.set({ launchNews: { on, at: now() } });
    meActions.log({ key: 'launch-news', on, version: CONSENT_VERSION.launch });
  },
  setFounderIntent: (on: boolean) => {
    meStore.set({ founderIntent: { on, at: now() } });
    meActions.log({ key: 'founder-intent', on, version: CONSENT_VERSION.launch });
  },
  invite: (who: string) => {
    const inv: Invite = { id: makeToken(5), who, token: makeToken(10), createdAt: now() };
    meStore.set((s) => ({ invites: [inv, ...s.invites] }));
    return inv;
  },
  cancelInvite: (id: string) => meStore.set((s) => ({ invites: s.invites.filter((i) => i.id !== id) })),
  newCode: () => meStore.set({ linkCode: { code: code(), createdAt: now() } }),
};

/* ── Family voice recordings: memory only (never persisted, gone on reload) ─────────────── */
export type Take = { index: number; sentence: string; url: string; seconds: number };
export type VoiceSession = { token: string; who: string; consentAt: string; version: string; takes: Take[]; finishedAt: string | null };

let sessions: VoiceSession[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const voiceMemory = {
  get: () => sessions,
  start: (token: string, who: string) => {
    sessions = [...sessions.filter((s) => s.token !== token), { token, who, consentAt: now(), version: CONSENT_VERSION.voice, takes: [], finishedAt: null }];
    meActions.log({ key: 'family-voice', on: true, version: CONSENT_VERSION.voice, note: `${who} · 링크 ${token.slice(0, 4)}…` });
    emit();
  },
  put: (token: string, take: Take) => {
    sessions = sessions.map((s) => {
      if (s.token !== token) return s;
      const old = s.takes.find((t) => t.index === take.index);
      if (old) URL.revokeObjectURL(old.url);
      return { ...s, takes: [...s.takes.filter((t) => t.index !== take.index), take].sort((a, b) => a.index - b.index) };
    });
    emit();
  },
  finish: (token: string) => { sessions = sessions.map((s) => (s.token === token ? { ...s, finishedAt: now() } : s)); emit(); },
  remove: (token: string) => {
    sessions.find((s) => s.token === token)?.takes.forEach((t) => URL.revokeObjectURL(t.url));
    sessions = sessions.filter((s) => s.token !== token);
    meActions.log({ key: 'family-voice', on: false, version: CONSENT_VERSION.voice, note: '녹음 삭제' });
    emit();
  },
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
};
export const useVoiceSessions = () => useSyncExternalStore(voiceMemory.subscribe, voiceMemory.get, voiceMemory.get);
