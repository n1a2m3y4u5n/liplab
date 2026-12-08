import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from './api';

type Api = typeof import('./api');
let m: Api;
const calls: { url: string; init: RequestInit }[] = [];
let replies: ((url: string, init: RequestInit) => Promise<Response>)[] = [];

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': status < 300 ? 'application/json' : 'application/problem+json', ...headers } });
const problem = (status: number, code: string, headers: Record<string, string> = {}, extra: object = {}) =>
  json(status, { type: `/problems/${code}`, status, code, detail: '…', request_id: 'r1', ...extra }, headers);
const reply = (...rs: (Response | Error | 'hang')[]) => {
  replies = rs.map((r) => (_u: string, init: RequestInit) => {
    if (r === 'hang') {
      return new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    }
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
  });
};
const header = (i: number, name: string) => new Headers(calls[i]!.init.headers).get(name);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
  calls.length = 0;
  replies = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = replies.shift();
    if (!next) throw new Error(`unexpected fetch ${init.method} ${url}`);
    return next(url, init);
  });
  vi.resetModules();
  m = await import('./api');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Settles a request while letting fake timers run; returns the value or the thrown error. */
async function settle<T>(p: Promise<T>, ms = 120_000): Promise<T | ApiError> {
  const out = p.then((v) => v, (e: unknown) => e as ApiError);
  await vi.advanceTimersByTimeAsync(ms);
  return out;
}

