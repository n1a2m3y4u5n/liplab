import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionLog, TrialLog } from './practice';

const NOW = Date.UTC(2026, 11, 9, 3, 0, 0);
const HOUR = 3_600_000;
const L1 = 'learner-1';
const PATH = `/api/v1/learners/${L1}/practice-log`;

const T = (at: number, o: Partial<TrialLog> = {}): TrialLog => ({
  at, contrast: 'ㅅ·ㅈ·ㅊ', options: ['사', '자', '차'], answer: '사', picked: '사', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const S = (i: number, o: Partial<SessionLog> = {}): SessionLog => {
  const startedAt = NOW - (200 - i) * HOUR;
  return { id: `s${i}`, unit: 's-j-ch', title: '첫소리 ㅅ · ㅈ · ㅊ 구별', focus: 'ㅅ·ㅈ·ㅊ', startedAt, endedAt: startedAt + 600_000, effort: 3, trials: [T(startedAt + 5_000), T(startedAt + 9_000, { snr: 4.5, picked: '자', correct: false })], ...o };
};
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

/** In-memory stand-in for apps/api practice-log: created / duplicate / conflict per id, receipt-ordered paging. */
function fakeApi() {
  const db = new Map<string, string>();
  const posts: string[][] = [];
  const csrf: (string | null)[] = [];
  let intercept: ((path: string, method: string, body: { sessions?: { id: string }[] } | null) => Response | Error | null) | null = null;
  const handle = async (url: string, init: RequestInit): Promise<Response> => {
    const u = new URL(url, 'http://app.test');
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    const hit = intercept?.(u.pathname, method, body);
    if (hit instanceof Error) throw hit;
    if (hit) return hit;
    if (u.pathname === '/api/v1/auth/session') return json(200, { user: { id: 'u1', kind: 'self', status: 'active' }, csrfToken: 'csrf-1' });
    if (u.pathname === '/api/v1/learners') return json(200, [{ id: L1, kind: 'self', displayName: '나' }]);
    if (u.pathname === PATH && method === 'POST') {
      csrf.push(new Headers(init.headers).get('X-CSRF-Token'));
      posts.push(body.sessions.map((s: { id: string }) => s.id));
      const results = body.sessions.map((s: { id: string }) => {
        const key = JSON.stringify(s);
        if (!db.has(s.id)) {
          db.set(s.id, key);
          return { id: s.id, status: 'created' };
        }
        return { id: s.id, status: db.get(s.id) === key ? 'duplicate' : 'conflict' };
      });
      return json(200, { results, created: 0, duplicate: 0, conflict: 0 });
    }
    if (u.pathname === PATH && method === 'GET') {
      const all = [...db.values()].map((x) => JSON.parse(x));
      const after = Number(u.searchParams.get('after') ?? 0);
      const limit = Number(u.searchParams.get('limit') ?? 50);
      const items = all.slice(after, after + limit).map((s) => ({ ...s, trials: s.trials.map((t: object) => ({ snr: null, ...t })) }));
      return json(200, { items, nextCursor: String(after + items.length), hasMore: after + items.length < all.length });
    }
    return json(404, { code: 'NOT_FOUND' });
  };
  return { db, posts, csrf, handle, setIntercept: (f: typeof intercept) => (intercept = f) };
}

let storage: Map<string, string>;
let server: ReturnType<typeof fakeApi>;

async function load(seed: { signedIn?: boolean; sessions?: SessionLog[] } = {}) {
  storage = new Map();
  if (seed.signedIn !== false) storage.set('liplab.auth.v1', JSON.stringify({ signedIn: true, learnerId: L1 }));
  if (seed.sessions) storage.set('liplab.practice.v1', JSON.stringify({ sessions: seed.sessions }));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, String(v)),
    removeItem: (k: string) => void storage.delete(k),
  });
  vi.resetModules();
  const sync = await import('./sync');
  const practice = await import('./practice');
  const auth = await import('./auth');
  return { sync, practice, auth };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(Math, 'random').mockReturnValue(0);
  server = fakeApi();
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => server.handle(url, init));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('flush', () => {
  it('sends unsynced sessions oldest first in batches of ≤ 20, with the CSRF token', async () => {
    const sessions = Array.from({ length: 45 }, (_, i) => S(i)).reverse();
    const { sync } = await load({ sessions });
    const r = await sync.flush();
    expect(server.posts.map((p) => p.length)).toEqual([20, 20, 5]);
    expect(server.posts[0]![0]).toBe('s0');
    expect(server.csrf.every((t) => t === 'csrf-1')).toBe(true);
    expect(r).toMatchObject({ sent: 45, created: 45, conflict: 0, rejected: 0, stoppedBy: null });
    expect(sync.learnerSync(L1).synced).toHaveLength(45);
    expect(JSON.parse(storage.get('liplab.sync.v1')!).learners[L1].synced).toHaveLength(45); // its own key
    await sync.flush();
    expect(server.posts).toHaveLength(3); // nothing left to send
    expect(sync.getSyncStatus()).toMatchObject({ state: 'idle', pending: 0 });
  });

  it('counts a duplicate as synced (idempotent resend after a lost response)', async () => {
    const { sync } = await load({ sessions: [S(1), S(2)] });
    server.db.set('s1', JSON.stringify(sync.toWire(S(1))));
    const r = await sync.flush();
    expect(r).toMatchObject({ created: 1, duplicate: 1 });
    expect(sync.learnerSync(L1).synced.sort()).toEqual(['s1', 's2']);
  });

  it('a conflict keeps the device copy, is recorded, and is never resent', async () => {
    const mine = S(1, { effort: 5 });
    const { sync, practice } = await load({ sessions: [mine, S(2)] });
    server.db.set('s1', JSON.stringify(sync.toWire(S(1, { effort: 1 }))));
    const r = await sync.flush();
    expect(r).toMatchObject({ created: 1, conflict: 1 });
    expect(sync.learnerSync(L1)).toMatchObject({ conflicts: ['s1'], synced: ['s2'] });
    expect(practice.practiceStore.get().sessions.find((s) => s.id === 's1')).toEqual({ ...mine, learnerId: L1 }); // + its owner tag (device only)
    await sync.flush();
    expect(server.posts).toHaveLength(1);
  });

  it('does nothing offline or signed out', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    let { sync } = await load({ sessions: [S(1)] });
    expect(await sync.flush()).toMatchObject({ sent: 0, stoppedBy: 'offline' });
    vi.stubGlobal('navigator', { onLine: true });
    ({ sync } = await load({ sessions: [S(1)], signedIn: false }));
    expect(await sync.flush()).toMatchObject({ sent: 0, stoppedBy: 'signed-out' });
    expect(server.posts).toHaveLength(0);
  });

  it('waits until a session is settled (effort rated or 10 minutes after it ended)', async () => {
    const fresh = S(0, { startedAt: NOW - 120_000, endedAt: NOW - 60_000, effort: null, trials: [T(NOW - 100_000)] });
    const { sync, practice } = await load({ sessions: [fresh] });
    await sync.flush();
    expect(server.posts).toHaveLength(0);
    practice.practiceActions.setEffort(fresh.id, 2); // rated on the Done screen → goes up with the rating
    await sync.flush();
    expect(server.posts).toEqual([[fresh.id]]);
    expect(JSON.parse(server.db.get(fresh.id)!).effort).toBe(2);

    const unrated = S(1, { startedAt: NOW - 120_000, endedAt: NOW - 60_000, effort: null, trials: [T(NOW - 100_000)], id: 'later' });
    practice.practiceActions.record(unrated);
    await sync.flush();
    expect(server.posts).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(9 * 60_000 + 1_000); // the outbox woke itself up at endedAt + 10 min
    expect(server.posts).toEqual([[fresh.id], ['later']]);
  });

  it('keeps sessions the server would refuse on the device and never sends them', async () => {
    const bad = S(1, { trials: [T(S(1).startedAt + 1_000, { options: ['사', 'sa'], answer: '사', picked: '사' })] });
    const long = S(2, { endedAt: S(2).startedAt + 4 * HOUR });
    const slow = S(3, { trials: [T(S(3).startedAt + 1_000, { ms: 700_000 })] }); // a 12-minute "reaction" is capped, not dropped
    const { sync, practice } = await load({ sessions: [bad, long, slow] });
    const r = await sync.flush();
    expect(r).toMatchObject({ sent: 1, rejected: 2 });
    expect(sync.learnerSync(L1).rejected.sort()).toEqual(['s1', 's2']);
    expect(JSON.parse(server.db.get('s3')!).trials[0].ms).toBe(600_000);
    expect(practice.practiceStore.get().sessions).toHaveLength(3);
  });

  it('a 422 parks only the sessions it points at and sends the rest', async () => {
    const { sync } = await load({ sessions: [S(1), S(2), S(3)] });
    server.setIntercept((path, method, body) => {
      if (path !== PATH || method !== 'POST' || !body?.sessions?.some((s) => s.id === 's2')) return null;
      const i = body.sessions.findIndex((s) => s.id === 's2');
      return json(422, { code: 'VALIDATION_FAILED', errors: [{ loc: ['body', 'sessions', i, 'trials', 0, 'at'], type: 'outside_session' }] });
    });
    const r = await sync.flush();
    expect(r).toMatchObject({ created: 2, rejected: 1 });
    expect(sync.learnerSync(L1)).toMatchObject({ rejected: ['s2'] });
    expect(server.posts).toEqual([['s1', 's3']]);
  });

  it('a clock-skew 422 (in_future) is retried later, not dropped', async () => {
    const { sync } = await load({ sessions: [S(1)] });
    let skew = true;
    server.setIntercept((path, method) =>
      skew && path === PATH && method === 'POST' ? json(422, { code: 'VALIDATION_FAILED', errors: [{ loc: ['body', 'sessions', 0, 'endedAt'], type: 'in_future' }] }) : null,
    );
    await sync.flush();
    expect(sync.learnerSync(L1).rejected).toEqual([]);
    skew = false;
    await vi.advanceTimersByTimeAsync(10 * 60_000 + 1);
    expect(sync.learnerSync(L1).synced).toEqual(['s1']);
  });

  it('backs off exponentially when the server is down, then delivers', async () => {
    const { sync } = await load({ sessions: [S(1)] });
    let down = true;
    server.setIntercept((path, method) => (down && path === PATH && method === 'POST' ? new TypeError('Failed to fetch') : null));
    const first = sync.flush();
    await vi.advanceTimersByTimeAsync(1_750); // api.ts retries inside the call first (250 + 500 + 1000 ms)
    expect(await first).toMatchObject({ sent: 0, stoppedBy: 'NETWORK' });
    const st = sync.getSyncStatus();
    expect(st).toMatchObject({ state: 'waiting', lastError: 'NETWORK' });
    expect(st.nextAttemptAt! - Date.now()).toBe(2_500); // 5 s base, equal jitter (random() = 0 → half)
    await vi.advanceTimersByTimeAsync(2_500 + 1_750); // the outbox tries again by itself and fails again
    expect(sync.getSyncStatus().nextAttemptAt! - Date.now()).toBe(5_000); // doubled
    expect(sync.learnerSync(L1).synced).toEqual([]);
    down = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sync.learnerSync(L1).synced).toEqual(['s1']);
    expect(sync.getSyncStatus().state).toBe('idle');
  });

  it('respects a long Retry-After from the rate limiter', async () => {
    const { sync } = await load({ sessions: [S(1)] });
    let limited = true;
    server.setIntercept((path, method) => (limited && path === PATH && method === 'POST' ? json(429, { code: 'RATE_LIMITED' }, { 'Retry-After': '120' }) : null));
    await sync.flush();
    limited = false;
    await vi.advanceTimersByTimeAsync(119_000);
    expect(server.posts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sync.learnerSync(L1).synced).toEqual(['s1']);
  });

  it('stops and signs the device out on 401', async () => {
    const { sync, auth } = await load({ sessions: [S(1)] });
    server.setIntercept((path, method) => (path === PATH && method === 'POST' ? json(401, { code: 'UNAUTHENTICATED' }) : null));
    expect(await sync.flush()).toMatchObject({ stoppedBy: 'signed-out' });
    expect(auth.authStore.get()).toEqual({ signedIn: false, learnerId: null });
    expect(sync.learnerSync(L1).synced).toEqual([]); // still waiting for the next sign-in
  });
});

