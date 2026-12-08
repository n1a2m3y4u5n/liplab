import type { WordItem } from './bank';
import { contrastOf, distance, soundsSame } from './hangul';
import { shuffle } from './rand';

/**
 * L4 options: the said word plus up to three that differ from it by as little as possible. Minimal pairs (one sound
 * apart) come first, then words one syllable apart; anything that sounds the same as the answer or as another option
 * (입·잎, 배·베) is dropped, because no ear could tell them apart and the item would teach nothing.
 */
export type WordOptions = { options: string[]; answer: string };

export function pickDistractors(item: Pick<WordItem, 'word' | 'alts'>, n = 3, canHear: (w: string) => boolean = () => true): string[] {
  const pool = item.alts
    .filter((w) => w !== item.word)
    .map((w, i) => ({ w, i, d: Math.min(distance(item.word, w), 99), heard: canHear(w) ? 0 : 1 }))
    // closest first; among equals, one the learner can hear next to the answer; then the author's own order
    .sort((a, b) => a.d - b.d || a.heard - b.heard || a.i - b.i);
  const kept: string[] = [item.word];
  for (const x of pool) {
    if (kept.length > n) break;
    if (kept.some((s) => s === x.w || soundsSame(s, x.w))) continue;
    kept.push(x.w);
  }
  return kept.slice(1);
}

export function wordOptions(item: WordItem, r: () => number, canHear?: (w: string) => boolean, n = 3): WordOptions {
  return { answer: item.word, options: shuffle([item.word, ...pickDistractors(item, n, canHear)], r) };
}

/** What the learner should listen for, given what they picked: '첫소리 ㄸ · ㄷ' (null when it's more than one sound). */
export function wordContrast(answer: string, picked: string) {
  return answer === picked ? null : contrastOf(answer, picked);
}
