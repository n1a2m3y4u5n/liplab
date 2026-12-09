import { HOLD_START, holdStep, isMastered, ewmaUpdate, type Hold } from '@liplab/engine';
import { LADDER } from '../session/plan';
import { listeningOnly, targetPhoneme, type SessionLog } from '../state/practice';

/**
 * 익숙한 짝(대비) 세기: 나·기록·오늘이 대표 숫자로 쓰는 '익숙한 짝 N개', '익숙한 짝 0/3'(언어재활사·학습과학 3차 채점).
 * 소리 하나가 아니라 짝 단위로 센다: 마/사에서 ㅅ를 잘 골랐다고 사/자가 익숙한 것은 아니다. 규칙은 소리와 같다
 * (엔진 isMastered: 최근 가중 정답 85 이상, 8번 이상, 목소리 둘 이상, 한 번 미끄러져도 바로 내려가지 않음).
 *
 * - 짝: 사다리 단계 묶음 안의 두 소리씩(음절 수 묶음 배/배추처럼 소리 하나로 가를 수 없는 것은 뺀다). 셋 묶음 사/자/차는
 *   사/자, 사/차, 자/차 세 짝이다.
 * - 첫 시도(다시 듣기 아님) 하나가 시험하는 짝: 답과 보기의 다른 소리 하나씩. 맞히면 그 짝들 모두 맞음, 틀리면 실제로
 *   고른 쪽과의 짝만 틀림(그 짝을 헷갈린 것이다. 복습 카드와 같은 생각, session/review).
 * - 아무것도 저장하지 않는다. 연습 기록에서 매번 다시 센다.
 */
export type PairState = 'familiar' | 'practicing' | 'new';
export type PairInfo = { key: string; pair: [string, string]; steps: string[] };
export type PairStat = PairInfo & { state: PairState; n: number; familiarAt: number | null };

const keyOf = (a: string, b: string) => (a < b ? `${a}/${b}` : `${b}/${a}`);

/** 사다리의 모든 짝(가나다순 키 '마/사'), 짝이 나오는 단계 id들과 함께 */
export const LADDER_PAIRS: PairInfo[] = (() => {
  const m = new Map<string, PairInfo>();
  for (const step of LADDER) {
    for (const set of step.sets) {
      for (let i = 0; i < set.length; i++) {
        for (let j = i + 1; j < set.length; j++) {
          const a = set[i]!;
          const b = set[j]!;
          const ia = targetPhoneme(a, [a, b]);
          const ib = targetPhoneme(b, [a, b]);
          if (!ia || !ib || ia === ib) continue;
          const key = keyOf(a, b);
          const e = m.get(key) ?? { key, pair: (a < b ? [a, b] : [b, a]) as [string, string], steps: [] };
          if (!e.steps.includes(step.id)) e.steps.push(step.id);
          m.set(key, e);
        }
      }
    }
  }
  return [...m.values()];
})();
const BY_KEY = new Map(LADDER_PAIRS.map((p) => [p.key, p]));

type Acc = { raw: number; n: number; talkers: Set<string>; retests: boolean[]; hinted: boolean; hold: Hold; familiarAt: number | null };

/** 짝마다 지금 상태. 들어 본 적 없는 짝은 'new'(n 0) */
export function pairMastery(sessions: SessionLog[]): Map<string, PairStat> {
  const acc = new Map<string, Acc>();
  const get = (k: string) => {
    let a = acc.get(k);
    if (!a) acc.set(k, (a = { raw: 0, n: 0, talkers: new Set(), retests: [], hinted: false, hold: HOLD_START, familiarAt: null }));
    return a;
  };
  const ordered = listeningOnly(sessions).map((s, i) => [s, i] as const).sort((a, b) => a[0].startedAt - b[0].startedAt || a[1] - b[1]);
  for (const [s] of ordered) {
    const touched = new Set<string>();
    for (const t of [...s.trials].sort((a, b) => a.at - b.at)) {
      if (!t.options.includes(t.answer)) continue;
      // 이 문항이 시험하는 짝: 답 + 보기의 다른 소리 하나씩(사다리에 있는 짝만)
      const keys = t.options.filter((o) => o !== t.answer).map((o) => keyOf(t.answer, o)).filter((k) => BY_KEY.has(k));
      for (const k of keys) {
        const a = get(k);
        if (t.retest) {
          a.retests.push(t.correct);
          touched.add(k);
          continue;
        }
        // 틀린 문항은 실제로 고른 쪽과의 짝만 틀림으로 센다
        if (!t.correct && k !== keyOf(t.answer, t.picked)) continue;
        const u = ewmaUpdate(a.raw, a.n, t.correct && !t.hinted ? 1 : 0);
        a.raw = u.raw;
        a.n = u.n;
        a.talkers.add(t.voice);
        a.hinted ||= t.hinted;
        touched.add(k);
      }
    }
    // 연습 하나가 끝날 때 규칙을 본다(소리의 익숙해짐과 같은 자리, state/practice phonemeMastery)
    for (const k of touched) {
      const a = acc.get(k)!;
      const was = a.hold.familiar;
      a.hold = holdStep(a.hold, isMastered(a.raw, a.n, [...a.talkers], a.retests, a.hinted));
      if (a.hold.familiar && !was) a.familiarAt = s.endedAt;
      if (!a.hold.familiar) a.familiarAt = null;
    }
  }
  const out = new Map<string, PairStat>();
  for (const p of LADDER_PAIRS) {
    const a = acc.get(p.key);
    out.set(p.key, { ...p, n: a?.n ?? 0, state: !a || a.n === 0 ? 'new' : a.hold.familiar ? 'familiar' : 'practicing', familiarAt: a?.familiarAt ?? null });
  }
  return out;
}

/** 익숙한 짝 수(모든 단계) */
export const familiarPairs = (stats: Map<string, PairStat>) => [...stats.values()].filter((s) => s.state === 'familiar').length;

/** 한 단계(수업)의 짝: 익숙한 수 / 전체('익숙한 짝 0/3') */
export function stepPairs(stats: Map<string, PairStat>, stepId: string): { familiar: number; total: number } {
  const mine = [...stats.values()].filter((s) => s.steps.includes(stepId));
  return { familiar: mine.filter((s) => s.state === 'familiar').length, total: mine.length };
}

/**
 * 보기 수(언어재활사 3차 채점 '보기 수 2→3'): 듣기 연습 첫 연습과 마지막 연습에서 가장 많이 나온 보기 개수.
 * 익숙한 짝은 셋 묶음으로 넓혀 낸다(session/deck widerSet). 듣기 연습이 없으면 null.
 */
export function optionsSpan(sessions: SessionLog[]): { from: number; to: number } | null {
  const ls = listeningOnly(sessions).filter((s) => s.trials.some((t) => !t.retest)).sort((a, b) => a.startedAt - b.startedAt);
  if (!ls.length) return null;
  const mode = (s: SessionLog) => {
    const n = new Map<number, number>();
    for (const t of s.trials) if (!t.retest) n.set(t.options.length, (n.get(t.options.length) ?? 0) + 1);
    // 같은 수면 큰 쪽(넓혀 낸 묶음이 반만 섞여도 오른 것으로)
    return [...n.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
  };
  return { from: mode(ls[0]!), to: mode(ls[ls.length - 1]!) };
}