describe('restore', () => {
  it('merges the server log by id: new sessions added in time order, the device copy wins', async () => {
    const { sync, practice } = await load({ sessions: [S(5), S(7, { effort: 5 })] });
    for (const s of [S(1), S(5), S(7, { effort: 1 }), S(9)]) server.db.set(s.id, JSON.stringify(sync.toWire(s)));
    const r = await sync.restore();
    expect(r).toEqual({ fetched: 4, added: 2 });
    const local = practice.practiceStore.get().sessions;
    expect(local.map((s) => s.id)).toEqual(['s1', 's5', 's7', 's9']);
    expect(local.find((s) => s.id === 's7')!.effort).toBe(5);
    expect(local.find((s) => s.id === 's1')).toEqual({ ...S(1), learnerId: L1 }); // snr: null on the wire → absent locally; tagged
    expect(local.find((s) => s.id === 's1')!.trials[0]).not.toHaveProperty('snr');
    expect(sync.learnerSync(L1)).toMatchObject({ conflicts: ['s7'], cursor: '4' });
    expect(sync.learnerSync(L1).synced.sort()).toEqual(['s1', 's5', 's9']);
    await sync.flush();
    expect(server.posts).toEqual([]); // nothing restored goes back up
  });

  it('pages through and then only asks for what arrived since', async () => {
    const { sync } = await load();
    for (let i = 0; i < 230; i++) server.db.set(`r${i}`, JSON.stringify(sync.toWire(S(i, { id: `r${i}` }))));
    expect(await sync.restore()).toEqual({ fetched: 230, added: 230 });
    server.db.set('late', JSON.stringify(sync.toWire(S(231, { id: 'late' }))));
    expect(await sync.restore()).toEqual({ fetched: 1, added: 1 });
    expect(await sync.restore()).toEqual({ fetched: 0, added: 0 });
  });
});

