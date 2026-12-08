import { useSyncExternalStore } from 'react';
import { api, ApiError, type FieldError } from '../lib/api';
import { authActions, authStore } from './auth';
import { practiceLog, SYNC_KEY, type Effort, type SessionLog, type TrialLog, type LogVoice } from './practice';
import { createStore } from './store';

/**
 * Practice-log sync (decision 0006). The device log (practice.ts) stays the source of truth for every screen; this
 * outbox backs it up to POST /learners/{id}/practice-log when someone is signed in and online, and `restore()` brings
 * a signed-in learner's log back onto a new device. The server stores raw trials append-only and recomputes
 * mastery itself; it never receives anything the device derived.
 *
 * - Idempotent: the server answers created / duplicate / conflict per session id. created + duplicate = synced.
 *   conflict = the server already holds a different session under that id: the local copy stays as it is and the
 *   id is recorded in `conflicts` (no data loss, never resent, no loop).
 * - A session waits until it is settled (effort rated, or SETTLE_MS after it ended) so a rating given on the Done
 *   screen goes up with it instead of turning into a conflict.
 * - Sessions the server would refuse (checked here with the same rules) are kept locally and listed in `rejected`.
 * - Bookkeeping lives under its own localStorage key, per learner; practice.ts is never modified except to merge
 *   restored sessions in.
 * - Owners (docs/security/review-2026-12-09.md H1): every session carries the learner it belongs to (practice.ts tags it
 *   when it is recorded, restore tags what it brings). The outbox sends a learner only that learner's sessions; records
 *   made without an account go up only after the person says so (`adoptDeviceSessions`), asked once per session.
 */
export const BATCH_MAX = 20;
export const BATCH_MAX_BYTES = 768 * 1024; // server cap 2 MiB
export const SETTLE_MS = 10 * 60_000;
const DEBOUNCE_MS = 1_500;
const BACKOFF_BASE_MS = 5_000;
const BACKOFF_MAX_MS = 15 * 60_000;
const FUTURE_RETRY_MS = 10 * 60_000;
const PAGE = 100;

// Server rules (apps/api modules/practice) — mirrored so a bad session never blocks a batch.
const MAX_TRIALS = 200;
const MAX_MS = 600_000;
const MAX_DURATION_MS = 3 * 3_600_000;
const FUTURE_SKEW_MS = 5 * 60_000;
const MAX_AGE_MS = 400 * 86_400_000;
const AT_SLACK_MS = 60_000;
const SNR_LO = -10;
const SNR_HI = 25;
const VOICES: readonly LogVoice[] = ['f1', 'm1', 'f2', 'm2', 'm3', 'synth'];
const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const UNIT = /^[a-z0-9:-]{1,32}$/;
const SYLLABLES = /^[가-힣]{1,4}$/;

type LearnerSync = { synced: string[]; conflicts: string[]; rejected: string[]; cursor: string | null; lastSyncAt: number | null };
type SyncDoc = { learners: Record<string, LearnerSync> };
export const syncStore = createStore<SyncDoc>(SYNC_KEY, { learners: {} });

const EMPTY: LearnerSync = { synced: [], conflicts: [], rejected: [], cursor: null, lastSyncAt: null };
export const learnerSync = (learnerId: string): LearnerSync => syncStore.get().learners[learnerId] ?? EMPTY;

function updateLearner(learnerId: string, fn: (s: LearnerSync) => Partial<LearnerSync>): void {
  syncStore.set((doc) => {
    const cur = doc.learners[learnerId] ?? EMPTY;
    return { learners: { ...doc.learners, [learnerId]: { ...cur, ...fn(cur) } } };
  });
}
const addIds = (list: string[], ids: Iterable<string>) => [...new Set([...list, ...ids])];

