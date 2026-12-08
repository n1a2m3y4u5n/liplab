import type { TrialLog } from '../state/practice';
import { isSynth } from './bank';
import type { Card } from './deck';
import { keyScore, logWord, type KeyScore } from './keywords';
import { groupScore, logReading, near, type NumberScore } from './numbers';

/**
 * Answers → practice-log trials, in the shape the server accepts (sync `checkSession`): one trial per decision. A word
 * is one decision; a sentence is one per keyword the options varied; a number is one per group (hour, minute…); a pick
 * (L0, L1) is one decision whose options are the answer keys shown.
 * `contrast` is the item id (+ '.k' for the keyword or group), so progress can regroup trials into items.
 */
export type Answer =
  | { kind: 'word'; picked: string }
  | { kind: 'sentence'; picked: number }
  | { kind: 'number'; picked: number }
  | { kind: 'typed'; heard: (number | null)[] }
  | { kind: 'pick'; picked: number };

/** `snr`: the speech-to-babble level the item was played at (L6 소음), logged on each of its trials. */
export type Outcome = { card: Card; answer: Answer; at: number; ms: number; hinted: boolean; snr?: number };

export type Scored =
  | { kind: 'word'; ok: boolean; picked: string }
  | { kind: 'sentence'; ok: boolean; score: KeyScore; picked: number }
  | { kind: 'number'; ok: boolean; score: NumberScore; heard: (number | null)[]; picked: number | null }
  | { kind: 'pick'; ok: boolean; picked: number };

export function score(card: Card, a: Answer): Scored {
  const c = card.choice;
  if (c.kind === 'word' && a.kind === 'word') return { kind: 'word', ok: a.picked === c.answer, picked: a.picked };
  if (c.kind === 'pick' && a.kind === 'pick') return { kind: 'pick', ok: a.picked === c.answer, picked: a.picked };
  if (c.kind === 'sentence' && a.kind === 'sentence') {
    const s = keyScore(c.options[c.answer].heard, c.options[a.picked].heard);
    return { kind: 'sentence', ok: s.all, score: s, picked: a.picked };
  }
  if (c.kind === 'number' && card.item.kind === 'number') {
    const heard = a.kind === 'typed' ? a.heard : a.kind === 'number' ? c.options[a.picked].values : [];
    const s = groupScore(card.item, heard);
    return { kind: 'number', ok: s.all, score: s, heard, picked: a.kind === 'number' ? a.picked : null };
  }
  throw new Error(`answer ${a.kind} does not fit a ${c.kind} card`);
}

const distinct = (xs: string[]) => [...new Set(xs)];

export function trialsFor(o: Outcome): TrialLog[] {
  const { card, answer: a } = o;
  const base = { at: o.at, retest: !!card.retest, hinted: o.hinted, ms: Math.round(o.ms), voice: isSynth(card.item) ? ('synth' as const) : card.voice, ...(o.snr !== undefined ? { snr: o.snr } : {}) };
  const c = card.choice;
  const it = card.item;
  if (c.kind === 'pick' && a.kind === 'pick') {
    const answer = c.options[c.answer]!;
    const picked = c.options[a.picked]!;
    return [{ ...base, contrast: it.id, options: [...c.options], answer, picked, correct: answer === picked }];
  }
  if (c.kind === 'word' && a.kind === 'word') {
    return [{ ...base, contrast: it.id, options: [...c.options], answer: c.answer, picked: a.picked, correct: a.picked === c.answer }];
  }
  if (c.kind === 'sentence' && a.kind === 'sentence') {
    const said = c.options[c.answer].heard;
    const got = c.options[a.picked].heard;
    const out: TrialLog[] = [];
    said.forEach((w, k) => {
      const options = distinct(c.options.map((op) => logWord(op.heard[k]) ?? ''));
      const answer = logWord(w);
      const picked = logWord(got[k]);
      if (options.length < 2 || options.includes('') || !answer || !picked) return; // not a decision this time
      out.push({ ...base, contrast: `${it.id}.${k + 1}`, options, answer, picked, correct: answer === picked });
    });
    return out;
  }
  if (c.kind === 'number' && it.kind === 'number') {
    const out: TrialLog[] = [];
    it.groups.forEach((g, gi) => {
      const answer = logReading(g, g.value);
      if (a.kind === 'number') {
        const options = distinct(c.options.map((op) => logReading(g, op.values[gi])));
        if (options.length < 2) return;
        const picked = logReading(g, c.options[a.picked].values[gi]);
        out.push({ ...base, contrast: `${it.id}.${gi + 1}`, options, answer, picked, correct: answer === picked });
      } else if (a.kind === 'typed') {
        const picked = logReading(g, a.heard[gi] ?? null);
        const foil = near(g).map((v) => logReading(g, v)).find((x) => x !== answer) ?? '다른수';
        const options = picked === answer ? [answer, foil] : [answer, picked];
        out.push({ ...base, contrast: `${it.id}.${gi + 1}`, options, answer, picked, correct: answer === picked });
      }
    });
    return out;
  }
  return [];
}
