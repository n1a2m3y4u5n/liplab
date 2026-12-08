import { useCallback, useEffect, useRef, useState } from 'react';
import { clipRef, voicesFor, type ClipVoice } from '../../../audio/clips';
import { audioContext, load, play, unlock, type Playback } from '../../../audio/engine';
import { isSynth, itemsFor, SENTENCES, STEPS, textOf, type Item, type StepId, type UnitId } from '../../../listen/bank';
import { itemVoices, PRACTICE_VOICES, type Card } from '../../../listen/deck';
import { hash } from '../../../listen/rand';
import { lingOfKey } from '../../../listen/shapes';
import { soundOfKey, type SynthSpec } from '../../../listen/sounds';
import type { Voice } from '../../../state/practice';

/**
 * Sound for the listening units. Clips come from the clip index (dev: the old library through /dev-sound; production:
 * the reviewed bank, empty until recordings exist). L0 and Ling-6 are made on the device, and L6 changes a clip on the
 * device (listen/synth.ts, listen/rooms.ts, loaded only when such an item plays). Nothing here is bundled audio.
 */
export const voicesOf = (text: string): Voice[] => voicesFor(text).filter((v) => PRACTICE_VOICES.includes(v));
export const hasSound = (text: string) => voicesOf(text).length > 0;
const canPlay = (it: Item) => itemVoices(it, voicesOf).length > 0;

/** Items that can play per step (a recording, or made on the device), and the step's whole bank (the rest wait). */
export function stepCounts(unit: UnitId): Record<StepId, { ready: number; all: number }> {
  const out = {} as Record<StepId, { ready: number; all: number }>;
  for (const s of STEPS[unit]) {
    const items = itemsFor(unit, s.id);
    out[s.id] = { ready: items.filter(canPlay).length, all: items.length };
  }
  return out;
}

/** This build can run the unit: at least one step has items that play (recorded, or made on the device). */
export const unitOpen = (unit: UnitId) => Object.values(stepCounts(unit)).some((c) => c.ready > 0);
/** Every item of the unit is made on the device: no voices, no recordings to wait for. */
export const unitMade = (unit: UnitId) => itemsFor(unit).every(isSynth);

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

/**
 * A playable sound and how to draw it. `offset`: where the speech starts in `buf` (L6 adds a babble lead-in or a chime
 * before it), so keyword timings still land. `floor`: the babble's bar heights on the same scale (L6 소음). `clean`:
 * the untouched clip, to hear the sentence without the condition after answering. `made`: generated on the device.
 */
export type UnitClip = {
  buf: AudioBuffer; env: number[]; syl: [number, number][] | null; dur: number; voice: Voice;
  offset?: number; floor?: number[] | null; clean?: AudioBuffer | null; made?: boolean; noise?: 'babble' | 'ssn';
};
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
  const at = clip.offset ?? 0;
  return { from: Math.max(0, at + a[0] / 1000 - 0.05), to: Math.min(clip.dur, at + b[1] / 1000 + 0.08) };
}

// ---- sounds made or changed on the device -----------------------------------------------------------------------------

const toBuffer = (x: Float32Array): AudioBuffer => {
  const ctx = audioContext();
  const b = ctx.createBuffer(1, Math.max(1, x.length), ctx.sampleRate);
  b.getChannelData(0).set(x);
  return b;
};

/** The clip for `text`, in `voice` or the nearest practice voice that has it (never one in `skip`). */
async function loadClip(text: string, voice: Voice, skip: Voice[] = []) {
  const have = voicesOf(text).filter((v) => !skip.includes(v));
  const v = have.includes(voice) ? voice : have[0];
  const ref = v ? clipRef(text, v as ClipVoice) : null;
  if (!ref || !v) return null;
  return { buf: await load(ref.url), syl: ref.syl ?? null, voice: v };
}

/**
 * L6 소음's babble: six other sentences (the L5 questions, which L6 never asks) in rotating voices, looped out of step.
 * Built once per sample rate; null when fewer than four talkers have a clip (the item then falls back to steady
 * speech-shaped noise, and its label says so).
 */
const beds = new Map<number, Promise<Float32Array | null>>();
export function babbleBed(): Promise<Float32Array | null> {
  const sr = audioContext().sampleRate;
  let p = beds.get(sr);
  if (!p) {
    p = (async () => {
      const texts = SENTENCES.filter((s) => s.step === 'question').map((s) => s.text);
      const order: Voice[] = ['f1', 'm1', 'f2', 'm2', 'm1', 'f1'];
      const got = await Promise.all(texts.slice(0, 6).map((t, k) => loadClip(t, order[k]!).catch(() => null)));
      const talkers = got.flatMap((g) => (g ? [g.buf.getChannelData(0)] : []));
      if (talkers.length < 4) return null;
      const { babble, BABBLE } = await import('../../../listen/rooms');
      return babble(talkers, sr, BABBLE.seconds, 7);
    })();
    beds.set(sr, p);
    p.catch(() => beds.delete(sr));
  }
  return p;
}

