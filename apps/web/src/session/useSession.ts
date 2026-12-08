import { useCallback, useMemo, useRef, useState } from 'react';
import clips from '../data/devClips.json';

export type Voice = 'f1' | 'm1' | 'f2' | 'm2';
export type Item = {
  key: string;
  answer: string;
  options: string[];
  voice: Voice;
  contrast: string;
  retest?: boolean;
};
export type Outcome = { key: string; answer: string; picked: string; firstTry: boolean; retest: boolean; hinted: boolean; ms: number };

type ClipIndex = Record<string, Partial<Record<Voice, { id: string; ms: number }>>>;
const CLIPS = clips as ClipIndex;

export function clipUrl(text: string, voice: Voice): string | null {
  const c = CLIPS[text]?.[voice] ?? Object.values(CLIPS[text] ?? {})[0];
  return c ? `/dev-sound/${c.id}.ogg` : null;
}

const SETS: { contrast: string; options: string[] }[] = [
  { contrast: 'ㅅ·ㅈ·ㅊ', options: ['사', '자', '차'] },
  { contrast: 'ㅅ·ㅈ·ㅊ', options: ['소', '조', '초'] },
  { contrast: 'ㅅ·ㅈ·ㅊ', options: ['시', '지', '치'] },
  { contrast: 'ㅅ·ㅆ·ㅉ', options: ['사', '싸', '짜'] },
];
const VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2'];

export function buildDeck(n: number): Item[] {
  const out: Item[] = [];
  let last = '';
  for (let i = 0; i < n; i++) {
    const set = SETS[i % SETS.length];
    let answer = set.options[(i * 7 + 3) % set.options.length];
    if (answer === last) answer = set.options[(set.options.indexOf(answer) + 1) % set.options.length];
    last = answer;
    out.push({ key: `t${i}`, answer, options: set.options, voice: VOICES[(i * 3) % VOICES.length], contrast: set.contrast });
  }
  return out;
}

export type Phase = 'ready' | 'answered-correct' | 'answered-retry';

/**
 * Prototype session engine: a deck with sound-only retests re-queued 2–3 items after a miss
 * (02-learning-design §4.4). The real adaptive engine (weighted up-down, Elo, FSRS) lives server-side.
 */
export function useSession(total = 12) {
  const [deck, setDeck] = useState<Item[]>(() => buildDeck(total));
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [picked, setPicked] = useState<string | null>(null);
  const [hinted, setHinted] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const shownAt = useRef(performance.now());

  const item = deck[index];
  const done = index >= deck.length;

  const answer = useCallback((choice: string) => {
    if (phase !== 'ready' || !item) return;
    const ok = choice === item.answer;
    setPicked(choice);
    setPhase(ok ? 'answered-correct' : 'answered-retry');
    setOutcomes((o) => [...o, { key: item.key, answer: item.answer, picked: choice, firstTry: ok && !item.retest, retest: !!item.retest, hinted, ms: performance.now() - shownAt.current }]);
    if (!ok && !item.retest) {
      // sound-only retest 2–3 items later
      setDeck((d) => {
        const at = Math.min(d.length, index + 3);
        const copy = [...d];
        copy.splice(at, 0, { ...item, key: `${item.key}r`, retest: true, voice: VOICES[(VOICES.indexOf(item.voice) + 1) % VOICES.length] });
        return copy;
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

  return { deck, item, index, done, phase, picked, answer, next, hinted, setHinted, outcomes, stats, total: deck.length };
}
