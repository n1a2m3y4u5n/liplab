import { useCallback, useMemo, useRef, useState } from 'react';
import { easeAfterMiss } from '../listen/learner';
import type { Voice } from '../state/practice';
import { clipUrl, voicesFor } from './deck';
import type { PlanItem, Segment } from './plan';

export type { Voice };
export type Item = PlanItem & { retest?: boolean };
/** `unsure`: '모르겠어요'(session/unsure). 고른 보기가 없어(`picked`가 '') 헷갈린 짝이 되지 않는다 */
export type Outcome = {
  key: string; answer: string; picked: string; firstTry: boolean; retest: boolean; hinted: boolean; ms: number;
  at: number; options: string[]; contrast: string; voice: Voice; seg: Segment; snr?: number; unsure?: true;
};

export { clipUrl };

export type Phase = 'ready' | 'answered-correct' | 'answered-retry' | 'answered-unsure';

/**
 * 연습 한 벌(session/plan이 만든다)을 진행한다. 놓친 답이나 '모르겠어요'는 2~3문항 뒤에 다른 목소리로 소리만 다시
 * 듣기를 넣는다(02-learning-design §4.4). 다시 듣기에는 '모르겠어요'가 없다: 이미 정답을 들었으니 직접 고르게 한다.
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

  /** `choice`가 null이면 '모르겠어요'(첫 시도에서만) */
  const answer = useCallback((choice: string | null, snr?: number) => {
    if (phase !== 'ready' || !item) return;
    if (choice === null && item.retest) return;
    const ok = choice === item.answer;
    setPicked(choice);
    setPhase(choice === null ? 'answered-unsure' : ok ? 'answered-correct' : 'answered-retry');
    setOutcomes((o) => [...o, {
      key: item.key, answer: item.answer, picked: choice ?? '', firstTry: ok && !item.retest, retest: !!item.retest, hinted, ms: performance.now() - shownAt.current,
      at: Date.now(), options: item.options, contrast: item.contrast, voice: item.voice, seg: item.seg, snr, ...(choice === null ? { unsure: true as const } : {}),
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
    const first = outcomes.filter((o) => !o.retest && !o.unsure);
    const correctFirst = first.filter((o) => o.firstTry).length;
    const retests = outcomes.filter((o) => o.retest);
    const retestOk = retests.filter((o) => o.picked === o.answer).length;
    return { items: first.length, correctFirst, retests: retests.length, retestOk, unsure: outcomes.filter((o) => o.unsure).length };
  }, [outcomes]);

  return { deck, item, index, done, phase, picked, answer, next, hinted, setHinted, outcomes, stats, total: deck.length, startedAt };
}
