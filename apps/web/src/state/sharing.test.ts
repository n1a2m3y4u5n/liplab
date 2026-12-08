import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import modelsPy from '../../../api/src/liplab_api/modules/sharing/models.py?raw';
import servicePy from '../../../api/src/liplab_api/modules/sharing/service.py?raw';
import errorsPy from '../../../api/src/liplab_api/errors.py?raw';
import type { SharingOverview } from './sharing';

type Mod = typeof import('./sharing');
type Api = typeof import('../lib/api');
let s: Mod;
let lib: Api;
let storage: Map<string, string>;

const HOUR = 3_600_000;
const overview = (over: Partial<SharingOverview> = {}): SharingOverview => ({ learnerKind: 'self', code: null, links: [], ...over });
const link = (status: 'pending' | 'active', id: string = status) => ({
  id, role: 'therapist' as const, status, scopes: [], viewerName: '박선영', viewerEmailHint: 'p•••@example.com', shownName: null,
  createdAt: '2026-12-01T00:00:00Z', approvedAt: status === 'active' ? '2026-12-02T00:00:00Z' : null,
});

beforeEach(async () => {
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  });
  vi.resetModules();
  lib = await import('../lib/api');
  s = await import('./sharing');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('mirrors the API', () => {
  it('scopes, code alphabet and length equal apps/api sharing', () => {
    const scopes = /SCOPES = \(([^)]*)\)/.exec(modelsPy)?.[1] ?? '';
    expect([...s.SCOPES]).toEqual([...scopes.matchAll(/"([^"]+)"/g)].map((x) => x[1]));
    expect(s.CODE_ALPHABET).toBe(/ALPHABET = "([^"]+)"/.exec(servicePy)?.[1]);
    expect(s.CODE_LEN).toBe(Number(/CODE_LEN = (\d+)/.exec(servicePy)?.[1]));
  });
  it('every sharing error code the API can send has its own words', () => {
    for (const code of ['LINK_CODE_INVALID', 'LINK_EXISTS', 'LINK_SELF', 'CONSENT_REQUIRED', 'QUOTA_EXCEEDED', 'RATE_LIMITED']) {
      expect(errorsPy).toContain(`"${code}"`);
      expect(s.sharingErrorText(new lib.ApiError(400, code))).not.toBe(s.sharingErrorText(new lib.ApiError(400, 'SOMETHING_ELSE')));
    }
  });
  it('the 나 screen lists the scopes in the same order', async () => {
    const { SEES } = await import('../screens/me/data');
    expect(SEES.map((x) => x.key)).toEqual([...s.SCOPES]);
  });
});

describe('normalizeCode', () => {
  it.each([
    ['ABCD2345', 'ABCD2345'],
    ['abcd2345', 'ABCD2345'],
    [' abcd-2345 ', 'ABCD2345'],
    ['ab cd 23 45', 'ABCD2345'],
  ])('%s → %s', (raw, out) => expect(s.normalizeCode(raw)).toBe(out));
  it.each(['', 'ABC2345', 'ABCD23456', 'ABCD234O', 'ABCD2340', 'ABCD234I', 'ABCD2341', 'ABCD234L', 'ABCD234!'])(
    '%j is not a code (wrong length or an easily-confused character)',
    (raw) => expect(s.normalizeCode(raw)).toBeNull(),
  );
});

describe('reach and words', () => {
  it('401 is signed out, network is offline, anything else an error', () => {
    expect(s.reachOf(new lib.ApiError(401, 'UNAUTHENTICATED'))).toBe('signed-out');
    expect(s.reachOf(new lib.ApiError(0, 'NETWORK'))).toBe('offline');
    expect(s.reachOf(new lib.ApiError(500, 'INTERNAL'))).toBe('error');
    expect(s.reachOf(new Error('x'))).toBe('error');
  });
  it('never blames, never says 진단 or 치료', () => {
    const codes = ['LINK_CODE_INVALID', 'LINK_EXISTS', 'LINK_SELF', 'RATE_LIMITED', 'QUOTA_EXCEEDED', 'CONSENT_REQUIRED', 'NOT_FOUND', 'CONFLICT', 'X'];
    for (const c of codes) {
      const t = s.sharingErrorText(new lib.ApiError(400, c));
      expect(t).not.toMatch(/진단|치료|잘못하셨/);
      expect(t.length).toBeGreaterThan(5);
    }
    expect(s.sharingErrorText(new lib.ApiError(0, 'NETWORK'))).toContain('연결');
  });
});

describe('the code kept on this device', () => {
  it('is shown only while the server says that same code is live for that learner', async () => {
    const now = Date.parse('2026-12-09T03:00:00Z');
    vi.spyOn(lib.api, 'post').mockResolvedValue({ id: 'c1', code: 'ABCD2345', expiresAt: new Date(now + 24 * HOUR).toISOString() });
    await s.sharing.newCode('L1');
    const live = { id: 'c1', expiresAt: new Date(now + 24 * HOUR).toISOString() };
    expect(s.shownCode('L1', overview({ code: live }), now)?.code).toBe('ABCD2345');
    expect(s.shownCode('L2', overview({ code: live }), now)).toBeNull(); // another learner
    expect(s.shownCode('L1', overview({ code: { ...live, id: 'c2' } }), now)).toBeNull(); // replaced on another device
    expect(s.shownCode('L1', overview(), now)).toBeNull(); // used or revoked
    expect(s.shownCode('L1', overview({ code: live }), now + 25 * HOUR)).toBeNull(); // expired
    expect(s.shownCode('L1', null, now)).toBeNull();
  });
  it('is forgotten when the server has no live code', async () => {
    vi.spyOn(lib.api, 'post').mockResolvedValue({ id: 'c1', code: 'ABCD2345', expiresAt: new Date(Date.now() + HOUR).toISOString() });
    await s.sharing.newCode('L1');
    vi.spyOn(lib.api, 'get').mockResolvedValue(overview());
    await s.sharing.overview('L1');
    expect(s.sharingStore.get().code).toBeNull();
  });
  it('creating a code is never retried (each attempt replaces the last one)', async () => {
    const post = vi.spyOn(lib.api, 'post').mockResolvedValue({ id: 'c1', code: 'ABCD2345', expiresAt: '2026-12-10T00:00:00Z' });
    await s.sharing.newCode('L1');
    expect(post).toHaveBeenCalledWith('/learners/L1/link-codes', undefined, { idempotent: false });
  });
  it('redeeming is never retried (each attempt counts against the limit)', async () => {
    const post = vi.spyOn(lib.api, 'post').mockResolvedValue(link('pending'));
    await s.sharing.redeem('ABCD2345', '엄마');
    expect(post).toHaveBeenCalledWith('/shared/redeem', { code: 'ABCD2345', name: '엄마' }, { idempotent: false });
  });
});

describe('link counts for the 나 screen', () => {
  it('belong to the learner they were counted for', async () => {
    vi.spyOn(lib.api, 'get').mockResolvedValue(overview({ links: [link('pending', 'a'), link('active', 'b'), link('active', 'c')] }));
    await s.sharing.overview('L1');
    expect(s.linkCountsFor('L1')).toEqual({ learnerId: 'L1', active: 2, pending: 1 });
    expect(s.linkCountsFor('L2')).toBeNull();
    expect(s.linkCountsFor(null)).toBeNull();
  });
  it('ids in paths are encoded', async () => {
    const del = vi.spyOn(lib.api, 'delete').mockResolvedValue(undefined);
    await s.sharing.cut('a/b', 'c?d');
    expect(del).toHaveBeenCalledWith('/learners/a%2Fb/links/c%3Fd');
  });
});
