import { api, ApiError } from '../lib/api';
import { authStore, onSignedOut } from './auth';
import { createStore } from './store';

/**
 * Therapist / guardian sharing (apps/api modules/sharing, decision 0010). Everything lives on the server: a learner
 * makes a one-time code, a therapist or guardian account redeems it, and nothing is visible until the learner approves
 * with explicit scopes. The view a viewer gets is derived on the server from the synced practice log; no raw trials,
 * no audio.
 *
 * Kept on this device: the code text while it is valid (the server only holds its HMAC and can't show it again), and
 * a link count for the 나 screen. Nothing else.
 */
export type Scope = 'summary' | 'sounds' | 'sessions' | 'effort';
export type Role = 'therapist' | 'guardian';

/** apps/api …/sharing/models.py SCOPES, in screen order. */
export const SCOPES: readonly Scope[] = ['summary', 'sounds', 'sessions', 'effort'];
/** What the learner pre-selects when approving; they can change it before and after. */
export const DEFAULT_SCOPES: Record<Role, Scope[]> = {
  therapist: ['summary', 'sounds', 'sessions', 'effort'],
  guardian: ['summary', 'effort'],
};
export const ROLE_WORD: Record<Role, string> = { therapist: '선생님', guardian: '보호자·가족' };

export type LinkCode = { id: string; code: string; expiresAt: string };
export type LearnerLink = {
  id: string;
  role: Role;
  status: 'pending' | 'active';
  scopes: Scope[];
  viewerName: string;
  viewerEmailHint: string;
  shownName: string | null;
  createdAt: string;
  approvedAt: string | null;
};
export type SharingOverview = {
  learnerKind: 'self' | 'child';
  code: { id: string; expiresAt: string } | null;
  links: LearnerLink[];
};
export type ViewerLink = {
  id: string;
  role: Role;
  status: 'pending' | 'active';
  scopes: Scope[];
  learnerId: string | null;
  learnerName: string | null;
  createdAt: string;
  approvedAt: string | null;
};
export type SharedWeek = { start: string; minutes: number; days: number; dayMinutes: number[] };
export type SharedSummary = { sessions: number; days: number; minutes: number; firstAt: number | null; lastAt: number | null; today: string; weeks: SharedWeek[] };
export type SharedPhoneme = { state: 'familiar' | 'practicing'; acc: number; trials: number; shaky: boolean };
export type SharedConfusion = { pos: string; a: string; b: string; ab: number; ba: number; n: number };
export type SharedSession = {
  id: string; track: 'listen' | 'lips' | 'unit'; title: string; focus: string; startedAt: number; endedAt: number;
  minutes: number; items: number; firstCorrect: number; retests: number; retestOk: number;
};
export type SharedView = {
  learner: { id: string; displayName: string };
  role: Role;
  scopes: Scope[];
  locked: Scope[];
  since: string;
  generatedAt: string;
  summary: SharedSummary | null;
  sounds: { phonemes: Record<string, SharedPhoneme>; confusions: SharedConfusion[]; listeningSessions: number } | null;
  sessions: SharedSession[] | null;
  effort: { at: number; effort: number }[] | null;
};

// ── device cache ────────────────────────────────────────────────────────────────────────────
type CachedCode = LinkCode & { learnerId: string };
type SharingCache = { code: CachedCode | null; counts: { learnerId: string; active: number; pending: number } | null };
/**
 * `code` lives in memory only: the server shows a link code once and keeps only its HMAC, so the device must not keep
 * it either (security review L7a). `counts` (how many people see this learner) is remembered for the 나 screen and
 * forgotten at sign-out.
 */
export const sharingStore = createStore<SharingCache>('liplab.sharing.v1', { code: null, counts: null }, { persist: ['counts'] });
const forget = () => sharingStore.set({ code: null, counts: null });
onSignedOut(forget);
if (!authStore.get().signedIn && sharingStore.get().counts) forget(); // signed out while this module wasn't loaded

const live = (c: { expiresAt: string }, now = Date.now()) => new Date(c.expiresAt).getTime() > now;

/** The code to show: only the one the server still says is live for this learner (same id, not used, not expired). */
export function shownCode(learnerId: string, overview: SharingOverview | null, now = Date.now()): CachedCode | null {
  const c = sharingStore.get().code;
  if (!c || c.learnerId !== learnerId || !overview?.code || overview.code.id !== c.id || !live(c, now)) return null;
  return c;
}

function remember(learnerId: string, overview: SharingOverview): void {
  const active = overview.links.filter((l) => l.status === 'active').length;
  sharingStore.set({ counts: { learnerId, active, pending: overview.links.length - active } });
}

/** For the 나 screen: what the last visit to 연결 saw for this learner (null = not looked yet). */
export function linkCountsFor(learnerId: string | null): { active: number; pending: number } | null {
  const c = sharingStore.get().counts;
  return c && learnerId && c.learnerId === learnerId ? c : null;
}

