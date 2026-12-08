/**
 * Timing: turns phones into timed segments, either from a forced alignment (07-ml-avatar 4.4) or — until the aligner is
 * wired up — from the rule-based PLACEHOLDER durations in table.ts (DURATIONS_MS).
 *
 * Track time layout: [rest 0.5 s][inhale 0.3 s][speech …][rest 0.6 s]. Speech is stretched by 1/speed (and compressed by
 * the preset tempo); the start/end holds are waiting time and keep their length.
 */
import { ASPIRATED, CONSONANT_CLASS, VOWEL_PARTS, compose, g2p, type Phone, type PronSyllable } from './hangul.ts';
import { DURATIONS_MS, POSES_S } from './table.ts';
import type { AlignedJamo, Segment, TrackSyllable } from './types.ts';

export interface Timeline {
  segments: Segment[];
  syllables: TrackSyllable[];
  speech: [number, number];
  inhale: [number, number];
  duration: number;
  text: string;
  pron: string;
  question: boolean;
}

export interface TimingOptions {
  tempo: number;
  speed: number;
  poses: { startHold: number; inhale: number; endHold: number };
}

const ms = (x: number) => Math.round(x * 1000) / 1000; // quantise to 1 ms so keyframes land on segment edges

function sylDisplayJamo(s: PronSyllable): string[] {
  const out: string[] = [];
  if (s.pOnset) out.push(s.pOnset);
  out.push(s.pVowel);
  if (s.pCoda) out.push(s.pCoda);
  return out;
}

/** Rule-based duration of one phone in ms at 1× (before tempo/speed). */
function phoneMs(p: Phone, closedSyllable: boolean): number[] {
  const D = DURATIONS_MS;
  switch (p.role) {
    case 'onset': {
      let d = p.sym === 'ㄹ' && p.initial ? D.liquidInitial : (D.onset[p.sym] ?? 70);
      if (p.initial && p.sym !== 'ㄹ') d += D.initialExtra;
      if (ASPIRATED.has(p.sym)) return [d, D.aspiration[p.sym] ?? 65];
      return [d];
    }
    case 'glide':
      return [D.glide];
    case 'nucleus': {
      let d = closedSyllable ? D.vowelClosed : D.vowelOpen;
      if (p.phraseFinal) d *= D.phraseFinal;
      return [d];
    }
    case 'coda': {
      let d = D.coda[p.sym] ?? 80;
      if (p.phraseFinal) d *= D.codaFinal;
      return [d];
    }
    case 'pause':
      return [D.pause[p.boundary ?? 'space']];
    default:
      return [80];
  }
}

function posePrefix(o: TimingOptions): { segs: Segment[]; t: number } {
  const hold = ms(o.poses.startHold);
  const inh = ms(o.poses.inhale / o.speed);
  return {
    segs: [
      { sym: '#', cls: 'rest', role: 'rest', start: 0, end: hold, syl: -1 },
      { sym: '+', cls: 'inhale', role: 'inhale', start: hold, end: ms(hold + inh), syl: -1 },
    ],
    t: ms(hold + inh),
  };
}

function finish(segs: Segment[], speechStart: number, o: TimingOptions, base: Omit<Timeline, 'segments' | 'speech' | 'inhale' | 'duration'>): Timeline {
  const speechEnd = segs[segs.length - 1]!.end;
  const end = ms(speechEnd + o.poses.endHold);
  segs.push({ sym: '#', cls: 'rest', role: 'rest', start: speechEnd, end, syl: -1 });
  const inh = segs[1]!;
  for (const s of base.syllables) {
    const own = segs.filter((g) => g.syl >= 0 && base.syllables[g.syl] === s);
    if (!own.length) continue;
    s.start = own[0]!.start;
    s.end = own[own.length - 1]!.end;
    const nuc = own.filter((g) => g.role === 'glide' || g.role === 'nucleus');
    s.nucleus = nuc.length ? [nuc[0]!.start, nuc[nuc.length - 1]!.end] : [s.start, s.end];
  }
  return { ...base, segments: segs, speech: [speechStart, speechEnd], inhale: [inh.start, inh.end], duration: end };
}

