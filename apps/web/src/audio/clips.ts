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
 *
 * Read-back QA (ml/clip-qa, docs/03-ml/clip-qa.md): the D-GOP recogniser reads every clip back against its text and
 * flags mismatches, cut-off endings, noise, clipping and odd silences. A flagged clip stays in the index with its
 * reasons in `qa` (so a reviewer can find it) but is never played: every function below skips it, so the practice
 * decks (which ask voicesFor/hasClip) never build a card around it. The production bank keeps the same rule.
 */
import devClips from '../data/devClips.json';
import bankClips from '../data/contentClips.json';

export type ClipVoice = 'f1' | 'm1' | 'f2' | 'm2' | 'm3';
/**
 * `syl`: one [startMs, endMs] per Hangul syllable, for every text of 2+ syllables (replay a keyword, a number or one
 * syllable), from the D-GOP aligner. `qa`: why the read-back QA flagged the clip ('text', 'end', 'noise' …); absent
 * on a clip that passed.
 */
export type ClipRef = { id: string; ms: number; syl?: [number, number][]; qa?: string[] };
export type ClipIndex = Record<string, Partial<Record<ClipVoice, ClipRef>>>;

const DEV = import.meta.env.DEV;
const INDEX: ClipIndex = (DEV ? devClips : bankClips) as unknown as ClipIndex;
const BASE = DEV ? '/dev-sound/' : `${import.meta.env.BASE_URL}audio/`;

/** Every clip is machine-generated today (dev library and the planned TTS bank alike) → '기계 생성 음성'. */
export const CLIP_SOURCE = { kind: DEV ? 'dev' : 'bank', synthetic: true } as const;

/** A clip that may be played: present and not flagged by the read-back QA. */
export const playable = (c: ClipRef | undefined): c is ClipRef => !!c && !c.qa?.length;
const usable = (text: string, voice: ClipVoice): ClipRef | null => {
  const c = INDEX[text]?.[voice];
  return playable(c) ? c : null;
};

/** Voices with a playable clip of `text`, in index order (flagged clips left out). */
export const voicesFor = (text: string): ClipVoice[] =>
  (Object.keys(INDEX[text] ?? {}) as ClipVoice[]).filter((v) => usable(text, v));
export const hasClip = (text: string) => voicesFor(text).length > 0;
/** True when this build has any playable practice audio at all. */
export const audioAvailable = () => Object.keys(INDEX).some(hasClip);

/** Why the QA flagged `text` in `voice` (null when that clip passed or doesn't exist). For review tools and tests. */
export const clipQa = (text: string, voice: ClipVoice): string[] | null => INDEX[text]?.[voice]?.qa ?? null;

/** The clip for `text` in `voice`, or the first voice with a playable one. */
export function clipUrl(text: string, voice: ClipVoice): string | null {
  const v = usable(text, voice) ? voice : voicesFor(text)[0];
  return v ? `${BASE}${INDEX[text]![v]!.id}.ogg` : null;
}

/** The first of `voices` with a playable clip of `text` (no cross-voice fallback: a check keeps one steady voice). */
export function clipUrlFor(text: string, voices: ClipVoice[]): string | null {
  for (const v of voices) {
    const c = usable(text, v);
    if (c) return `${BASE}${c.id}.ogg`;
  }
  return null;
}

/** The playable clip for `text` in exactly `voice`, with its url and syllable timing (null otherwise). */
export function clipRef(text: string, voice: ClipVoice): (ClipRef & { url: string }) | null {
  const c = usable(text, voice);
  return c ? { ...c, url: `${BASE}${c.id}.ogg` } : null;
}
