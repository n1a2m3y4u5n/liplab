import { API_V1, api, ApiError } from '../lib/api';
import { isNative } from '../lib/platform';

/**
 * POST the take to /learners/{id}/speaking/check?text=… and turn the answer into something the card can show.
 * Never throws: a missing session, a full scorer or a dropped connection is a state of the card, not an error.
 * Raw fetch (lib/api.ts sends JSON only); the CSRF token comes from GET /auth/session like api.ts does.
 * Native builds: the Bearer token is private to lib/api.ts, so the app shows NATIVE_PENDING until api.ts can send
 * a binary body (noted in decision 0008).
 */
export type Band = 'low' | 'mid' | 'high';
export type AbstainReason =
  | 'no_speech' | 'low_snr' | 'too_short' | 'too_long' | 'alignment' | 'mismatch' | 'unsupported_text' | 'bad_audio'
  | 'busy' | 'unavailable';
/** For a therapist view only; the learner card never shows these numbers. */
export type TherapistDetail = { raw: number; display: number; mdc95: number; calibrated: boolean; calibration: string; scale: string };

export type ScoreOutcome =
  | { kind: 'scored'; band: Band; noisy: boolean; therapist: TherapistDetail }
  | { kind: 'abstain'; reason: AbstainReason }
  | { kind: 'signed-out' }
  | { kind: 'limited' }
  /** the plan's reference scores for today are used up (after beta; the graph stays free) */
  | { kind: 'quota' }
  | { kind: 'native' };

const BAND_SET = new Set<Band>(['low', 'mid', 'high']);
const REASONS = new Set<AbstainReason>([
  'no_speech', 'low_snr', 'too_short', 'too_long', 'alignment', 'mismatch', 'unsupported_text', 'bad_audio', 'busy', 'unavailable',
]);
const UNAVAILABLE: ScoreOutcome = { kind: 'abstain', reason: 'unavailable' };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The `scorer` field of the check response → outcome. Anything unexpected is "unavailable", never a guess. */
export function parseScorer(scorer: unknown): ScoreOutcome {
  if (!isObj(scorer)) return UNAVAILABLE;
  if (scorer.status === 'abstain') {
    return REASONS.has(scorer.abstain as AbstainReason) ? { kind: 'abstain', reason: scorer.abstain as AbstainReason } : UNAVAILABLE;
  }
  if (scorer.status !== 'scored' || !BAND_SET.has(scorer.band as Band) || !isObj(scorer.therapist)) return UNAVAILABLE;
  const t = scorer.therapist;
  const raw = num(t.raw);
  const display = num(t.display);
  const mdc95 = num(t.mdc95);
  if (raw === null || display === null || mdc95 === null) return UNAVAILABLE;
  const q = isObj(scorer.quality) ? scorer.quality : {};
  return {
    kind: 'scored',
    band: scorer.band as Band,
    noisy: q.noisy === true,
    therapist: { raw, display, mdc95, calibrated: t.calibrated === true, calibration: String(t.calibration ?? ''), scale: String(t.scale ?? '') },
  };
}

let csrf: string | null = null;

async function freshCsrf(signal?: AbortSignal): Promise<string | null> {
  const s = await api.get<{ csrfToken?: string | null }>('/auth/session', { signal, retries: 1 });
  csrf = s.csrfToken ?? null;
  return csrf;
}

export type ScoreRequest = {
  learnerId: string; wav: ArrayBuffer; text: string; signal?: AbortSignal; timeoutMs?: number;
  /** the server's line is full: called with the seconds it asked us to wait before the one automatic retry */
  onWait?: (seconds: number) => void;
};

/** A busy answer that asks for at most this long is waited out once (with "잠시 기다려요 n초" on the card). */
export const MAX_AUTO_WAIT_S = 12;

/** `waitS` from the problem body (the API's queue estimate), else Retry-After; null when neither is usable. */
export function busyWaitSeconds(body: unknown, retryAfter: string | null): number | null {
  const fromBody = isObj(body) ? num(body.waitS) : null;
  const fromHeader = retryAfter !== null && /^\d+$/.test(retryAfter.trim()) ? Number(retryAfter.trim()) : null;
  const s = fromBody ?? fromHeader;
  return s !== null && s >= 0 ? Math.max(1, Math.ceil(s)) : null;
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });
}

export async function requestScore({ learnerId, wav, text, signal, timeoutMs = 12_000, onWait }: ScoreRequest): Promise<ScoreOutcome> {
  if (isNative) return { kind: 'native' };
  const url = `${API_V1}/learners/${encodeURIComponent(learnerId)}/speaking/check?${new URLSearchParams({ text })}`;
  let waited = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    const ctrl = new AbortController();
    const relay = () => ctrl.abort();
    signal?.addEventListener('abort', relay, { once: true });
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const token = csrf ?? (await freshCsrf(ctrl.signal));
      res = await fetch(url, {
        method: 'POST',
        body: wav,
        headers: { 'Content-Type': 'audio/wav', Accept: 'application/json, application/problem+json', ...(token ? { 'X-CSRF-Token': token } : {}) },
        credentials: 'include',
        cache: 'no-store',
        signal: ctrl.signal,
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return { kind: 'signed-out' };
      return UNAVAILABLE;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', relay);
    }
    const body: unknown = await res.json().catch(() => null);
    const code = isObj(body) && typeof body.code === 'string' ? body.code : '';
    if (res.ok) return isObj(body) ? (body.scorer === null ? UNAVAILABLE : parseScorer(body.scorer)) : UNAVAILABLE;
    if (res.status === 403 && code === 'CSRF_FAILED' && attempt === 0) { csrf = null; continue; }
    if (res.status === 401) return { kind: 'signed-out' };
    if (res.status === 429) return { kind: 'limited' };
    if (res.status === 403 && code === 'QUOTA_EXCEEDED') return { kind: 'quota' };
    if (res.status === 503) {
      // The scoring line is full. If the server says the wait is short, wait it out once (the card shows the
      // seconds) instead of asking the learner to read the sentence again.
      const wait = code === 'SCORER_BUSY' ? busyWaitSeconds(body, res.headers.get('retry-after')) : null;
      if (!waited && wait !== null && wait <= MAX_AUTO_WAIT_S) {
        waited = true;
        onWait?.(wait);
        await pause(wait * 1000, signal);
        if (signal?.aborted) return { kind: 'abstain', reason: 'busy' };
        continue;
      }
      return { kind: 'abstain', reason: 'busy' };
    }
    if (res.status === 422 && code === 'INVALID_AUDIO') return { kind: 'abstain', reason: 'bad_audio' };
    if (res.status === 404) return { kind: 'signed-out' }; // learner not on this account any more
    return UNAVAILABLE;
  }
  return UNAVAILABLE;
}