/** Synthetic timeline from text (placeholder durations). */
export function synthTimeline(text: string, o: TimingOptions): Timeline {
  const { syllables, phones, question } = g2p(text);
  const pre = posePrefix(o);
  const segs = pre.segs;
  let t = pre.t;
  const scale = 1 / (o.tempo * o.speed) / 1000;
  phones.forEach((p) => {
    const closed = !!syllables[p.syl]?.pCoda;
    const durs = phoneMs(p, closed);
    const d0 = durs[0]!;
    const e0 = ms(t + d0 * scale);
    segs.push({ sym: p.sym, cls: p.cls, role: p.role, start: t, end: e0, syl: p.syl });
    t = e0;
    if (durs.length > 1) {
      // aspiration keeps at least DURATIONS_MS.aspirationMin at 1× speed, whatever the tempo
      const asp = Math.max(durs[1]! / o.tempo, DURATIONS_MS.aspirationMin) / o.speed / 1000;
      const e1 = ms(t + asp);
      segs.push({ sym: `${p.sym}ʰ`, cls: 'aspiration', role: 'release', start: t, end: e1, syl: p.syl });
      t = e1;
    }
  });
  const tsyl: TrackSyllable[] = syllables.map((s) => ({ text: s.text, pron: s.pron, jamo: sylDisplayJamo(s), start: 0, end: 0, nucleus: [0, 0], word: s.word }));
  if (!phones.length) {
    // nothing speakable: keep a short neutral speech region so the track is still valid
    segs.push({ sym: '_', cls: 'longpause', role: 'pause', start: t, end: ms(t + 0.2), syl: -1 });
  }
  return finish(segs, pre.t, o, { syllables: tsyl, text, pron: syllables.map((s) => s.pron).join(''), question });
}

const SILENCE = new Set(['', ' ', '_', 'sil', 'sp', 'spn', '<sil>', '<sp>', 'pau']);
const VOWEL_SET = new Set(Object.keys(VOWEL_PARTS));

/**
 * Timeline from a forced alignment. Items are compatibility jamo (or silence). A consonant directly before a vowel is
 * that syllable's onset, otherwise the previous syllable's coda. Diphthong vowels are split into glide + nucleus
 * (glide = min(60 ms, 40 %)); aspirated onsets into closure + release (release 45 %, clamped to 60–90 ms, ≤ 60 %).
 * If `text` is given and has the same number of syllables, its written syllables label the track.
 */
