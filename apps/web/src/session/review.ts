import { AGAIN, HARD, State, grade, newCard, retrievability, reviewCard, type Card } from '@liplab/engine';
import { listeningOnly, type SessionLog } from '../state/practice';

/**
 * Spaced review of confused pairs (02-learning-design §4.4, engine FSRS-6 = the API scheduler).
 *
 * A card is a pair of syllables the learner mixed up ('조' heard as '소' → card 소·조). Nothing is stored:
 * the cards are rebuilt by replaying the listening log, so they can never drift from what actually happened.
 *
 * Replay rules
 * - A first-try miss creates the card (rated Again) or lapses it.
 * - Any later first-try item that tests the pair (both syllables among the options, the answer one of them)
 *   reviews it: Learning/Relearning cards on every encounter (same-session steps), Review cards only once they
 *   are due — extra exposure in between is practice, not a scheduled recall, so it doesn't inflate stability.
 * - Grade = engine `grade(correct, replays=0, ms, session median ms)`: slow-but-right is Hard; a wrong pick outside
 *   the pair is Hard too (the pair wasn't confused, the sound still wasn't recognised).
 * - Retests (sound-only second tries) are feedback, not recall: ignored.
 */
export type PairCard = {
  key: string;
  pair: [string, string];
  card: Card;
  /** first-try misses of this pair, all time */
  lapses: number;
  /** the most recent miss, in the direction it happened */
  lastMiss: { answer: string; picked: string; at: number };
};

const keyOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function reviewCards(sessions: SessionLog[]): PairCard[] {
  const cards = new Map<string, PairCard>();
  for (const log of listeningOnly(sessions).sort((a, b) => a.startedAt - b.startedAt)) {
    const first = log.trials.filter((t) => !t.retest).sort((a, b) => a.at - b.at);
    const med = median(first.map((t) => t.ms));
    for (const t of first) {
      const missKey = t.correct ? null : keyOf(t.answer, t.picked);
      // reviews of cards this item tests (the miss itself is handled below)
      for (const c of cards.values()) {
        if (c.key === missKey) continue;
        const [a, b] = c.pair;
        if (!t.options.includes(a) || !t.options.includes(b) || (t.answer !== a && t.answer !== b)) continue;
        if (c.card.state === State.Review && t.at < c.card.due) continue;
        // (a miss *within* the pair is its lapse, below.) Wrong to a third option: the pair itself wasn't confused,
        // but the item wasn't recognised either → Hard, not Again.
        c.card = reviewCard(c.card, t.correct ? grade(true, 0, t.ms, med) : HARD, t.at);
      }
      if (missKey) {
        const [a, b] = missKey.split('|') as [string, string];
        const prev = cards.get(missKey);
        const card = reviewCard(prev?.card ?? newCard(t.at), AGAIN, t.at);
        cards.set(missKey, {
          key: missKey,
          pair: [a, b],
          card,
          lapses: (prev?.lapses ?? 0) + 1,
          lastMiss: { answer: t.answer, picked: t.picked, at: t.at },
        });
      }
    }
  }
  return [...cards.values()];
}

/**
 * Cards due at `now`, most urgent first: still-learning pairs (missed recently) before scheduled reviews, then the
 * ones most likely forgotten (lowest retrievability).
 */
export function dueReview(sessions: SessionLog[], now: number): PairCard[] {
  return reviewCards(sessions)
    .filter((c) => c.card.due <= now)
    .sort((x, y) => {
      const lx = x.card.state === State.Review ? 1 : 0;
      const ly = y.card.state === State.Review ? 1 : 0;
      return lx - ly || retrievability(x.card, now) - retrievability(y.card, now) || y.lapses - x.lapses;
    });
}

/** When the next pair comes due (for "다음 복습" copy); null when nothing is scheduled. */
export function nextReviewAt(sessions: SessionLog[], now: number): number | null {
  const later = reviewCards(sessions).map((c) => c.card.due).filter((d) => d > now);
  return later.length ? Math.min(...later) : null;
}

const DAY = 86_400_000;
const dayStart = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/**
 * 다음에 다시 나올 짝(학습과학 3차 채점: '잊을 때쯤 다시 나온다'). 가장 가까운 날에 다시 나올 짝들과 그날의 이름
 * ('내일', '모레', 'n일 뒤'). 오늘 화면과 마침 화면이 같이 쓴다(예전에는 두 곳에 같은 계산이 따로 있었다). 없으면 null.
 */
export type NextReview = { when: string; gap: number; n: number; pair: [string, string] };
export function nextReview(sessions: SessionLog[], now: number): NextReview | null {
  const later = reviewCards(sessions).filter((c) => c.card.due > now).sort((a, b) => a.card.due - b.card.due);
  if (!later.length) return null;
  const day = dayStart(later[0]!.card.due);
  const same = later.filter((c) => dayStart(c.card.due) === day);
  const gap = Math.round((day - dayStart(now)) / DAY);
  const when = gap <= 0 ? '오늘 조금 뒤' : gap === 1 ? '내일' : gap === 2 ? '모레' : `${gap}일 뒤`;
  return { when, gap, n: same.length, pair: same[0]!.pair };
}