// ── runtime status (memory; for a "백업됨 · 3개 대기" line in Me/Records) ─────────────────────────
export type SyncState = 'idle' | 'syncing' | 'waiting' | 'offline' | 'signed-out';
export type SyncStatus = { state: SyncState; pending: number; nextAttemptAt: number | null; lastError: string | null };
let status: SyncStatus = { state: 'signed-out', pending: 0, nextAttemptAt: null, lastError: null };
const statusSubs = new Set<() => void>();
function setStatus(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch };
  statusSubs.forEach((f) => f());
}
export const getSyncStatus = (): SyncStatus => status;
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (f) => {
      statusSubs.add(f);
      return () => statusSubs.delete(f);
    },
    () => status,
    () => status,
  );
}

// ── wire format + the server's rules ───────────────────────────────────────────────────────────
type WireTrial = Omit<TrialLog, 'snr'> & { snr?: number | null };
type WireSession = Omit<SessionLog, 'trials'> & { trials: WireTrial[] };

/** Exactly the fields the API accepts. A reaction time over 10 minutes is capped (it isn't one), nothing else changes. */
export function toWire(s: SessionLog): WireSession {
  return {
    id: s.id, unit: s.unit, title: s.title, focus: s.focus, startedAt: s.startedAt, endedAt: s.endedAt, effort: s.effort,
    trials: s.trials.map((t) => ({
      at: t.at, contrast: t.contrast, options: [...t.options], answer: t.answer, picked: t.picked, correct: t.correct,
      retest: t.retest, hinted: t.hinted, ms: Math.min(MAX_MS, Math.max(0, Math.round(t.ms))), voice: t.voice,
      ...(typeof t.snr === 'number' ? { snr: t.snr } : {}),
    })),
  };
}

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';

/** 'ok', 'later' (looks like it's from the future: clock skew, try again later) or 'invalid' (never accepted). */
export function checkSession(s: SessionLog, now: number): 'ok' | 'later' | 'invalid' {
  const len = (x: unknown, lo: number, hi: number) => typeof x === 'string' && x.trim().length >= lo && x.trim().length <= hi;
  if (!SESSION_ID.test(s.id) || typeof s.unit !== 'string' || !UNIT.test(s.unit.trim())) return 'invalid';
  if (!len(s.title, 1, 120) || !len(s.focus, 0, 40)) return 'invalid';
  if (!isInt(s.startedAt) || !isInt(s.endedAt) || s.startedAt < 0) return 'invalid';
  if (s.endedAt < s.startedAt || s.endedAt - s.startedAt > MAX_DURATION_MS || s.startedAt < now - MAX_AGE_MS) return 'invalid';
  if (s.effort !== null && !(isInt(s.effort) && s.effort >= 1 && s.effort <= 5)) return 'invalid';
  if (!Array.isArray(s.trials) || s.trials.length < 1 || s.trials.length > MAX_TRIALS) return 'invalid';
  for (const t of s.trials) {
    const opts = t.options;
    if (!Array.isArray(opts) || opts.length < 2 || opts.length > 4 || new Set(opts).size !== opts.length) return 'invalid';
    if (!opts.every((o) => typeof o === 'string' && SYLLABLES.test(o))) return 'invalid';
    if (!opts.includes(t.answer) || !opts.includes(t.picked) || t.correct !== (t.picked === t.answer)) return 'invalid';
    if (!len(t.contrast, 1, 40) || !isBool(t.retest) || !isBool(t.hinted) || !VOICES.includes(t.voice)) return 'invalid';
    if (typeof t.ms !== 'number' || !Number.isFinite(t.ms)) return 'invalid';
    if (t.snr !== undefined && !(typeof t.snr === 'number' && Number.isFinite(t.snr) && t.snr >= SNR_LO && t.snr <= SNR_HI)) return 'invalid';
    if (!isInt(t.at) || t.at < s.startedAt - AT_SLACK_MS || t.at > s.endedAt + AT_SLACK_MS) return 'invalid';
  }
  if (s.endedAt > now + FUTURE_SKEW_MS) return 'later';
  return 'ok';
}

