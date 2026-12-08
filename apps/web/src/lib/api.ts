/**
 * Typed fetch wrapper for the LIPLAB API (apps/api, everything under /api/v1, errors as RFC 9457 problem+json).
 *
 * Auth follows the API exactly (05-architecture §6.1–6.2, apps/api/tests/test_csrf.py):
 * - web: the session lives in an HttpOnly cookie (`credentials: 'include'`); every state-changing request carries
 *   `X-CSRF-Token` (from login/sign-up, or re-issued by GET /auth/session after a reload) and a JSON body.
 * - native (Capacitor): no cookies; the same token goes in `Authorization: Bearer` and CSRF does not apply.
 * Retries: only network errors, 429, 502, 503, 504, with exponential backoff + jitter, honouring Retry-After.
 * Nothing here logs: no tokens, emails or passwords ever reach the console.
 */
import { API_BASE, isNative } from './platform';

export const API_V1 = `${API_BASE.replace(/\/+$/, '')}/v1`;
export const TIMEOUT_MS = 15_000;
export const RETRIES = 3; // after the first try
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;
/** A longer Retry-After isn't waited out here; the error goes to the caller (the sync outbox schedules it). */
const MAX_RETRY_AFTER_S = 30;

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type FieldError = { loc: (string | number)[]; type: string };

/** `status` 0 = the request never got an HTTP answer (`code` NETWORK, TIMEOUT or ABORTED). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | null;
  readonly errors: FieldError[];
  readonly requestId: string | null;
  constructor(status: number, code: string, extra: { retryAfter?: number | null; errors?: FieldError[]; requestId?: string | null } = {}) {
    super(`${status || 'network'} ${code}`); // never the body: it could echo what the user typed
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = extra.retryAfter ?? null;
    this.errors = extra.errors ?? [];
    this.requestId = extra.requestId ?? null;
  }
}

// Same mapping as apps/api errors.py STATUS_CODES, for bodies that aren't problem+json (proxies, gateways).
const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 405: 'METHOD_NOT_ALLOWED', 409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE', 415: 'UNSUPPORTED_MEDIA', 422: 'VALIDATION_FAILED', 429: 'RATE_LIMITED', 500: 'INTERNAL',
  502: 'BAD_GATEWAY', 503: 'SCORER_BUSY', 504: 'GATEWAY_TIMEOUT',
};

// ── credentials (memory only; auth.ts decides where a native token is kept) ──────────────────
let csrfToken: string | null = null;
let bearerToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export const credentials = {
  setCsrf(token: string | null) {
    csrfToken = token;
  },
  setBearer(token: string | null) {
    bearerToken = token;
  },
  hasBearer: () => bearerToken !== null,
  clear() {
    csrfToken = null;
    bearerToken = null;
  },
};

/** Called when an authenticated request answers 401 (session expired or revoked elsewhere). */
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  onUnauthorized = fn;
}

export type RequestOptions = {
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Max retries after the first try (default 3). */
  retries?: number;
  /** false: the request must not run twice (sign-up), so only 429/503 — never processed — are retried. */
  idempotent?: boolean;
  /** Sign-up, login, restore: no session yet, so no CSRF token, and a 401 there doesn't mean "signed out". */
  anonymous?: boolean;
};

const SAFE = new Set<Method>(['GET']);

function url(path: string, query?: RequestOptions['query']): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) qs.set(k, String(v));
  const s = qs.toString();
  return `${API_V1}${path}${s ? `?${s}` : ''}`;
}

/** Retry-After: delta-seconds or an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v);
  const at = Date.parse(v);
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - now) / 1000));
}

/** Equal-jitter exponential backoff; null = Retry-After is too long to wait inside one call. */
export function backoffDelay(attempt: number, retryAfter: number | null, random: () => number = Math.random): number | null {
  const exp = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  const jittered = exp / 2 + random() * (exp / 2);
  if (retryAfter === null) return jittered;
  if (retryAfter > MAX_RETRY_AFTER_S) return null;
  return Math.max(jittered, retryAfter * 1000);
}

