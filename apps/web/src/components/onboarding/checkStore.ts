import { createStore } from '../../state/store';
import { profileStore, type ListenRoute } from '../../state/profile';

/**
 * Sound-check detail that doesn't fit `profile.check` (which keeps only the summary numbers the band needs).
 * The comfortable level from stage 0 is kept per listening route (`gainByRoute`): a phone speaker and a
 * hearing aid streamed over Bluetooth need very different digital gain. Read it with `comfortGainDb()`
 * and pass it to `play(buf, { gainDb })`.
 */
export type LingSound = '음' | '우' | '아' | '이' | '쉬' | '스';
export const LING: LingSound[] = ['음', '우', '아', '이', '쉬', '스'];

export type DinTrial = { snr: number; digits: string; typed: string; ok: boolean };

export type CheckDetail = {
  gainByRoute: Partial<Record<ListenRoute, number>>;
  /** hits out of 2 per Ling sound */
  ling: Record<LingSound, number> | null;
  falseAlarms: number | null;
  discrim: { cat: string; a: string; b: string; ok: boolean }[] | null;
  words: { target: string; picked: string | null }[] | null;
  din: DinTrial[] | null;
  /** why the check ended early (skip rules §2), or null */
  stopped: 'no-sound' | 'detect' | 'words' | 'user' | null;
};

export const DEFAULT_GAIN_DB = -10;

export const initialCheck: CheckDetail = {
  gainByRoute: {},
  ling: null,
  falseAlarms: null,
  discrim: null,
  words: null,
  din: null,
  stopped: null,
};

export const checkStore = createStore<CheckDetail>('liplab.check.v1', initialCheck);
export const useCheck = checkStore.use;

export function currentRoute(): ListenRoute {
  return profileStore.get().check.route ?? 'unknown';
}

/** Comfortable playback gain for the current (or given) listening route. */
export function comfortGainDb(route: ListenRoute = currentRoute()): number {
  return checkStore.get().gainByRoute[route] ?? DEFAULT_GAIN_DB;
}
