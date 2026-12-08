/**
 * Where practice audio comes from (07-ml-avatar §3).
 *
 * - Development: the old app's library clips, served by the Vite dev middleware at /dev-sound (never bundled,
 *   never shipped — they're Supertonic output that v1 excludes, §3.3).
 * - Production: the reviewed content bank, `data/contentClips.json` (index) + `public/audio/<id>.ogg` and `<id>.m4a` (Safari
 *   before 18.4 can't decode Ogg; audio/engine picks the copy), written by
 *   the content pipeline after human recording / TTS synthesis and the §3.6 review. Empty until then, and the
 *   screens say so plainly instead of offering a session that can't play.
 *
 * `import.meta.env.DEV` is a build-time constant, so the dev index never reaches a production bundle.
 */
import devClips from '../data/devClips.json';
import bankClips from '../data/contentClips.json';

export type ClipVoice = 'f1' | 'm1' | 'f2' | 'm2' | 'm3';
/** `syl`: one [startMs, endMs] per Hangul syllable, for sentences (replay just a keyword or a number). */
export type ClipRef = { id: string; ms: number; syl?: [number, number][] };
export type ClipIndex = Record<string, Partial<Record<ClipVoice, ClipRef>>>;

const DEV = import.meta.env.DEV;
const INDEX: ClipIndex = (DEV ? devClips : bankClips) as unknown as ClipIndex;
const BASE = DEV ? '/dev-sound/' : `${import.meta.env.BASE_URL}audio/`;

/** Every clip is machine-generated today (dev library and the planned TTS bank alike) → '기계 생성 음성'. */
export const CLIP_SOURCE = { kind: DEV ? 'dev' : 'bank', synthetic: true } as const;

export const voicesFor = (text: string): ClipVoice[] => Object.keys(INDEX[text] ?? {}) as ClipVoice[];
export const hasClip = (text: string) => voicesFor(text).length > 0;
/** True when this build has any practice audio at all. */
export const audioAvailable = () => Object.keys(INDEX).length > 0;

/** The clip for `text` in `voice`, or the first voice that recorded it. */
export function clipUrl(text: string, voice: ClipVoice): string | null {
  const c = INDEX[text]?.[voice] ?? Object.values(INDEX[text] ?? {})[0];
  return c ? `${BASE}${c.id}.ogg` : null;
}

/** The first of `voices` that recorded `text` (no cross-voice fallback: a check keeps one steady voice). */
export function clipUrlFor(text: string, voices: ClipVoice[]): string | null {
  const e = INDEX[text];
  if (!e) return null;
  for (const v of voices) {
    const c = e[v];
    if (c) return `${BASE}${c.id}.ogg`;
  }
  return null;
}

/** The clip for `text` in exactly `voice`, with its url and syllable timing (null when that voice didn't record it). */
export function clipRef(text: string, voice: ClipVoice): (ClipRef & { url: string }) | null {
  const c = INDEX[text]?.[voice];
  return c ? { ...c, url: `${BASE}${c.id}.ogg` } : null;
}
