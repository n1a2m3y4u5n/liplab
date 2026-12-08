/**
 * Whose practice records are whose on a shared device (docs/security/review-2026-12-09.md H1, M4, L7a).
 * Every session carries the learner it belongs to; the outbox sends a learner only that learner's sessions; records
 * made without an account go up only when the person says so; logging out can take the account's records off the device.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionLog } from './practice';

const NOW = Date.UTC(2026, 11, 9, 3, 0, 0);
const HOUR = 3_600_000;
const A = 'learner-of-A';
const B = 'learner-of-B';

const sess = (id: string, hoursAgo: number, o: Partial<SessionLog> = {}): SessionLog => {
  const startedAt = NOW - hoursAgo * HOUR;
  return {
    id, unit: 's-j-ch', title: '첫소리 ㅅ · ㅈ · ㅊ 구별', focus: 'ㅅ·ㅈ·ㅊ', startedAt, endedAt: startedAt + 600_000, effort: 3,
    trials: [{ at: startedAt + 5_000, contrast: 'ㅅ·ㅈ·ㅊ', options: ['사', '자', '차'], answer: '사', picked: '자', correct: false, retest: false, hinted: false, ms: 900, voice: 'f1' }],
    ...o,
  };
};

let storage: Map<string, string>;
let posted: Record<string, string[]>;
let bodies: unknown[];
let serverLog: Record<string, SessionLog[]>;

async function load(seed: Record<string, unknown> = {}) {
  storage = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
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
const saved = () => JSON.parse(storage.get('liplab.practice.v1') ?? '{"sessions":[]}') as { sessions: SessionLog[]; hidden?: string[] };
const owners = () => Object.fromEntries(saved().sessions.map((s) => [s.id, s.learnerId ?? null]));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  posted = {};
  bodies = [];
  serverLog = {};
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const u = new URL(url, 'http://app.test');
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.pathname === '/api/v1/auth/session') return json({ user: { id: 'u', kind: 'self', status: 'active' }, csrfToken: 'c' });
    if (u.pathname === '/api/v1/auth/logout') return json({ ok: true });
    const m = /^\/api\/v1\/learners\/([^/]+)\/practice-log$/.exec(u.pathname);
    if (m && init.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { sessions: SessionLog[] };
      bodies.push(body);
      const ids = body.sessions.map((s) => s.id);
      (posted[m[1]!] ??= []).push(...ids);
      (serverLog[m[1]!] ??= []).push(...body.sessions);
      return json({ results: ids.map((id) => ({ id, status: 'created' })) });
    }
    if (m) {
      const items = (serverLog[m[1]!] ?? []).map((s) => ({ ...s, trials: s.trials.map((t) => ({ snr: null, ...t })) }));
      return json({ items, nextCursor: String(items.length), hasMore: false });
    }
    return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('H1: another account never receives this device’s records', () => {
  it('W1: after A signs out, B signing in on the same browser uploads none of A’s sessions', async () => {
    const { sync, auth } = await load({ 'liplab.auth.v1': { signedIn: true, learnerId: A }, 'liplab.practice.v1': { sessions: [sess('a1', 30), sess('a2', 20)] } });
    await sync.flush();
    expect(posted[A]).toEqual(['a1', 'a2']);
    auth.authActions.markSignedOut();
    auth.authStore.set({ signedIn: true, learnerId: B });
    await sync.flush();
    expect(posted[B] ?? []).toEqual([]);
  });

  it('the reverse: B’s restored log never goes up to A when A signs in later', async () => {
    serverLog[B] = [sess('b1', 50)];
    const { sync, auth } = await load({ 'liplab.auth.v1': { signedIn: true, learnerId: B } });
    await sync.restore();
    expect(owners()).toEqual({ b1: B });
    auth.authActions.markSignedOut();
    auth.authStore.set({ signedIn: true, learnerId: A });
    await sync.restore();
    await sync.flush();
    expect(posted[A] ?? []).toEqual([]);
  });

  it('a session is tagged with the learner the device practises as, and the outbox follows a guardian’s switch', async () => {
    const { sync, practice, auth } = await load({ 'liplab.auth.v1': { signedIn: true, learnerId: A } });
    practice.practiceActions.record(sess('x1', 2));
    auth.authStore.set({ learnerId: B }); // authActions.setLearner, after the API confirmed B is the account's
    practice.practiceActions.record(sess('y1', 1));
    expect(owners()).toEqual({ x1: A, y1: B });
    await sync.flush();
    expect(posted).toEqual({ [B]: ['y1'] });
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['y1']); // screens see B's only
    auth.authStore.set({ learnerId: A });
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['x1']);
    await sync.flush();
    expect(posted[A]).toEqual(['x1']);
  });

  it('owner tags never go on the wire', async () => {
    const { sync, practice } = await load({ 'liplab.auth.v1': { signedIn: true, learnerId: A } });
    practice.practiceActions.record(sess('x1', 2));
    await sync.flush();
    expect(JSON.stringify(bodies)).not.toMatch(/learnerId|"local"/);
    expect(Object.keys(sync.toWire(saved().sessions[0]!)).sort()).toEqual(['effort', 'endedAt', 'focus', 'id', 'startedAt', 'title', 'trials', 'unit']);
  });

  it('the view is a stable snapshot while nothing changes (useSyncExternalStore)', async () => {
    const { practice, auth } = await load({ 'liplab.auth.v1': { signedIn: true, learnerId: A }, 'liplab.practice.v1': { sessions: [sess('a1', 3, { learnerId: A }), sess('b1', 2, { learnerId: B })], owned: 1 } });
    const first = practice.practiceStore.get();
    expect(practice.practiceStore.get()).toBe(first);
    auth.authStore.set({ learners: [A, B] }); // same viewer
    expect(practice.practiceStore.get()).toBe(first);
    expect(first.sessions.map((s) => s.id)).toEqual(['a1']);
  });
});

describe('records made without an account', () => {
  it('signed out: recorded without an owner and shown as before', async () => {
    const { practice } = await load();
    practice.practiceActions.record(sess('d1', 1));
    expect(owners()).toEqual({ d1: null });
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['d1']);
  });

  it('after a sign-in they wait for the person: 올리기 tags and uploads them, once', async () => {
    const { sync, practice, auth } = await load({ 'liplab.practice.v1': { sessions: [sess('d1', 5), sess('d2', 4)], owned: 1 } });
    auth.authStore.set({ signedIn: true, learnerId: A });
    await sync.flush();
    expect(posted).toEqual({}); // nothing goes up before the person says so
    expect(sync.awaitingChoice(practice.practiceStore.get().sessions)).toBe(2); // and they are still shown
    expect(sync.adoptDeviceSessions(A)).toBe(2);
    await sync.flush();
    expect(posted).toEqual({ [A]: ['d1', 'd2'] });
    expect(sync.awaitingChoice(practice.practiceLog.get().sessions)).toBe(0);
  });

  it('이 기기에만 두기: never uploaded, never asked again, still on this device', async () => {
    const { sync, practice, auth } = await load({ 'liplab.practice.v1': { sessions: [sess('d1', 5)], owned: 1 } });
    auth.authStore.set({ signedIn: true, learnerId: A });
    expect(sync.keepDeviceSessions()).toBe(1);
    expect(sync.awaitingChoice(practice.practiceStore.get().sessions)).toBe(0);
    expect(sync.adoptDeviceSessions(A)).toBe(0); // a later 올리기 (new records) leaves them alone
    await sync.flush();
    expect(posted).toEqual({});
    auth.authActions.markSignedOut();
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['d1']);
  });

  it('restore adopts a device copy the server already holds for this learner (backed up before owner tags)', async () => {
    serverLog[A] = [sess('d1', 5)];
    const { sync, auth } = await load({ 'liplab.practice.v1': { sessions: [sess('d1', 5, { local: true })], owned: 1 } });
    auth.authStore.set({ signedIn: true, learnerId: A });
    await sync.restore();
    expect(saved().sessions).toEqual([{ ...sess('d1', 5), learnerId: A }]);
    expect(sync.learnerSync(A).synced).toEqual(['d1']);
  });

  it('restore keeps another learner’s device copy theirs and counts the id as a conflict', async () => {
    serverLog[A] = [sess('b1', 5)];
    const { sync, auth } = await load({ 'liplab.practice.v1': { sessions: [sess('b1', 5, { learnerId: B })], owned: 1 } });
    auth.authStore.set({ signedIn: true, learnerId: A });
    expect(await sync.restore()).toEqual({ fetched: 1, added: 0 });
    expect(owners()).toEqual({ b1: B });
    expect(sync.learnerSync(A).conflicts).toEqual(['b1']);
  });
});

describe('M4: logging out takes the account’s records off the device (when asked to)', () => {
  const seed = () => ({
    'liplab.auth.v1': { signedIn: true, learnerId: A, learners: [A, 'learner-of-A2'] },
    'liplab.practice.v1': {
      owned: 1,
      sessions: [
        sess('up', 30, { learnerId: A }), sess('kid', 29, { learnerId: 'learner-of-A2' }), sess('waiting', 0.01, { learnerId: A, effort: null }),
        sess('mine', 28), sess('other', 27, { learnerId: B }),
      ],
    },
    'liplab.sync.v1': { learners: { [A]: { synced: ['up'], conflicts: [], rejected: [], cursor: '9', lastSyncAt: 1 }, 'learner-of-A2': { synced: ['kid'], conflicts: [], rejected: [], cursor: '3', lastSyncAt: 1 } } },
    'liplab.homework.v1': { learnerId: A, items: [{ id: 'h1' }] },
  });

  it('지우기: what the server has goes, the rest waits out of sight, records without an account stay', async () => {
    const { sync, practice, auth } = await load(seed());
    const homework = await import('./homework');
    const learners = auth.accountLearners();
    await auth.authActions.logout();
    expect(sync.forgetAccount(learners, { remove: true })).toEqual({ removed: 2, waiting: 1 });
    expect(owners()).toEqual({ waiting: A, mine: null, other: B });
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['mine', 'other']); // the next person sees no A
    expect(sync.learnerSync(A)).toMatchObject({ synced: [], cursor: null }); // the next sign-in restores in full
    expect(homework.homeworkStore.get().items).toEqual([]);
    expect(storage.get('liplab.homework.v1')).not.toContain('h1');
    // A signs in again: the waiting session shows and goes up
    auth.authStore.set({ signedIn: true, learnerId: A });
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['waiting', 'mine']);
    vi.setSystemTime(NOW + 20 * 60_000);
    await sync.flush();
    expect(posted[A]).toEqual(['waiting']);
  });

  it('남겨 두기: everything stays visible on this device, as before', async () => {
    const { sync, practice, auth } = await load(seed());
    const learners = auth.accountLearners();
    await auth.authActions.logout();
    expect(sync.forgetAccount(learners, { remove: false })).toEqual({ removed: 0, waiting: 0 });
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['up', 'kid', 'waiting', 'mine', 'other']);
  });

  it('an unasked sign-out (401, expiry) leaves the records as they are; server caches still go', async () => {
    const { practice, auth } = await load(seed());
    const homework = await import('./homework');
    auth.authActions.markSignedOut();
    expect(practice.practiceStore.get().sessions).toHaveLength(5);
    expect(homework.homeworkStore.get().items).toEqual([]);
  });
});

describe('one-time migration of a log written before owner tags', () => {
  it('signed in at upgrade: sessions go to the learner the bookkeeping names, the rest to the current learner', async () => {
    const { practice } = await load({
      'liplab.auth.v1': { signedIn: true, learnerId: A },
      'liplab.practice.v1': { sessions: [sess('b-sent', 9), sess('both', 8), sess('new', 7)] },
      'liplab.sync.v1': { learners: { [B]: { synced: ['b-sent', 'both'], conflicts: [], rejected: [] }, [A]: { synced: ['both'], conflicts: [], rejected: [] } } },
    });
    expect(owners()).toEqual({ 'b-sent': B, both: A, new: A });
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['both', 'new']);
  });

  it('signed out at upgrade: nothing disappears; records nobody backed up stay without an owner', async () => {
    const { practice } = await load({
      'liplab.practice.v1': { sessions: [sess('a-sent', 9), sess('anon', 8)] },
      'liplab.sync.v1': { learners: { [A]: { synced: ['a-sent'], conflicts: [], rejected: [] } } },
    });
    expect(owners()).toEqual({ 'a-sent': A, anon: null });
    expect(practice.practiceStore.get().sessions.map((s) => s.id)).toEqual(['a-sent', 'anon']);
  });

  it('runs once: a later reload while signed in does not adopt records made without an account', async () => {
    let { practice } = await load();
    practice.practiceActions.record(sess('anon', 1)); // a fresh device, signed out
    const kept = Object.fromEntries(storage);
    kept['liplab.auth.v1'] = JSON.stringify({ signedIn: true, learnerId: A });
    ({ practice } = await load(Object.fromEntries(Object.entries(kept).map(([k, v]) => [k, JSON.parse(v)]))));
    expect(owners()).toEqual({ anon: null });
  });
});

describe('L7a: a link code is shown once and never stored', () => {
  it('lives in memory only; the counts cache goes at sign-out', async () => {
    const { auth } = await load({ 'liplab.auth.v1': { signedIn: true, learnerId: A } });
    const lib = await import('../lib/api');
    const sharing = await import('./sharing');
    vi.spyOn(lib.api, 'post').mockResolvedValue({ id: 'c1', code: 'ABCD2345', expiresAt: new Date(NOW + HOUR).toISOString() });
    vi.spyOn(lib.api, 'get').mockResolvedValue({ learnerKind: 'self', code: { id: 'c1', expiresAt: new Date(NOW + HOUR).toISOString() }, links: [] });
    await sharing.sharing.newCode(A);
    await sharing.sharing.overview(A);
    expect(sharing.sharingStore.get().code?.code).toBe('ABCD2345');
    expect(storage.get('liplab.sharing.v1')).not.toContain('ABCD2345');
    expect(JSON.parse(storage.get('liplab.sharing.v1')!).counts).toMatchObject({ learnerId: A });
    auth.authActions.markSignedOut();
    expect(sharing.sharingStore.get()).toEqual({ code: null, counts: null });
  });
});