function retryable(e: ApiError, idempotent: boolean): boolean {
  if (e.status === 429 || e.status === 503) return true; // shed before any work was done
  if (!idempotent) return false;
  if (e.status === 0) return e.code === 'NETWORK' || e.code === 'TIMEOUT';
  return e.status === 502 || e.status === 504;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ApiError(0, 'ABORTED'));
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    const stop = () => {
      clearTimeout(t);
      reject(new ApiError(0, 'ABORTED'));
    };
    signal?.addEventListener('abort', stop, { once: true });
  });
}

async function readBody(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined;
  const type = res.headers.get('content-type') ?? '';
  if (!/json/i.test(type)) {
    await res.text().catch(() => '');
    return undefined;
  }
  return res.json();
}

async function loadCsrf(signal?: AbortSignal): Promise<void> {
  // GET /auth/session re-issues the token for the cookie session (it is never stored outside memory).
  const s = await once<{ csrfToken?: string | null }>('GET', '/auth/session', { signal });
  csrfToken = s.csrfToken ?? null;
}

async function once<T>(method: Method, path: string, opts: RequestOptions): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json, application/problem+json' };
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  if (isNative) {
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
  } else if (!SAFE.has(method) && !opts.anonymous) {
    if (!csrfToken) await loadCsrf(opts.signal);
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  }

  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, opts.timeoutMs ?? TIMEOUT_MS);
  const relay = () => ctrl.abort();
  if (opts.signal?.aborted) ctrl.abort();
  opts.signal?.addEventListener('abort', relay, { once: true });

  try {
    let res: Response;
    try {
      res = await fetch(url(path, opts.query), {
        method,
        headers,
        body,
        credentials: isNative ? 'omit' : 'include',
        cache: 'no-store',
        signal: ctrl.signal,
      });
    } catch {
      throw new ApiError(0, opts.signal?.aborted ? 'ABORTED' : timedOut ? 'TIMEOUT' : 'NETWORK');
    }
    let data: unknown;
    try {
      data = await readBody(res);
    } catch {
      if (opts.signal?.aborted) throw new ApiError(0, 'ABORTED');
      if (timedOut) throw new ApiError(0, 'TIMEOUT');
      if (res.ok) throw new ApiError(res.status, 'BAD_RESPONSE');
      data = undefined;
    }
    if (res.ok) return data as T;

    const problem = (data && typeof data === 'object' ? data : {}) as { code?: unknown; errors?: unknown; request_id?: unknown };
    const code = typeof problem.code === 'string' ? problem.code : (STATUS_CODES[res.status] ?? 'HTTP_ERROR');
    const errors = Array.isArray(problem.errors) ? (problem.errors as FieldError[]) : [];
    const err = new ApiError(res.status, code, {
      retryAfter: parseRetryAfter(res.headers.get('retry-after')),
      errors,
      requestId: typeof problem.request_id === 'string' ? problem.request_id : res.headers.get('x-request-id'),
    });
    if (res.status === 401 && !opts.anonymous) onUnauthorized?.();
    throw err;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', relay);
  }
}

export async function request<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<T> {
  const retries = opts.retries ?? RETRIES;
  const idempotent = opts.idempotent ?? true;
  let csrfRefreshed = false;
  for (let attempt = 0; ; attempt++) {
    try {
      return await once<T>(method, path, opts);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      // A stale CSRF token (new tab, server restart): fetch a fresh one once and resend. The request was refused
      // before any work, so this is safe even for non-idempotent calls.
      if (e.status === 403 && e.code === 'CSRF_FAILED' && !isNative && !opts.anonymous && !csrfRefreshed) {
        csrfRefreshed = true;
        csrfToken = null;
        attempt--;
        continue;
      }
      if (attempt >= retries || !retryable(e, idempotent)) throw e;
      const delay = backoffDelay(attempt, e.retryAfter);
      if (delay === null) throw e;
      await sleep(delay, opts.signal);
    }
  }
}

export const api = {
  get: <T>(path: string, opts?: Omit<RequestOptions, 'body'>) => request<T>('GET', path, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PATCH', path, { ...opts, body }),
  delete: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('DELETE', path, { ...opts, body }),
};