/** Server item → SessionLog (quiet trials carry `snr: null` on the wire; locally they have no `snr`). */
export function fromWire(x: unknown): SessionLog | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Record<string, unknown>;
  if (typeof s.id !== 'string' || typeof s.unit !== 'string' || typeof s.title !== 'string' || typeof s.focus !== 'string') return null;
  if (!isInt(s.startedAt) || !isInt(s.endedAt) || !Array.isArray(s.trials)) return null;
  const effort = isInt(s.effort) && s.effort >= 1 && s.effort <= 5 ? (s.effort as Effort) : null;
  const trials: TrialLog[] = [];
  for (const raw of s.trials as unknown[]) {
    const t = (raw ?? {}) as Record<string, unknown>;
    if (!isInt(t.at) || typeof t.contrast !== 'string' || !Array.isArray(t.options) || typeof t.answer !== 'string' || typeof t.picked !== 'string') return null;
    if (!isBool(t.correct) || !isBool(t.retest) || !isBool(t.hinted) || !isInt(t.ms) || !VOICES.includes(t.voice as LogVoice)) return null;
    trials.push({
      at: t.at, contrast: t.contrast, options: (t.options as unknown[]).map(String), answer: t.answer, picked: t.picked,
      correct: t.correct, retest: t.retest, hinted: t.hinted, ms: t.ms, voice: t.voice as LogVoice,
      ...(typeof t.snr === 'number' ? { snr: t.snr } : {}),
    });
  }
  return { id: s.id, unit: s.unit, title: s.title, focus: s.focus, startedAt: s.startedAt, endedAt: s.endedAt, effort, trials };
}

const sameSession = (a: SessionLog, b: SessionLog) => JSON.stringify(toWire(a)) === JSON.stringify(toWire(b));
const settled = (s: SessionLog, now: number) => s.effort !== null || now - s.endedAt >= SETTLE_MS;

// ── outbox ─────────────────────────────────────────────────────────────────────────────────────
type UploadOut = { results: { id: string; status: 'created' | 'duplicate' | 'conflict' }[] };
export type FlushResult = { sent: number; created: number; duplicate: number; conflict: number; rejected: number; stoppedBy: string | null };

let inflight: Promise<FlushResult> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let timerAt = 0;
let failures = 0;
let notBefore = 0;
let lastFailureNetwork = false;
const deferred = new Map<string, number>(); // id → not before (looked like it came from the future)

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const target = () => {
  const { signedIn, learnerId } = authStore.get();
  return signedIn && learnerId ? learnerId : null;
};

/** This learner's sessions still to send, oldest first, and when the next unsettled one becomes ready. */
function collect(learnerId: string, now: number): { ready: SessionLog[]; wakeAt: number | null; invalid: string[] } {
  const st = learnerSync(learnerId);
  const done = new Set([...st.synced, ...st.conflicts, ...st.rejected]);
  const ready: SessionLog[] = [];
  const invalid: string[] = [];
  let wakeAt: number | null = null;
  const later = (t: number) => {
    wakeAt = wakeAt === null ? t : Math.min(wakeAt, t);
  };
  for (const s of practiceLog.get().sessions) {
    if (s.learnerId !== learnerId || done.has(s.id)) continue; // never another learner's, never one without an owner
    const until = deferred.get(s.id);
    if (until && until > now) {
      later(until);
      continue;
    }
    if (!settled(s, now)) {
      later(s.endedAt + SETTLE_MS);
      continue;
    }
    const verdict = checkSession(s, now);
    if (verdict === 'invalid') invalid.push(s.id);
    else if (verdict === 'later') {
      deferred.set(s.id, now + FUTURE_RETRY_MS);
      later(now + FUTURE_RETRY_MS);
    } else ready.push(s);
  }
  ready.sort((a, b) => a.endedAt - b.endedAt);
  return { ready, wakeAt, invalid };
}

function takeBatch(ready: SessionLog[]): SessionLog[] {
  const enc = new TextEncoder();
  const out: SessionLog[] = [];
  let bytes = 16;
  for (const s of ready) {
    const size = enc.encode(JSON.stringify(toWire(s))).length + 1;
    if (out.length && (out.length >= BATCH_MAX || bytes + size > BATCH_MAX_BYTES)) break;
    out.push(s);
    bytes += size;
  }
  return out;
}