describe('startSync', () => {
  it('on start: confirms the session, restores, then flushes; later records go up by themselves', async () => {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    server.db.set('s0', JSON.stringify({ ...S(0), trials: S(0).trials.map((t) => ({ ...t, snr: t.snr ?? null })) }));
    const { sync, practice } = await load({ sessions: [S(1)] });
    const stop = sync.startSync();
    expect(sync.startSync()).toBe(stop); // idempotent
    await vi.advanceTimersByTimeAsync(100);
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['s0', 's1']);
    expect(server.posts).toEqual([['s1']]);

    practice.practiceActions.record(S(2));
    await vi.advanceTimersByTimeAsync(2_000); // debounced
    expect(server.posts).toEqual([['s1'], ['s2']]);

    vi.stubGlobal('navigator', { onLine: false });
    practice.practiceActions.record(S(3));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(server.posts).toHaveLength(2);
    vi.stubGlobal('navigator', { onLine: true });
    win.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(100);
    expect(server.posts).toEqual([['s1'], ['s2'], ['s3']]);
    stop();
  });
});

describe('wire format', () => {
  it('checkSession mirrors the server rules', async () => {
    const { sync } = await load();
    expect(sync.checkSession(S(1), NOW)).toBe('ok');
    expect(sync.checkSession(S(1, { id: 'a b' }), NOW)).toBe('invalid');
    expect(sync.checkSession(S(1, { unit: 'lips:closed' }), NOW)).toBe('ok');
    expect(sync.checkSession(S(1, { unit: 'Lips' }), NOW)).toBe('invalid');
    expect(sync.checkSession(S(1, { trials: [] }), NOW)).toBe('invalid');
    expect(sync.checkSession(S(1, { effort: 6 as never }), NOW)).toBe('invalid');
    const s = S(1);
    expect(sync.checkSession({ ...s, trials: [T(s.startedAt, { picked: '자', correct: true })] }, NOW)).toBe('invalid');
    expect(sync.checkSession({ ...s, trials: [T(s.startedAt - 61_000)] }, NOW)).toBe('invalid');
    expect(sync.checkSession({ ...s, trials: [T(s.startedAt, { snr: 30 })] }, NOW)).toBe('invalid');
    const ahead = S(1, { startedAt: NOW + 10 * 60_000, endedAt: NOW + 11 * 60_000, trials: [T(NOW + 10 * 60_000)] });
    expect(sync.checkSession(ahead, NOW)).toBe('later');
    expect(sync.checkSession(S(1, { startedAt: NOW - 401 * 24 * HOUR, endedAt: NOW - 401 * 24 * HOUR + 1, trials: [T(NOW - 401 * 24 * HOUR)] }), NOW)).toBe('invalid');
  });
});