// ── API ─────────────────────────────────────────────────────────────────────────────────────
const enc = encodeURIComponent;

export const sharing = {
  async overview(learnerId: string): Promise<SharingOverview> {
    const out = await api.get<SharingOverview>(`/learners/${enc(learnerId)}/sharing`);
    remember(learnerId, out);
    if (!out.code) {
      const c = sharingStore.get().code;
      if (c?.learnerId === learnerId) sharingStore.set({ code: null });
    }
    return out;
  },
  async newCode(learnerId: string): Promise<LinkCode> {
    const out = await api.post<LinkCode>(`/learners/${enc(learnerId)}/link-codes`, undefined, { idempotent: false });
    sharingStore.set({ code: { ...out, learnerId } });
    return out;
  },
  async revokeCode(learnerId: string): Promise<void> {
    await api.delete(`/learners/${enc(learnerId)}/link-codes`);
    sharingStore.set({ code: null });
  },
  approve: (learnerId: string, linkId: string, body: { scopes: Scope[]; guardianConsent?: boolean; shownName?: string }) =>
    api.post<LearnerLink>(`/learners/${enc(learnerId)}/links/${enc(linkId)}/approve`, body),
  update: (learnerId: string, linkId: string, body: { scopes: Scope[]; guardianConsent?: boolean; shownName?: string }) =>
    api.patch<LearnerLink>(`/learners/${enc(learnerId)}/links/${enc(linkId)}`, body),
  cut: (learnerId: string, linkId: string) => api.delete<void>(`/learners/${enc(learnerId)}/links/${enc(linkId)}`),
  /** Not retried: every attempt counts against the redeem limit. */
  redeem: (code: string, name: string) => api.post<ViewerLink>('/shared/redeem', { code, name }, { idempotent: false }),
  mine: () => api.get<ViewerLink[]>('/shared'),
  view: (learnerId: string) => api.get<SharedView>(`/shared/${enc(learnerId)}`, { retries: 1 }),
  leave: (linkId: string) => api.delete<void>(`/shared/links/${enc(linkId)}`),
};

// ── codes, words ────────────────────────────────────────────────────────────────────────────
/** apps/api …/sharing/service.py ALPHABET (no 0/O, 1/I/L) and CODE_LEN. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 8;
/** What the person typed, as the server reads it (upper case, no spaces or dashes); null until it could be a code. */
export function normalizeCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LEN && [...code].every((ch) => CODE_ALPHABET.includes(ch)) ? code : null;
}

/** 'signed-out' and 'offline' are states, not failures: sharing needs an account and a connection. */
export type Reach = 'signed-out' | 'offline' | 'error';
export function reachOf(e: unknown): Reach {
  if (e instanceof ApiError && e.status === 401) return 'signed-out';
  if (e instanceof ApiError && e.status === 0) return 'offline';
  return 'error';
}

/** Server code → what the person can do about it. Never echoes what they typed. */
export function sharingErrorText(e: unknown): string {
  if (!(e instanceof ApiError)) return '잠시 문제가 생겼어요. 다시 해 주세요.';
  if (e.status === 0) return '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.';
  switch (e.code) {
    case 'LINK_CODE_INVALID': return '코드가 맞지 않거나 24시간이 지났어요. 학습자에게 새 코드를 받아 주세요.';
    case 'LINK_EXISTS': return '이미 연결을 요청했거나 연결된 학습자예요. 아래 목록을 확인해 주세요.';
    case 'LINK_SELF': return '내 계정의 학습자와는 연결할 수 없어요. 이 코드는 연결할 사람에게 알려 주세요.';
    case 'RATE_LIMITED': return '코드를 여러 번 넣었어요. 잠시 뒤에 다시 해 주세요.';
    case 'QUOTA_EXCEEDED': return '지금 요금제에서 연결할 수 있는 학습자 수를 다 채웠어요. 연결을 정리하거나 요금을 확인해 주세요.';
    case 'CONSENT_REQUIRED': return '아이의 기록을 보여 주려면 보호자 동의가 필요해요.';
    case 'NOT_FOUND': return '이미 끊겼거나 찾을 수 없는 연결이에요. 화면을 새로 고쳐 주세요.';
    case 'CONFLICT': return '다른 곳에서 먼저 바뀌었어요. 화면을 새로 고쳐 주세요.';
    case 'CSRF_FAILED': return '보안 확인에 실패했어요. 화면을 새로 고친 뒤 다시 해 주세요.';
    case 'HOMEWORK_LIMIT': return '지금 진행 중인 숙제가 12개예요. 끝났거나 필요 없는 숙제를 먼저 지워 주세요.';
    case 'VALIDATION_FAILED': return '입력한 내용을 다시 확인해 주세요.';
    default: return '잠시 문제가 생겼어요. 다시 해 주세요.';
  }
}
