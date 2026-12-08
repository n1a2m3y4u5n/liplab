/** Types for make-history.mjs (imported by apps/web/e2e). */
export type HistoryOptions = { now?: number; weeks?: number; band?: 1 | 2 | 3 | 4; label?: string | null; seed?: number; empty?: boolean; minutes?: 5 | 10 | 15 };
export function makeHistory(o?: HistoryOptions): Record<string, unknown>;
export function profileFor(o?: { band?: number; label?: string | null; minutes?: number }): Record<string, unknown>;
