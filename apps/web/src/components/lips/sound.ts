import { load } from '../../audio/engine';
import type { Voice } from '../../state/practice';

/**
 * Sound for the audio-visual mode (소리와 입모양). The only clips today are the old synthetic voices that the Vite dev
 * server serves at /dev-sound (session/deck.ts uses the same index). They are never bundled: in a production build the
 * index is not even loaded, `soundReady()` says no, and the practice runs lips-only with an honest label.
 */
/** `qa`: reasons the clip QA (ml/clip-qa) flagged it; a flagged clip is never played (audio/clips.ts does the same). */
type ClipIndex = Record<string, Partial<Record<Voice, { id: string; ms: number; qa?: string[] }>>>;
let index: Promise<ClipIndex | null> | null = null;

function clipIndex(): Promise<ClipIndex | null> {
  if (!import.meta.env.DEV) return Promise.resolve(null);
  index ??= import('../../data/devClips.json').then((m) => m.default as ClipIndex).catch(() => null);
  return index;
}

const url = (id: string) => `/dev-sound/${id}.ogg`;

let ready: Promise<boolean> | null = null;
/** Can this device play the clips at all? (dev server with the clip folder present) */
export function soundReady(): Promise<boolean> {
  ready ??= clipIndex().then(async (ix) => {
    const probe = ix?.['마']?.f1 ?? (ix ? Object.values(Object.values(ix)[0] ?? {})[0] : null);
    if (!probe) return false;
    try {
      await load(url(probe.id));
      return true;
    } catch {
      return false;
    }
  });
  return ready;
}

export async function hasClip(text: string): Promise<boolean> {
  const ix = await clipIndex();
  return !!ix && !!ix[text] && Object.values(ix[text]!).some((c) => c && !c.qa?.length);
}

export type Clip = { buf: AudioBuffer; voice: Voice; onset: number; offset: number };

/** The clip for `text` in `voice` (or any voice that has it), with where speech starts and ends inside it. */
export async function loadClip(text: string, voice: Voice): Promise<Clip | null> {
  const ix = await clipIndex();
  const row = ix?.[text];
  if (!row) return null;
  const ok = (k: Voice) => !!row[k] && !row[k]!.qa?.length;
  const v = (ok(voice) ? voice : ((Object.keys(row) as Voice[]).find(ok) ?? null));
  const c = v ? row[v] : null;
  if (!v || !c) return null;
  try {
    const buf = await load(url(c.id));
    const [onset, offset] = voiced(buf);
    return { buf, voice: v, onset, offset };
  } catch {
    return null;
  }
}

/** Seconds where the voice starts and stops (10 ms RMS above 6 % of the peak). */
function voiced(buf: AudioBuffer): [number, number] {
  const d = buf.getChannelData(0);
  const win = Math.max(1, Math.floor(buf.sampleRate * 0.01));
  const rms: number[] = [];
  for (let i = 0; i + win <= d.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += d[j]! * d[j]!;
    rms.push(Math.sqrt(s / win));
  }
  const peak = Math.max(1e-6, ...rms);
  const a = rms.findIndex((v) => v > peak * 0.06);
  let b = rms.length - 1;
  while (b > 0 && rms[b]! <= peak * 0.06) b--;
  if (a < 0) return [0, buf.duration];
  return [a * 0.01, Math.min(buf.duration, (b + 1) * 0.01)];
}

export const VOICE_NAME: Record<Voice, string> = { f1: '여성 1', m1: '남성 1', f2: '여성 2', m2: '남성 2', m3: '남성 3' };