const L6_STEPS = ['noise', 'phone', 'pa'] as const;
type Cond = (typeof L6_STEPS)[number];
export const condOf = (it: Item): Cond | null => (it.kind === 'sentence' && (L6_STEPS as readonly string[]).includes(it.step) ? (it.step as Cond) : null);

/**
 * The sound for one card, ready to play and draw:
 * - a recorded word, sentence or number (as before),
 * - a sound made on the device (L0, Ling-6),
 * - an L6 sentence changed by its condition: babble at `snr`, a phone line, or a public announcement.
 * The sound is fixed once the card is shown (the level is decided when it comes up, not when the staircase moves).
 */
export function useItemSound(card: Card, o: { snr?: number | null; bins?: number } = {}) {
  const [clip, setClip] = useState<UnitClip | null>(null);
  const [state, setState] = useState<ClipState>('loading');
  const bins = o.bins ?? (card.item.kind === 'word' ? 40 : card.item.kind === 'pick' ? 48 : 64);
  const snrRef = useRef(o.snr ?? null);
  useEffect(() => {
    const it = card.item;
    setClip(null);
    setState('loading');
    let live = true;
    const done = (c: UnitClip | null) => {
      if (!live) return;
      setClip(c);
      setState(c ? 'ready' : 'none');
    };
    (async () => {
      const sr = audioContext().sampleRate;
      if (it.kind === 'pick' && it.src.kind === 'synth') {
        const { render } = await import('../../../listen/synth');
        const buf = toBuffer(render(it.src.spec, sr));
        return done({ buf, env: fullEnvelope(buf, bins), syl: null, dur: buf.duration, voice: card.voice, made: true });
      }
      const text = textOf(it);
      const skip = it.kind === 'pick' && it.src.kind === 'clip' ? it.src.skip : [];
      const base = text ? await loadClip(text, card.voice, skip) : null;
      if (!base) return done(null);
      const cond = condOf(it);
      if (!cond) return done({ buf: base.buf, env: fullEnvelope(base.buf, bins), syl: base.syl, dur: base.buf.duration, voice: base.voice });
      const rooms = await import('../../../listen/rooms');
      const x = base.buf.getChannelData(0);
      const common = { syl: base.syl, voice: base.voice, clean: base.buf };
      if (cond === 'phone') {
        const buf = toBuffer(rooms.telephone(x, sr));
        return done({ ...common, buf, env: fullEnvelope(buf, bins), dur: buf.duration, offset: 0 });
      }
      if (cond === 'pa') {
        const a = rooms.announce(x, sr);
        const buf = toBuffer(a.out);
        return done({ ...common, buf, env: fullEnvelope(buf, bins), dur: buf.duration, offset: a.offset });
      }
      let bed = await babbleBed().catch(() => null);
      const noise = bed ? 'babble' : 'ssn';
      if (!bed) bed = (await import('../../../audio/ssn')).speechShapedNoise(sr, 4);
      const m = rooms.inBabble(x, bed, sr, snrRef.current ?? 10, hash(card.key), bins);
      const buf = toBuffer(m.out);
      return done({ ...common, buf, env: m.env, floor: m.floor, dur: buf.duration, offset: m.offset, noise });
    })().catch(() => live && setState('failed'));
    return () => {
      live = false;
    };
  }, [card, bins]);
  return { clip, state };
}

/** A sound made on the device, as a playable buffer (the generator is loaded on first use). */
export async function renderSpec(spec: SynthSpec): Promise<AudioBuffer> {
  const { render } = await import('../../../listen/synth');
  return toBuffer(render(spec, audioContext().sampleRate));
}

/** A pick option's own sound (L0 무슨 소리, Ling-6), made with the same seed: to hear the two side by side. */
export async function optionSound(card: Card, key: string): Promise<AudioBuffer | null> {
  const it = card.item;
  if (it.kind !== 'pick' || it.src.kind !== 'synth') return null;
  const spec = it.src.spec;
  if (spec.type === 'sound') {
    const sound = soundOfKey(key);
    return sound ? renderSpec({ type: 'sound', sound, seed: spec.seed }) : null;
  }
  if (spec.type === 'ling' || spec.type === 'silence') {
    const ling = lingOfKey(key);
    return ling ? renderSpec({ type: 'ling', ling, voice: spec.type === 'ling' ? spec.voice : 'low', seed: spec.type === 'ling' ? spec.seed : 31 }) : null;
  }
  return null;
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
