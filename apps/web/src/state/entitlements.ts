import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { api } from '../lib/api';
import { authStore } from './auth';

/**
 * What this account may use (06-monetization). The server decides and enforces; the client only shows it.
 * Signed out, offline, in the beta, before the first answer, or when the request fails → everything is open
 * (the beta is free and nobody is locked out by a network hiccup). Always-free features never consult anything.
 */

/** apps/api …/entitlements/keys.py ALWAYS_FREE (06 §1.1), verbatim — a test compares the two lists. */
export const ALWAYS_FREE = [
  'hearing.profile',
  'hearing.sound_check',
  'cards.request',
  'cards.situation',
  'cards.how_to_talk_with_me',
  'family.one_minute_guide',
  'ear_notes',
  'ear_notes.clinic_export',
  'privacy.export',
  'privacy.delete',
  'accessibility.settings',
  'fatigue.check',
  'transfer_check.monthly',
  'homework.do',
] as const;

/** Client-only communication tools built on the free cards (no server key): showing a card, talking 'together'
 * (incl. the shared /t/ link), the emergency card, and backing up/restoring your own practice log. */
export const CLIENT_ALWAYS_FREE = ['cards.show', 'cards.together', 'cards.emergency', 'practice.sync'] as const;

/** Route prefixes that are never gated: cards (show, together, shared link), sound check, privacy, settings. */
export const ALWAYS_FREE_PATHS = ['/cards', '/t/', '/check', '/me/privacy', '/me/settings', '/me/profile'] as const;

/** apps/api …/entitlements/keys.py BOOL_KEYS + LIMIT_KEYS. */
export const ENTITLEMENT_KEYS = [
  'practice.free_choice', 'listening.focus_course', 'review.custom_sets', 'situations.practice_sets', 'insights.detail',
  'report.pdf', 'guardian.detail', 'therapist.dashboard', 'therapist.bundles', 'homework.assigned_unlock',
  'practice.daily_sessions', 'review.daily_sessions', 'listening.voices', 'listening.noise_types', 'lipread.units',
  'speaking.precise_scores_per_day', 'situations.custom_per_month', 'profiles.max_learners', 'therapist.max_learners',
] as const;

export type AlwaysFree = (typeof ALWAYS_FREE)[number] | (typeof CLIENT_ALWAYS_FREE)[number];
export type EntitlementKey = (typeof ENTITLEMENT_KEYS)[number];

const FREE = new Set<string>([...ALWAYS_FREE, ...CLIENT_ALWAYS_FREE]);
export const isAlwaysFree = (feature: string): boolean => FREE.has(feature);
export const isAlwaysFreePath = (pathname: string): boolean =>
  ALWAYS_FREE_PATHS.some((p) => (p.endsWith('/') ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`)));

/** GET /me/entitlements */
export type EntitlementsSnapshot = {
  betaAllFree: boolean;
  plans: string[];
  sources: string[];
  entitlements: Record<string, { unlocked: boolean; limit: number | null }>;
  alwaysFree: string[];
  cacheSeconds: number;
};

export type Entitlements = {
  /** 'open' = defaults (signed out / offline / beta / unknown); 'server' = the account's plan applies. */
  source: 'open' | 'server';
  beta: boolean;
  can(key: EntitlementKey | AlwaysFree): boolean;
  /** null = unlimited (or not a limit key). */
  limit(key: EntitlementKey): number | null;
};

/** Pure decision used by the hook (and tests). */
export function resolveEntitlements(ctx: { signedIn: boolean; online: boolean; snapshot: EntitlementsSnapshot | null }): Entitlements {
  const snap = ctx.signedIn && ctx.online && ctx.snapshot && !ctx.snapshot.betaAllFree ? ctx.snapshot : null;
  const beta = ctx.snapshot?.betaAllFree ?? true;
  return {
    source: snap ? 'server' : 'open',
    beta,
    can: (key) => isAlwaysFree(key) || !snap || (snap.entitlements[key]?.unlocked ?? true),
    limit: (key) => (snap ? (snap.entitlements[key]?.limit ?? null) : null),
  };
}

// ── cached snapshot (memory only: a stale plan must never outlive the session that fetched it) ─────
let cache: { at: number; ttlMs: number; data: EntitlementsSnapshot } | null = null;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
const getSnapshot = () => cache?.data ?? null;

/** Fetch unless the cached answer is younger than the server's cacheSeconds. Never throws; failure = open. */
export function loadEntitlements(force = false): Promise<void> {
  if (!authStore.get().signedIn) return Promise.resolve();
  if (!force && cache && Date.now() - cache.at < cache.ttlMs) return Promise.resolve();
  loading ??= api
    .get<EntitlementsSnapshot>('/me/entitlements', { retries: 1 })
    .then((data) => {
      cache = { at: Date.now(), ttlMs: Math.max(0, data.cacheSeconds ?? 60) * 1000, data };
    })
    .catch(() => {
      cache = null;
    })
    .finally(() => {
      loading = null;
      emit();
    });
  return loading;
}

authStore.subscribe(() => {
  if (!authStore.get().signedIn && cache) {
    cache = null;
    emit();
  }
});

function useOnline(): boolean {
  return useSyncExternalStore(
    (f) => {
      if (typeof window === 'undefined') return () => {};
      window.addEventListener('online', f);
      window.addEventListener('offline', f);
      return () => {
        window.removeEventListener('online', f);
        window.removeEventListener('offline', f);
      };
    },
    () => typeof navigator === 'undefined' || navigator.onLine !== false,
    () => true,
  );
}

/** Never blocks rendering: returns the open defaults immediately and tightens only once the server has answered. */
export function useEntitlements(): Entitlements {
  const signedIn = authStore.use((s) => s.signedIn);
  const online = useOnline();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => null);
  useEffect(() => {
    if (signedIn && online) void loadEntitlements();
  }, [signedIn, online]);
  return useMemo(() => resolveEntitlements({ signedIn, online, snapshot }), [signedIn, online, snapshot]);
}
