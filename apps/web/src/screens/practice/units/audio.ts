import { useCallback, useEffect, useRef, useState } from 'react';
import { audioAvailable, clipRef, voicesFor, type ClipVoice } from '../../../audio/clips';
import { audioContext, load, play, unlock, type Playback } from '../../../audio/engine';
import { itemsFor, spoken, STEPS, type StepId, type UnitId } from '../../../listen/bank';
import { PRACTICE_VOICES } from '../../../listen/deck';
import type { Voice } from '../../../state/practice';

/**
 * Sound for the listening units. Clips come from the clip index (dev: the old library through /dev-sound; production:
 * the reviewed bank, empty until recordings exist). Nothing here is bundled audio.
 */
export const voicesOf = (text: string): Voice[] => voicesFor(text).filter((v) => PRACTICE_VOICES.includes(v));
export const hasSound = (text: string) => voicesOf(text).length > 0;

/** Items with a recording per step, and the step's whole bank (the rest wait for recordings). */
export function stepCounts(unit: UnitId): Record<StepId, { ready: number; all: number }> {
  const out = {} as Record<StepId, { ready: number; all: number }>;
  for (const s of STEPS[unit]) {
    const items = itemsFor(unit, s.id);
    out[s.id] = { ready: items.filter((it) => hasSound(spoken(it))).length, all: items.length };
  }
  return out;
}

/** This build can run the unit: the index has practice audio for at least one of its items. */
export const unitOpen = (unit: UnitId) => audioAvailable() && Object.values(stepCounts(unit)).some((c) => c.ready > 0);

export const VOICE_NAME: Record<Voice, string> = { f1: '여성 1', m1: '남성 1', f2: '여성 2', m2: '남성 2', m3: '남성 3' };

/**
 * Bar heights over the WHOLE clip (no trimming), so bar i is time i/bins: a keyword's syllable timing lands on the
 * right bars, and the playhead lights them in step.
 */
export function fullEnvelope(buf: AudioBuffer, bins: number): number[] {
  const data = buf.getChannelData(0);
  const per = Math.max(1, Math.floor(data.length / bins));
  const out: number[] = [];
  for (let k = 0; k < bins; k++) {
    let s = 0;
    const a = k * per;
    const b = Math.min(data.length, a + per);
    for (let i = a; i < b; i++) s += data[i]! * data[i]!;
    out.push(Math.sqrt(s / Math.max(1, b - a)));
  }
  const peak = Math.max(...out, 1e-6);
  return out.map((v) => Math.pow(v / peak, 0.7));
}

/** A copy of [from, to) seconds of a buffer, with 12 ms fades so the cut doesn't click. */
export function sliceBuffer(buf: AudioBuffer, from: number, to: number): AudioBuffer {
  const sr = buf.sampleRate;
  const a = Math.max(0, Math.floor(from * sr));
  const b = Math.min(buf.length, Math.ceil(to * sr));
  const out = audioContext().createBuffer(buf.numberOfChannels, Math.max(1, b - a), sr);
  const fade = Math.floor(0.012 * sr);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const src = buf.getChannelData(ch).subarray(a, b);
    const dst = out.getChannelData(ch);
    dst.set(src);
    for (let i = 0; i < Math.min(fade, dst.length); i++) {
      dst[i]! *= i / fade;
      dst[dst.length - 1 - i]! *= i / fade;
    }
  }
  return out;
}

export type UnitClip = { buf: AudioBuffer; env: number[]; syl: [number, number][] | null; dur: number; voice: Voice };
export type ClipState = 'loading' | 'ready' | 'none' | 'failed';

/** The clip for `text` in `voice` (or the nearest practice voice that has it), decoded, with its envelope. */
export function useUnitClip(text: string | null, voice: Voice | null, bins = 56) {
  const [clip, setClip] = useState<UnitClip | null>(null);
  const [state, setState] = useState<ClipState>('loading');
  useEffect(() => {
    setClip(null);
    if (!text || !voice) return setState('none');
    const have = voicesOf(text);
    const v = have.includes(voice) ? voice : have[0];
    const ref = v ? clipRef(text, v as ClipVoice) : null;
    if (!ref || !v) return setState('none');
    setState('loading');
    let live = true;
    load(ref.url)
      .then((buf) => {
        if (!live) return;
        setClip({ buf, env: fullEnvelope(buf, bins), syl: ref.syl ?? null, dur: buf.duration, voice: v });
        setState('ready');
      })
      .catch(() => live && setState('failed'));
    return () => {
      live = false;
    };
  }, [text, voice, bins]);
  return { clip, state };
}

/** A stretch of the clip in seconds, from Hangul-syllable indices [from, to) and the clip's syllable timing. */
export function stretch(clip: UnitClip, syl: [number, number] | null): { from: number; to: number } | null {
  if (!clip.syl || !syl) return null;
  const a = clip.syl[syl[0]];
  const b = clip.syl[syl[1] - 1];
  if (!a || !b) return null;
  return { from: Math.max(0, a[0] / 1000 - 0.05), to: Math.min(clip.dur, b[1] / 1000 + 0.08) };
}

export type Playing = { pb: Playback; part: { from: number; to: number } | null; tag: string };

/** One player per item: whole clip or a stretch of it, one at a time; stops when the item goes away. */
export function usePlayer() {
  const [now, setNow] = useState<Playing | null>(null);
  const stopRef = useRef<() => void>(() => {});
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      stopRef.current();
    };
  }, []);
  const run = useCallback(async (buf: AudioBuffer, o: { rate?: number; part?: { from: number; to: number } | null; tag?: string } = {}) => {
    await unlock();
    stopRef.current();
    const src = o.part ? sliceBuffer(buf, o.part.from, o.part.to) : buf;
    const pb = play(src, { rate: o.rate ?? 1 });
    stopRef.current = pb.stop;
    setNow({ pb, part: o.part ?? null, tag: o.tag ?? 'all' });
    await pb.done;
    if (live.current) setNow((n) => (n?.pb === pb ? null : n));
  }, []);
  const stop = useCallback(() => {
    stopRef.current();
    setNow(null);
  }, []);
  return { now, run, stop };
}
