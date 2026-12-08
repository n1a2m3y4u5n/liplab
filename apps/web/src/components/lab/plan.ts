import { SETS, genderPref, pickVoice, setById, VOICE_LABEL, type Voice } from './sets';
import { shuffleNoRepeat } from './stats';
import type { Rec, Settings } from './store';

export type Item = {
  set: string; syllable: string; options: string[]; source: 'A' | 'B'; voice: string; voiceKey: Voice | null; rep: number;
};

export const REPS = 2;

export function speakerLabel(s: Settings, id: string) {
  return s.speakers.find((x) => x.id === id)?.label ?? id;
}

/** 고른 묶음 × 글자 × 있는 소스 × 2회. 소스가 없는 글자는 빠져요. */
export function buildItems(s: Settings, recs: Rec[]): Item[] {
  const have = new Set(recs.filter((r) => r.speaker === s.testSpeaker).map((r) => r.syllable));
  const label = speakerLabel(s, s.testSpeaker);
  const pref = genderPref(label);
  const out: Item[] = [];
  for (const sid of s.sets) {
    const set = setById(sid);
    if (!set) continue;
    for (const g of set.groups) {
      for (const syl of g) {
        const v = pickVoice(syl, pref);
        for (let rep = 1; rep <= REPS; rep++) {
          if (v) out.push({ set: sid, syllable: syl, options: g, source: 'A', voice: `기계 ${VOICE_LABEL[v]}`, voiceKey: v, rep });
          if (have.has(syl)) out.push({ set: sid, syllable: syl, options: g, source: 'B', voice: label, voiceKey: null, rep });
        }
      }
    }
  }
  return out;
}

export function planTrials(s: Settings, recs: Rec[], seed: number): Item[] {
  return shuffleNoRepeat(buildItems(s, recs), seed);
}

export const setLabel = (id: string) => setById(id)?.label ?? id;
export const SET_IDS = SETS.map((x) => x.id);