describe('request basics', () => {
  it('GETs JSON under /api/v1 with the session cookie and no CSRF header', async () => {
    reply(json(200, { ok: 1 }));
    await expect(settle(m.api.get('/learners', { query: { limit: 5, after: null } }))).resolves.toEqual({ ok: 1 });
    expect(calls[0]!.url).toBe('/api/v1/learners?limit=5');
    expect(calls[0]!.init.credentials).toBe('include');
    expect(header(0, 'X-CSRF-Token')).toBeNull();
    expect(header(0, 'Authorization')).toBeNull();
  });

  it('turns problem+json into a typed ApiError with field paths', async () => {
    reply(problem(422, 'VALIDATION_FAILED', {}, { errors: [{ loc: ['body', 'sessions', 0, 'id'], type: 'string_pattern_mismatch' }] }));
    const e = await settle(m.api.post('/x', { a: 1 }, { anonymous: true }));
    expect(e).toBeInstanceOf(m.ApiError);
    expect(e).toMatchObject({ status: 422, code: 'VALIDATION_FAILED', requestId: 'r1', errors: [{ loc: ['body', 'sessions', 0, 'id'] }] });
    expect(calls).toHaveLength(1); // 4xx is never retried
  });

  it('never puts response bodies (or what the user typed) into the error message', async () => {
    reply(json(400, { code: 'BAD_REQUEST', detail: 'someone@example.com' }));
    const e = (await settle(m.api.post('/auth/login', { email: 'someone@example.com', password: 'pw' }, { anonymous: true }))) as Error;
    expect(e.message).not.toMatch(/example\.com|pw/);
  });

  it('maps a non-JSON gateway error by status', async () => {
    reply(new Response('Bad gateway', { status: 404, headers: { 'content-type': 'text/html' } }));
    await expect(settle(m.api.get('/x'))).resolves.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('CSRF (web cookie session)', () => {
  it('fetches the token from /auth/session before the first state-changing request, then reuses it', async () => {
    reply(json(200, { user: {}, csrfToken: 'tok-1' }), json(200, { ok: true }), json(200, { ok: true }));
    await settle(m.api.post('/learners/l1/practice-log', { sessions: [] }));
    await settle(m.api.delete('/auth/sessions/s1'));
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      'GET /api/v1/auth/session', 'POST /api/v1/learners/l1/practice-log', 'DELETE /api/v1/auth/sessions/s1',
    ]);
    expect(header(1, 'X-CSRF-Token')).toBe('tok-1');
    expect(header(1, 'Content-Type')).toBe('application/json'); // a non-simple type, as the API requires
    expect(header(2, 'X-CSRF-Token')).toBe('tok-1');
  });

  it('uses the token handed over at login and sends none on anonymous calls', async () => {
    m.credentials.setCsrf('from-login');
    reply(json(200, {}), json(201, {}));
    await settle(m.api.post('/consents', { kind: 'terms' }));
    await settle(m.api.post('/auth/signup', { email: 'x' }, { anonymous: true, idempotent: false }));
    expect(header(0, 'X-CSRF-Token')).toBe('from-login');
    expect(header(1, 'X-CSRF-Token')).toBeNull();
  });

  it('refreshes a stale token once on CSRF_FAILED and resends', async () => {
    m.credentials.setCsrf('stale');
    reply(problem(403, 'CSRF_FAILED', {}, { reason: 'token' }), json(200, { csrfToken: 'fresh' }), json(200, { done: 1 }));
    await expect(settle(m.api.post('/x', {}))).resolves.toEqual({ done: 1 });
    expect(header(0, 'X-CSRF-Token')).toBe('stale');
    expect(header(2, 'X-CSRF-Token')).toBe('fresh');
  });

  it('gives up after one refresh', async () => {
    m.credentials.setCsrf('stale');
    reply(problem(403, 'CSRF_FAILED'), json(200, { csrfToken: 'fresh' }), problem(403, 'CSRF_FAILED'));
    await expect(settle(m.api.post('/x', {}))).resolves.toMatchObject({ status: 403, code: 'CSRF_FAILED' });
    expect(calls).toHaveLength(3);
  });
});

describe('retries', () => {
  it('retries network errors with exponential backoff + jitter, then succeeds', async () => {
    reply(new TypeError('Failed to fetch'), new TypeError('Failed to fetch'), json(200, { ok: 1 }));
    const p = m.api.get('/x');
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(249); // attempt 0: 500 ms → equal jitter [250, 500), random() = 0 → 250
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(500); // attempt 1: 1000 ms → 500
    expect(calls).toHaveLength(3);
    await expect(p).resolves.toEqual({ ok: 1 });
  });

  it('retries 502/503/504 and stops after 3 retries', async () => {
    reply(problem(502, 'BAD_GATEWAY'), problem(503, 'SCORER_BUSY'), problem(504, 'GATEWAY_TIMEOUT'), problem(503, 'SCORER_BUSY'));
    await expect(settle(m.api.get('/x'))).resolves.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(4);
  });

  it('honours Retry-After on 429', async () => {
    reply(problem(429, 'RATE_LIMITED', { 'Retry-After': '3' }), json(200, { ok: 1 }));
    const p = m.api.get('/x');
    await vi.advanceTimersByTimeAsync(2_999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    await expect(p).resolves.toEqual({ ok: 1 });
  });

  it('hands a long Retry-After back instead of waiting', async () => {
    reply(problem(429, 'RATE_LIMITED', { 'Retry-After': '600' }));
    await expect(settle(m.api.get('/x'), 0)).resolves.toMatchObject({ status: 429, retryAfter: 600 });
    expect(calls).toHaveLength(1);
  });

  it.each([400, 401, 403, 404, 409, 413, 422, 500])('never retries %i', async (status) => {
    reply(problem(status, 'X'));
    await settle(m.api.get('/x'));
    expect(calls).toHaveLength(1);
  });

  it('a non-idempotent call is retried only when the server certainly did nothing (429/503)', async () => {
    reply(new TypeError('Failed to fetch'));
    await expect(settle(m.api.post('/auth/signup', {}, { anonymous: true, idempotent: false }))).resolves.toMatchObject({ code: 'NETWORK' });
    expect(calls).toHaveLength(1);
    calls.length = 0;
    reply(problem(429, 'RATE_LIMITED', { 'Retry-After': '1' }), json(201, { ok: 1 }));
    await expect(settle(m.api.post('/auth/signup', {}, { anonymous: true, idempotent: false }))).resolves.toEqual({ ok: 1 });
    expect(calls).toHaveLength(2);
  });
});

describe('timeouts and aborts', () => {
  it('aborts after 15 s as TIMEOUT (and retries it like a network error)', async () => {
    reply('hang');
    const p = settle(m.api.get('/x', { retries: 0 }), 15_000);
    await expect(p).resolves.toMatchObject({ status: 0, code: 'TIMEOUT' });
    expect((calls[0]!.init.signal as AbortSignal).aborted).toBe(true);
    calls.length = 0;
    reply('hang', json(200, { ok: 1 }));
    await expect(settle(m.api.get('/x'), 16_000)).resolves.toEqual({ ok: 1 });
    expect(calls).toHaveLength(2);
  });

  it('a caller abort is ABORTED and never retried', async () => {
    reply('hang');
    const ctrl = new AbortController();
    const p = settle(m.api.get('/x', { signal: ctrl.signal }), 0);
    ctrl.abort();
    await expect(p).resolves.toMatchObject({ code: 'ABORTED' });
    expect(calls).toHaveLength(1);
  });
});

describe('auth signals', () => {
  it('reports a 401 on an authenticated call, not on login', async () => {
    const out = vi.fn();
    m.setUnauthorizedHandler(out);
    reply(problem(401, 'INVALID_CREDENTIALS'), problem(401, 'UNAUTHENTICATED'));
    await settle(m.api.post('/auth/login', {}, { anonymous: true }));
    expect(out).not.toHaveBeenCalled();
    await settle(m.api.get('/learners'));
    expect(out).toHaveBeenCalledTimes(1);
  });

  it('native apps send the Bearer token, no cookies and no CSRF', async () => {
    vi.doMock('./platform', () => ({ API_BASE: 'https://api.example.test/api', isNative: true, platform: 'android' }));
    vi.resetModules();
    const native = await import('./api');
    native.credentials.setBearer('bearer-1');
    reply(json(200, { ok: 1 }));
    await settle(native.api.post('/learners/l1/practice-log', { sessions: [] }));
    expect(calls[0]!.url).toBe('https://api.example.test/api/v1/learners/l1/practice-log');
    expect(header(0, 'Authorization')).toBe('Bearer bearer-1');
    expect(header(0, 'X-CSRF-Token')).toBeNull();
    expect(calls[0]!.init.credentials).toBe('omit');
    vi.doUnmock('./platform');
  });
});

describe('helpers', () => {
  it('parses Retry-After seconds and dates', () => {
    expect(m.parseRetryAfter('7')).toBe(7);
    expect(m.parseRetryAfter(new Date(10_000 + 5_000).toUTCString(), 10_000)).toBe(5);
    expect(m.parseRetryAfter('soon')).toBeNull();
  });
  it('caps backoff and refuses to sleep through long Retry-After', () => {
    expect(m.backoffDelay(0, null, () => 1)).toBe(500);
    expect(m.backoffDelay(10, null, () => 1)).toBe(8_000);
    expect(m.backoffDelay(0, 4, () => 0)).toBe(4_000);
    expect(m.backoffDelay(0, 31, () => 0)).toBeNull();
  });
});
