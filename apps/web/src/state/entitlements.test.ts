import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import keysPy from '../../../api/src/liplab_api/modules/entitlements/keys.py?raw';
import type { EntitlementsSnapshot } from './entitlements';

type Mod = typeof import('./entitlements');
let m: Mod;
let storage: Map<string, string>;

const pyTuple = (name: string): string[] => {
  const body = new RegExp(`${name}: Final = \\(([\\s\\S]*?)\\)\\n`).exec(keysPy)?.[1] ?? '';
  return [...body.matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
};

/** A paid-plan answer after the beta: basic limits, most features locked. */
const basic = (over: Partial<EntitlementsSnapshot> = {}): EntitlementsSnapshot => ({
  betaAllFree: false,
  plans: ['basic'],
  sources: [],
  entitlements: {
    'practice.free_choice': { unlocked: false, limit: null },
    'report.pdf': { unlocked: false, limit: null },
    'practice.daily_sessions': { unlocked: true, limit: 1 },
    'listening.voices': { unlocked: true, limit: 4 },
  },
  alwaysFree: [],
  cacheSeconds: 60,
  ...over,
});

beforeEach(async () => {
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  });
  vi.resetModules();
  m = await import('./entitlements');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('mirrors the API', () => {
  it('always-free and entitlement key lists equal apps/api keys.py', () => {
    expect([...m.ALWAYS_FREE]).toEqual(pyTuple('ALWAYS_FREE'));
    expect([...m.ENTITLEMENT_KEYS].sort()).toEqual([...pyTuple('BOOL_KEYS'), ...pyTuple('LIMIT_KEYS')].sort());
  });
});

describe('defaults are open', () => {
  it.each([
    ['signed out', { signedIn: false, online: true, snapshot: basic() }],
    ['offline', { signedIn: true, online: false, snapshot: basic() }],
    ['not loaded yet / request failed', { signedIn: true, online: true, snapshot: null }],
    ['beta', { signedIn: true, online: true, snapshot: basic({ betaAllFree: true }) }],
  ])('%s → everything open, no limits', (_name, ctx) => {
    const e = m.resolveEntitlements(ctx);
    expect(e.source).toBe('open');
    expect(e.can('practice.free_choice')).toBe(true);
    expect(e.can('report.pdf')).toBe(true);
    expect(e.limit('practice.daily_sessions')).toBeNull();
  });

  it('a signed-in account after the beta gets its plan', () => {
    const e = m.resolveEntitlements({ signedIn: true, online: true, snapshot: basic() });
    expect(e.source).toBe('server');
    expect(e.beta).toBe(false);
    expect(e.can('practice.free_choice')).toBe(false);
    expect(e.limit('practice.daily_sessions')).toBe(1);
    expect(e.can('lipread.units')).toBe(true); // unknown to the snapshot → open, the server decides
  });
});

describe('always-free never blocks', () => {
  it('cards, together, the sound check, privacy … are open even on a locked plan', () => {
    const locked = basic({ entitlements: Object.fromEntries([...m.ALWAYS_FREE, ...m.CLIENT_ALWAYS_FREE].map((k) => [k, { unlocked: false, limit: 0 }])) });
    const e = m.resolveEntitlements({ signedIn: true, online: true, snapshot: locked });
    for (const k of [...m.ALWAYS_FREE, ...m.CLIENT_ALWAYS_FREE]) expect(e.can(k), k).toBe(true);
    expect(m.isAlwaysFree('cards.request') && m.isAlwaysFree('cards.together') && m.isAlwaysFree('privacy.export')).toBe(true);
    expect(m.isAlwaysFree('report.pdf')).toBe(false);
  });

  it('knows the always-free routes', () => {
    for (const p of ['/cards', '/cards/together', '/cards/show/abc', '/t/tok123', '/check/0', '/me/privacy', '/me/settings']) {
      expect(m.isAlwaysFreePath(p), p).toBe(true);
    }
    for (const p of ['/', '/practice', '/records/report', '/cardsx', '/me', '/me/plan']) expect(m.isAlwaysFreePath(p), p).toBe(false);
  });
});

describe('loading', () => {
  it('fetches once per cache window, only when signed in, and fails open', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(basic({ cacheSeconds: 60 })), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetch);
    await m.loadEntitlements();
    expect(fetch).not.toHaveBeenCalled(); // signed out: nothing to ask
    storage.set('liplab.auth.v1', JSON.stringify({ signedIn: true, learnerId: 'L' }));
    vi.resetModules();
    m = await import('./entitlements');
    await m.loadEntitlements();
    await m.loadEntitlements();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe('/api/v1/me/entitlements');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    await m.loadEntitlements(true); // a failed refresh drops the plan → open, never locked
    expect(m.resolveEntitlements({ signedIn: true, online: true, snapshot: null }).can('report.pdf')).toBe(true);
  });
});
