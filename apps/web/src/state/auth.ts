import { api, ApiError, credentials, setUnauthorizedHandler } from '../lib/api';
import { isNative, platform } from '../lib/platform';
import { createStore } from './store';

/**
 * Account session (optional: in the beta nobody has to sign up; practice works fully on the device).
 * Persisted: only that someone is signed in and which learner the device practises as. Never the email, the
 * password, the CSRF token or a session token — the web session is an HttpOnly cookie, the CSRF token lives in
 * memory (re-issued by GET /auth/session after a reload), and a native token goes to `TokenVault`.
 */
export type AuthState = {
  signedIn: boolean;
  learnerId: string | null;
  /** the account's learner ids (from GET /learners), so signing out knows whose records on this device are the account's */
  learners?: string[];
};
export const authStore = createStore<AuthState>('liplab.auth.v1', { signedIn: false, learnerId: null });

/** Every learner of the signed-in account this device knows of (a guardian may have practised as several). */
export function accountLearners(a: AuthState = authStore.get()): string[] {
  return [...new Set([...(a.learners ?? []), ...(a.learnerId ? [a.learnerId] : [])])];
}

/** Device caches of server data (homework, sharing) forget it on every sign-out, asked for or not (401, expiry). */
const signedOutHooks = new Set<() => void>();
export function onSignedOut(fn: () => void): () => void {
  signedOutHooks.add(fn);
  return () => {
    signedOutHooks.delete(fn);
  };
}

/** Where a native app keeps its Bearer token. Default: memory only (sign in again after a restart) until a
 * Keychain/Keystore plugin is added — never localStorage. Web ignores it (cookie session). */
export type TokenVault = { get(): Promise<string | null>; set(token: string | null): Promise<void> };
let memoryToken: string | null = null;
let vault: TokenVault = {
  get: async () => memoryToken,
  set: async (t) => {
    memoryToken = t;
  },
};
export function setTokenVault(v: TokenVault): void {
  vault = v;
}

type UserOut = { id: string; kind: string; status: string };
type AuthOut = { user: UserOut; csrfToken?: string | null; token?: string | null };
type SessionOut = { user: UserOut; csrfToken?: string | null };
export type Learner = { id: string; kind: 'self' | 'child'; displayName: string };

export type SignupInput = {
  email: string;
  password: string;
  /** Terms + privacy policy were shown and accepted on screen; the API refuses sign-up without it. */
  acceptTerms: true;
  kind?: 'self' | 'guardian';
  displayName?: string;
};

async function take(out: AuthOut): Promise<void> {
  credentials.setCsrf(out.csrfToken ?? null);
  if (isNative) {
    credentials.setBearer(out.token ?? null);
    await vault.set(out.token ?? null);
  }
}

/** The learner this device practises as: the remembered one if still there, else the account's own, else the first. */
async function resolveLearner(preferred: string | null): Promise<Pick<AuthState, 'learnerId' | 'learners'>> {
  const list = await api.get<Learner[]>('/learners');
  const learners = list.map((l) => l.id);
  if (preferred && learners.includes(preferred)) return { learnerId: preferred, learners };
  return { learnerId: (list.find((l) => l.kind === 'self') ?? list[0])?.id ?? null, learners };
}

async function signedIn(out: AuthOut): Promise<void> {
  await take(out);
  authStore.set({ signedIn: true, ...(await resolveLearner(authStore.get().learnerId)) });
}

/**
 * 서버 자료 캐시의 기기 저장분. 그 모듈이 아직 안 불렸어도(오늘 화면을 나중에 불러오면 숙제 모듈도 늦게 불린다) 로그아웃 때
 * 여기서 바로 비운다(보안 리뷰 M4). 불린 모듈은 `onSignedOut` 훅이 메모리까지 비운다. 값은 각 저장소의 빈 상태(저장하는 칸만).
 */
const SERVER_CACHES: Record<string, unknown> = {
  'liplab.homework.v1': { learnerId: null, items: [] },
  'liplab.sharing.v1': { counts: null },
};
function clearServerCaches(): void {
  for (const [key, empty] of Object.entries(SERVER_CACHES)) {
    try {
      if (localStorage.getItem(key) !== null) localStorage.setItem(key, JSON.stringify(empty));
    } catch {
      /* 저장소가 막힌 기기: 남은 것이 없다 */
    }
  }
}

/**
 * This device is signed out (logout, 401, expiry). Records on the device stay as they are; what happens to the account's
 * own records is the person's choice at logout (`forgetAccount` in sync.ts). Server caches are always forgotten.
 */
function markSignedOut(): void {
  credentials.clear();
  void vault.set(null);
  const was = authStore.get();
  if (was.signedIn || was.learnerId) authStore.set({ signedIn: false, learnerId: null, learners: undefined });
  if (was.signedIn) {
    clearServerCaches();
    signedOutHooks.forEach((f) => f());
  }
}

export const authActions = {
  /** Errors are `ApiError`s; screens pick their wording by `code` (EMAIL_UNAVAILABLE, WEAK_PASSWORD, …). */
  async signup(input: SignupInput): Promise<void> {
    const out = await api.post<AuthOut>(
      '/auth/signup',
      { email: input.email, password: input.password, acceptTerms: input.acceptTerms, kind: input.kind ?? 'self', client: platform, ...(input.displayName ? { displayName: input.displayName } : {}) },
      { anonymous: true, idempotent: false },
    );
    await signedIn(out);
  },

  async login(email: string, password: string): Promise<void> {
    const out = await api.post<AuthOut>('/auth/login', { email, password, client: platform }, { anonymous: true, idempotent: false });
    await signedIn(out);
  },

  /** Ends this device's session. The account screen asks first what happens to the account's records here (sync.ts
   * `forgetAccount`); records made without an account are never touched. */
  async logout(): Promise<void> {
    try {
      if (authStore.get().signedIn) await api.post('/auth/logout', undefined, { retries: 0 });
    } catch {
      /* offline or already expired: forget it locally anyway */
    } finally {
      markSignedOut();
    }
  },

  /**
   * Checks the session with the server (after a reload / app start): re-issues the CSRF token and confirms the
   * learner. true = signed in, false = signed out, null = couldn't tell (offline) — the saved state is kept.
   */
  async refresh(): Promise<boolean | null> {
    if (isNative && !credentials.hasBearer()) {
      const token = await vault.get();
      if (!token) {
        markSignedOut();
        return false;
      }
      credentials.setBearer(token);
    }
    try {
      const s = await api.get<SessionOut>('/auth/session', { retries: 1 });
      credentials.setCsrf(s.csrfToken ?? null);
      authStore.set({ signedIn: true, ...(await resolveLearner(authStore.get().learnerId)) });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        markSignedOut();
        return false;
      }
      return null;
    }
  },

  /** Guardians: practise as another of the account's learners. Records, the outbox and the views follow the learner. */
  async setLearner(learnerId: string): Promise<void> {
    const list = await api.get<Learner[]>('/learners');
    if (!list.some((l) => l.id === learnerId)) throw new ApiError(404, 'NOT_FOUND');
    authStore.set({ learnerId, learners: list.map((l) => l.id) });
  },

  markSignedOut,
};

// Any authenticated 401 (expired, revoked from another device, account deleted) means this device is signed out.
setUnauthorizedHandler(markSignedOut);

export function useAuth() {
  const state = authStore.use((s) => s);
  return { ...state, ...authActions };
}