export function alignedTimeline(alignment: readonly AlignedJamo[], text: string | undefined, o: TimingOptions): Timeline {
  const items = [...alignment].filter((a) => a.end > a.start).sort((a, b) => a.start - b.start);
  const isV = (j: string) => VOWEL_SET.has(j);
  const isSil = (j: string) => SILENCE.has(j.trim().toLowerCase());
  // syllabify
  type Item = { a: AlignedJamo; role: 'onset' | 'nucleus' | 'coda' | 'pause'; syl: number };
  const roles: Item[] = [];
  let syl = -1;
  items.forEach((a, i) => {
    const j = a.jamo.trim();
    if (isSil(j)) return roles.push({ a, role: 'pause', syl: -1 });
    if (isV(j)) {
      syl++; // an onset just before was already given index syl + 1
      return roles.push({ a, role: 'nucleus', syl });
    }
    const nx = items[i + 1];
    const nextIsVowel = nx && isV(nx.jamo.trim()) && nx.start - a.end < 0.03;
    if (nextIsVowel || syl < 0) return roles.push({ a, role: 'onset', syl: syl + 1 });
    return roles.push({ a, role: 'coda', syl });
  });
  const sylCount = syl + 1;
  const sylJamo: { onset: string | null; vowel: string; coda: string | null; word: number }[] = Array.from({ length: sylCount }, () => ({ onset: null, vowel: 'ㅡ', coda: null, word: 0 }));
  let word = 0;
  roles.forEach((r) => {
    if (r.role === 'pause') {
      word++;
      return;
    }
    const s = sylJamo[r.syl]!;
    s.word = word;
    const j = r.a.jamo.trim();
    if (r.role === 'onset') s.onset = j === 'ㅇ' ? null : j;
    else if (r.role === 'nucleus') s.vowel = j;
    else s.coda = j;
  });
  const written = text ? [...text.normalize('NFC')].filter((c) => /[가-힣]/.test(c)) : [];
  const tsyl: TrackSyllable[] = sylJamo.map((s, k) => {
    const pron = compose(s.onset, s.vowel, s.coda) || `${s.onset ?? ''}${s.vowel}${s.coda ?? ''}`;
    const jamo: string[] = [];
    if (s.onset) jamo.push(s.onset);
    jamo.push(s.vowel);
    if (s.coda) jamo.push(s.coda);
    return { text: written.length === sylCount ? written[k]! : pron, pron, jamo, start: 0, end: 0, nucleus: [0, 0], word: s.word };
  });

  const pre = posePrefix(o);
  const segs = pre.segs;
  const firstSpeech = roles.find((r) => r.role !== 'pause');
  const t0 = firstSpeech ? firstSpeech.a.start : 0;
  const map = (x: number) => ms(pre.t + Math.max(0, x - t0) / o.speed);
  let lastEnd = pre.t;
  roles.forEach((r) => {
    if (r.a.end <= t0) return; // leading silence is replaced by the inhale
    let s = map(r.a.start);
    const e = map(r.a.end);
    if (s > lastEnd + 0.02) segs.push({ sym: '_', cls: s - lastEnd >= 0.25 ? 'longpause' : 'pause', role: 'pause', start: lastEnd, end: s, syl: -1 });
    else s = lastEnd; // close tiny gaps/overlaps
    if (e <= s) return;
    const j = r.a.jamo.trim();
    if (r.role === 'pause') {
      segs.push({ sym: '_', cls: e - s >= 0.25 ? 'longpause' : 'pause', role: 'pause', start: s, end: e, syl: -1 });
    } else if (r.role === 'nucleus') {
      const [glide, nucleus] = VOWEL_PARTS[j] ?? [null, j];
      if (glide) {
        const g = ms(s + Math.min(0.06 / o.speed, 0.4 * (e - s)));
        segs.push({ sym: glide, cls: 'glide', role: 'glide', start: s, end: g, syl: r.syl });
        s = g;
      }
      segs.push({ sym: nucleus, cls: 'vowel', role: 'nucleus', start: s, end: e, syl: r.syl });
    } else {
      const cls = CONSONANT_CLASS[j] ?? 'velar';
      if (r.role === 'onset' && ASPIRATED.has(j)) {
        const d = e - s;
        const asp = Math.min(Math.max(0.45 * d, 0.06 / o.speed), 0.09 / o.speed, 0.6 * d);
        const c = ms(e - asp);
        segs.push({ sym: j, cls, role: 'onset', start: s, end: c, syl: r.syl });
        segs.push({ sym: `${j}ʰ`, cls: 'aspiration', role: 'release', start: c, end: e, syl: r.syl });
      } else segs.push({ sym: j, cls, role: r.role, start: s, end: e, syl: r.syl });
    }
    lastEnd = e;
  });
  // drop trailing pauses
  while (segs.length > 2 && segs[segs.length - 1]!.role === 'pause') segs.pop();
  if (segs.length === 2) segs.push({ sym: '_', cls: 'longpause', role: 'pause', start: pre.t, end: ms(pre.t + 0.2), syl: -1 });
  return finish(segs, pre.t, o, { syllables: tsyl, text: text ?? tsyl.map((s) => s.text).join(''), pron: tsyl.map((s) => s.pron).join(''), question: !!text?.trim().endsWith('?') });
}

export function defaultPoses(p?: { startHold?: number; inhale?: number; endHold?: number }) {
  return { startHold: p?.startHold ?? POSES_S.startHold, inhale: p?.inhale ?? POSES_S.inhale, endHold: p?.endHold ?? POSES_S.endHold };
}
