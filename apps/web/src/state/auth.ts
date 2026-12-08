import { api, ApiError, credentials, setUnauthorizedHandler } from '../lib/api';
import { isNative, platform } from '../lib/platform';
import { createStore } from './store';

/**
 * Account session (optional: in the beta nobody has to sign up; practice works fully on the device).
 * Persisted: only that someone is signed in and which learner the device practises as. Never the email, the
 * password, the CSRF token or a session token — the web session is an HttpOnly cookie, the CSRF token lives in
 * memory (re-issued by GET /auth/session after a reload), and a native token goes to `TokenVault`.
 */
export type AuthState = { signedIn: boolean; learnerId: string | null };
export const authStore = createStore<AuthState>('liplab.auth.v1', { signedIn: false, learnerId: null });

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
async function resolveLearner(preferred: string | null): Promise<string | null> {
  const list = await api.get<Learner[]>('/learners');
  if (preferred && list.some((l) => l.id === preferred)) return preferred;
  return (list.find((l) => l.kind === 'self') ?? list[0])?.id ?? null;
}

async function signedIn(out: AuthOut): Promise<void> {
  await take(out);
  authStore.set({ signedIn: true, learnerId: await resolveLearner(authStore.get().learnerId) });
}

function markSignedOut(): void {
  credentials.clear();
  void vault.set(null);
  if (authStore.get().signedIn || authStore.get().learnerId) authStore.set({ signedIn: false, learnerId: null });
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

  /** Ends this device's session. The practice log stays on the device (it was never the server's to take away). */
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
      authStore.set({ signedIn: true, learnerId: await resolveLearner(authStore.get().learnerId) });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        markSignedOut();
        return false;
      }
      return null;
    }
  },

  /** Guardians: practise as another of the account's learners. */
  async setLearner(learnerId: string): Promise<void> {
    const list = await api.get<Learner[]>('/learners');
    if (!list.some((l) => l.id === learnerId)) throw new ApiError(404, 'NOT_FOUND');
    authStore.set({ learnerId });
  },

  markSignedOut,
};

// Any authenticated 401 (expired, revoked from another device, account deleted) means this device is signed out.
setUnauthorizedHandler(markSignedOut);

export function useAuth() {
  const state = authStore.use((s) => s);
  return { ...state, ...authActions };
}