/** Session indices a 422 points at: loc = ['body', 'sessions', i, …]. */
function failedIndices(errors: FieldError[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const e of errors) {
    const [where, list, i] = e.loc ?? [];
    if (where === 'body' && list === 'sessions' && typeof i === 'number') out.set(i, [...(out.get(i) ?? []), e.type]);
  }
  return out;
}

function schedule(ms: number): void {
  if (typeof setTimeout === 'undefined') return;
  const at = Math.max(Date.now() + ms, notBefore);
  if (timer && timerAt <= at) return;
  if (timer) clearTimeout(timer);
  timerAt = at;
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, Math.max(0, at - Date.now()));
}

function backoff(e: unknown): void {
  failures += 1;
  const exp = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (failures - 1));
  let delay = exp / 2 + Math.random() * (exp / 2);
  const retryAfter = e instanceof ApiError ? e.retryAfter : null;
  if (retryAfter !== null) delay = Math.max(delay, retryAfter * 1000);
  lastFailureNetwork = e instanceof ApiError && e.status === 0;
  notBefore = Date.now() + delay;
  setStatus({ state: 'waiting', nextAttemptAt: notBefore, lastError: e instanceof ApiError ? e.code : 'UNKNOWN' });
  schedule(delay);
}

/** Send everything that's ready, in batches of ≤ 20. Safe to call any time; concurrent calls share one run. */
export function flush(): Promise<FlushResult> {
  inflight ??= run().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function run(): Promise<FlushResult> {
  const r: FlushResult = { sent: 0, created: 0, duplicate: 0, conflict: 0, rejected: 0, stoppedBy: null };
  const learnerId = target();
  if (!learnerId) {
    setStatus({ state: 'signed-out', pending: 0, nextAttemptAt: null });
    return { ...r, stoppedBy: 'signed-out' };
  }
  if (!online()) {
    setStatus({ state: 'offline' });
    return { ...r, stoppedBy: 'offline' };
  }
  if (Date.now() < notBefore) {
    schedule(0);
    return { ...r, stoppedBy: 'backoff' };
  }
  setStatus({ state: 'syncing' });
  for (;;) {
    const { ready, wakeAt, invalid } = collect(learnerId, Date.now());
    if (invalid.length) {
      updateLearner(learnerId, (s) => ({ rejected: addIds(s.rejected, invalid) }));
      r.rejected += invalid.length;
    }
    if (!ready.length) {
      if (wakeAt !== null) schedule(wakeAt - Date.now());
      setStatus({ state: 'idle', pending: 0, nextAttemptAt: wakeAt, lastError: null });
      return r;
    }
    if (target() !== learnerId) return { ...r, stoppedBy: 'signed-out' };
    const batch = takeBatch(ready);
    setStatus({ pending: ready.length });
    try {
      const out = await api.post<UploadOut>(`/learners/${encodeURIComponent(learnerId)}/practice-log`, { sessions: batch.map(toWire) });
      const ok = out.results.filter((x) => x.status !== 'conflict').map((x) => x.id);
      const conflicts = out.results.filter((x) => x.status === 'conflict').map((x) => x.id);
      const answered = new Set(out.results.map((x) => x.id));
      updateLearner(learnerId, (s) => ({ synced: addIds(s.synced, ok), conflicts: addIds(s.conflicts, conflicts), lastSyncAt: Date.now() }));
      r.sent += batch.length;
      r.created += out.results.filter((x) => x.status === 'created').length;
      r.duplicate += out.results.filter((x) => x.status === 'duplicate').length;
      r.conflict += conflicts.length;
      failures = 0;
      notBefore = 0;
      if (!batch.every((s) => answered.has(s.id))) {
        // a session the server didn't mention would be sent forever; stop and try again later
        backoff(new ApiError(200, 'INCOMPLETE'));
        return { ...r, stoppedBy: 'incomplete' };
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const bad = failedIndices(e.errors);
        const rejectedIds: string[] = [];
        if (!bad.size) rejectedIds.push(...batch.map((s) => s.id)); // unexplained: park the batch, never loop
        for (const [i, types] of bad) {
          const s = batch[i];
          if (!s) continue;
          if (types.every((t) => t === 'in_future')) deferred.set(s.id, Date.now() + FUTURE_RETRY_MS);
          else rejectedIds.push(s.id);
        }
        updateLearner(learnerId, (s) => ({ rejected: addIds(s.rejected, rejectedIds) }));
        r.rejected += rejectedIds.length;
        continue;
      }
      if (e instanceof ApiError && e.status === 401) {
        setStatus({ state: 'signed-out', lastError: e.code });
        return { ...r, stoppedBy: 'signed-out' }; // api.ts already marked the device signed out
      }
      if (e instanceof ApiError && e.status === 404) void authActions.refresh(); // learner gone: pick the account's current one
      backoff(e);
      return { ...r, stoppedBy: e instanceof ApiError ? e.code : 'error' };
    }
  }
}

/**
 * Pull the signed-in learner's log from the server and merge it into the device log by id. The device copy always
 * wins; a server copy that differs is recorded as a conflict. `full` re-reads everything (new device); otherwise only
 * what arrived since the last restore. Restored sessions are tagged with the learner; a device copy without an owner
 * that the server already holds for this learner is this learner's (backed up before owner tags) and is tagged too; a
 * device copy that belongs to another learner stays theirs and counts as a conflict here.
 */
export async function restore(opts: { full?: boolean } = {}): Promise<{ fetched: number; added: number }> {
  const learnerId = target();
  if (!learnerId) return { fetched: 0, added: 0 };
  let after = opts.full ? null : learnerSync(learnerId).cursor;
  const items: SessionLog[] = [];
  for (;;) {
    const page = await api.get<{ items: unknown[]; nextCursor: string | null; hasMore: boolean }>(
      `/learners/${encodeURIComponent(learnerId)}/practice-log`,
      { query: { after, limit: PAGE } },
    );
    for (const x of page.items) {
      const s = fromWire(x);
      if (s) items.push(s);
    }
    after = page.nextCursor ?? after;
    if (!page.hasMore || !page.items.length) break;
  }
  if (target() !== learnerId) return { fetched: items.length, added: 0 };

  const local = new Map(practiceLog.get().sessions.map((s) => [s.id, s]));
  const fresh: SessionLog[] = [];
  const differ: string[] = [];
  const same: string[] = [];
  const adopt = new Set<string>();
  for (const s of items) {
    const mine = local.get(s.id);
    if (!mine) {
      fresh.push({ ...s, learnerId });
    } else if (mine.learnerId && mine.learnerId !== learnerId) {
      differ.push(s.id);
    } else {
      if (!mine.learnerId) adopt.add(s.id);
      (sameSession(mine, s) ? same : differ).push(s.id);
    }
  }
  // bookkeeping first, so the practice-store change below finds nothing to upload
  updateLearner(learnerId, (st) => ({
    synced: addIds(st.synced, [...fresh.map((s) => s.id), ...same]),
    conflicts: addIds(st.conflicts, differ),
    cursor: after,
    lastSyncAt: Date.now(),
  }));
  let added = 0;
  if (fresh.length || adopt.size) {
    practiceLog.set((st) => {
      const have = new Set(st.sessions.map((s) => s.id));
      const add = fresh.filter((s) => !have.has(s.id));
      added = add.length;
      const kept = st.sessions.map((s) => (adopt.has(s.id) && !s.learnerId ? owned(s, learnerId) : s));
      return { sessions: add.length ? [...kept, ...add].sort((a, b) => a.endedAt - b.endedAt || a.startedAt - b.startedAt) : kept };
    });
  }
  return { fetched: items.length, added };
}

const owned = (s: SessionLog, learnerId: string): SessionLog => {
  const out: SessionLog = { ...s, learnerId };
  delete out.local;
  return out;
};

// ── records made without an account; signing out ───────────────────────────────────────────────────────────────────
/** Records made on this device without an account that nobody has decided about yet (the account screen asks once). */
export const awaitingChoice = (sessions: readonly SessionLog[]): number => sessions.filter((s) => !s.learnerId && !s.local).length;

/** 올리기: this device's records made without an account become this learner's and go up with the next backup. */
export function adoptDeviceSessions(learnerId: string): number {
  let n = 0;
  practiceLog.set((st) => ({
    sessions: st.sessions.map((s) => {
      if (s.learnerId || s.local) return s;
      n += 1;
      return owned(s, learnerId);
    }),
  }));
  if (n) void flush();
  return n;
}

/** 이 기기에만 두기: they stay on this device, are never uploaded, and are not asked about again. */
export function keepDeviceSessions(): number {
  let n = 0;
  practiceLog.set((st) => ({
    sessions: st.sessions.map((s) => {
      if (s.learnerId || s.local) return s;
      n += 1;
      return { ...s, local: true as const };
    }),
  }));
  return n;
}

/**
 * After a logout from the account screen (M4). `remove`: the account's sessions the server already holds (backed up,
 * restored, or kept there in another version) leave this device, and so does their bookkeeping (the next sign-in
 * restores in full); sessions not backed up yet stay, out of sight until that learner signs in again, and then go up.
 * Otherwise everything stays visible on this device, as before. Records made without an account are never touched.
 */
export function forgetAccount(learners: readonly string[], opts: { remove: boolean }): { removed: number; waiting: number } {
  const ids = new Set(learners);
  if (!ids.size) return { removed: 0, waiting: 0 };
  if (!opts.remove) {
    practiceLog.set((st) => ({ hidden: (st.hidden ?? []).filter((x) => !ids.has(x)) }));
    return { removed: 0, waiting: 0 };
  }
  const onServer = new Set<string>();
  for (const l of ids) for (const id of [...learnerSync(l).synced, ...learnerSync(l).conflicts]) onServer.add(id);
  let removed = 0;
  let waiting = 0;
  practiceLog.set((st) => ({
    sessions: st.sessions.filter((s) => {
      if (!s.learnerId || !ids.has(s.learnerId)) return true;
      if (onServer.has(s.id)) {
        removed += 1;
        return false;
      }
      waiting += 1;
      return true;
    }),
    hidden: [...new Set([...(st.hidden ?? []), ...ids])],
  }));
  syncStore.set((doc) => ({ learners: Object.fromEntries(Object.entries(doc.learners).filter(([k]) => !ids.has(k))) }));
  return { removed, waiting };
}

async function restoreThenFlush(): Promise<void> {
  try {
    await restore();
  } catch {
    /* offline or server down: the outbox backs off on its own */
  }
  await flush();
}

let stopFn: (() => void) | null = null;

/** Wire the outbox to the app: call once at startup (main.tsx). Returns a stop function. */
export function startSync(): () => void {
  if (stopFn) return stopFn;
  const offs: (() => void)[] = [];
  offs.push(practiceLog.subscribe(() => schedule(DEBOUNCE_MS)));
  let current = target();
  offs.push(
    authStore.subscribe(() => {
      const next = target();
      if (next === current) return;
      current = next;
      failures = 0;
      notBefore = 0;
      if (next) void restoreThenFlush();
      else setStatus({ state: 'signed-out', pending: 0, nextAttemptAt: null });
    }),
  );
  if (typeof window !== 'undefined') {
    const onOnline = () => {
      if (lastFailureNetwork) {
        failures = 0;
        notBefore = 0;
      }
      void flush();
    };
    const onOffline = () => setStatus({ state: 'offline' });
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    offs.push(() => window.removeEventListener('online', onOnline));
    offs.push(() => window.removeEventListener('offline', onOffline));
  }
  if (typeof document !== 'undefined') {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void flush();
    };
    document.addEventListener('visibilitychange', onVisible);
    offs.push(() => document.removeEventListener('visibilitychange', onVisible));
  }
  // app start: confirm the session (re-issues the CSRF token), pull anything new, then send what's waiting
  if (authStore.get().signedIn) void authActions.refresh().then(() => restoreThenFlush(), () => restoreThenFlush());
  else setStatus({ state: 'signed-out' });

  stopFn = () => {
    offs.forEach((f) => f());
    if (timer) clearTimeout(timer);
    timer = null;
    stopFn = null;
  };
  return stopFn;
}
