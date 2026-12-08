import { useCallback, useMemo, useRef, useState } from 'react';
import { easeAfterMiss } from '../listen/learner';
import type { Voice } from '../state/practice';
import { clipUrl, voicesFor } from './deck';
import type { PlanItem, Segment } from './plan';

export type { Voice };
export type Item = PlanItem & { retest?: boolean };
export type Outcome = {
  key: string; answer: string; picked: string; firstTry: boolean; retest: boolean; hinted: boolean; ms: number;
  at: number; options: string[]; contrast: string; voice: Voice; seg: Segment; snr?: number;
};

export { clipUrl };

export type Phase = 'ready' | 'answered-correct' | 'answered-retry';

/**
 * Runs one practice deck (built by session/plan): a miss re-queues a sound-only retest 2–3 items later in a
 * different recorded voice (02-learning-design §4.4).
 */
export function useSession(initialDeck: PlanItem[]) {
  const [deck, setDeck] = useState<Item[]>(initialDeck);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [picked, setPicked] = useState<string | null>(null);
  const [hinted, setHinted] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const shownAt = useRef(performance.now());
  const [startedAt] = useState(() => Date.now());

  const item = deck[index];
  const done = deck.length > 0 && index >= deck.length;

  const answer = useCallback((choice: string, snr?: number) => {
    if (phase !== 'ready' || !item) return;
    const ok = choice === item.answer;
    setPicked(choice);
    setPhase(ok ? 'answered-correct' : 'answered-retry');
    setOutcomes((o) => [...o, {
      key: item.key, answer: item.answer, picked: choice, firstTry: ok && !item.retest, retest: !!item.retest, hinted, ms: performance.now() - shownAt.current,
      at: Date.now(), options: item.options, contrast: item.contrast, voice: item.voice, seg: item.seg, snr,
    }]);
    if (!ok && !item.retest) {
      const vs = voicesFor(item.answer);
      const other = vs.find((v) => v !== item.voice) ?? item.voice;
      setDeck((d) => {
        const at = Math.min(d.length, index + 3);
        const copy = [...d];
        copy.splice(at, 0, { ...item, key: `${item.key}r`, retest: true, voice: other });
        return easeAfterMiss(copy, index, (x) => x.answer === item.answer); // a model-chosen deck: an easier card next
      });
    }
  }, [phase, item, hinted, index]);

  const next = useCallback(() => {
    setIndex((i) => i + 1);
    setPhase('ready');
    setPicked(null);
    setHinted(false);
    shownAt.current = performance.now();
  }, []);

  const stats = useMemo(() => {
    const first = outcomes.filter((o) => !o.retest);
    const correctFirst = first.filter((o) => o.firstTry).length;
    const retests = outcomes.filter((o) => o.retest);
    const retestOk = retests.filter((o) => o.picked === o.answer).length;
    return { items: first.length, correctFirst, retests: retests.length, retestOk };
  }, [outcomes]);

  return { deck, item, index, done, phase, picked, answer, next, hinted, setHinted, outcomes, stats, total: deck.length, startedAt };
}
