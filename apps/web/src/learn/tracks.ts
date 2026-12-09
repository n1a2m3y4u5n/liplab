import { useMemo } from 'react';
import { UNITS, type UnitId } from '../data/curriculum';
import { LADDER, todayPlan, type Plan } from '../session/plan';
import { useLipsPlayed } from '../state/lips';
import { useOpened } from '../state/opened';
import { usePractice, type SessionLog } from '../state/practice';
import { useProfile } from '../state/profile';
import { contrastRecord, ladderStats } from '../state/records';
import { pairMastery, stepPairs, type PairStat } from './pairs';
import { useSpeakDone } from '../state/speakDone';
import { isBuilt, unitStatus } from '../screens/practice/units/status';
import {
  LADDER_LEVEL, LISTEN_LEVELS, finish, level, lipsTrack, listenAt, soon, speakTrack, talkTrack,
  type Item, type ItemState, type TrackId, type TrackView,
} from './core';

export * from './core';

/**
 * 학습 탭의 전부(결정 0018): 듣기는 사다리 단계와 단원(소리 자료가 드는 계산)까지. 학습 탭과 오늘 화면의
 * '다른 학습 고르기'(따로 불러옴)가 읽는다. 오늘 화면의 큰 추천 판은 가벼운 core.ts의 useRecommend를 쓴다.
 */

const PAIR_STATE: Record<PairStat['state'], ItemState> = { familiar: 'done', practicing: 'doing', new: 'new' };

function listenTrack(plan: Plan, sessions: SessionLog[], entry: number): TrackView {
  const steps = ladderStats(sessions, plan, entry);
  const pairs = pairMastery(sessions);
  /**
   * 사다리 수업 하나: 진도는 짝 단위(학습과학 3차 채점 4번 '익숙한 짝 0/3', 언어재활사 3차 채점 3번). 셈은 오늘·나·기록과
   * 같은 learn/pairs(stepPairs). 짝이 모두 익숙하면 '익숙해요', 한 번이라도 들었으면 '익숙한 짝 n/m'.
   * 아직 익숙하지 않은 짝 중 첫 시도가 가장 낮은 짝은 학습 탭 펼친 단계에 한 줄로 보인다.
   */
  const stepItem = (i: number): Item => {
    const s = steps[i]!;
    const mine = [...pairs.values()].filter((p) => p.steps.includes(s.step.id));
    const sp = stepPairs(pairs, s.step.id);
    const heard = mine.some((p) => p.n > 0);
    const lows = mine
      .filter((p) => p.state !== 'familiar')
      .map((p) => ({ p, r: contrastRecord(sessions, p.pair) }))
      .filter(({ r }) => r.n > 0)
      .map(({ p, r }) => ({ label: p.key, acc: r.k / r.n, n: r.n }))
      .sort((a, b) => a.acc - b.acc || b.n - a.n);
    const ps = { got: sp.familiar, of: sp.total, low: lows[0] ? { label: lows[0].label, acc: lows[0].acc } : undefined, parts: mine.map((p) => ({ label: p.key, state: PAIR_STATE[p.state] })) };
    const state: ItemState = ps.of > 0 && ps.got === ps.of ? 'done' : s.sessions > 0 || heard ? 'doing' : 'new';
    const count = `익숙한 짝 ${ps.got}/${ps.of}`;
    return {
      key: `step:${s.step.id}`,
      title: s.step.title,
      detail: s.step.where ?? '',
      tag: s.step.focus,
      mark: s.step.focus,
      to: i === plan.stepIndex ? '/session/today' : `/session/today?step=${s.step.id}`,
      state,
      stateText: state === 'done' ? '익숙해짐' : state === 'doing' ? count : `짝 ${ps.of}개`,
      value: state === 'done' ? '익숙해요' : state === 'doing' ? count : '',
      got: ps.got,
      of: ps.of,
      low: ps.low,
      parts: ps.parts,
      counts: true,
    };
  };
  const unitItem = (u: UnitId): Item => {
    const meta = UNITS.find((x) => x.id === u)!;
    if (!isBuilt(u)) {
      // 모음·자음 단원은 아직 따로 연습 화면이 없다: 짝 목록과 오늘 연습에서 들은 기록을 본다
      return { key: `unit:${u}`, title: `${meta.title} 짝 전체`, detail: '어떤 짝을 듣는지, 내 기록', to: `/practice/listen/${u}`, state: 'new', stateText: '목록', value: '', counts: false };
    }
    const st = unitStatus(u, sessions);
    if (st.stepsOpen === 0) return soon(`unit:${u}`, meta.title, meta.summary);
    const state: ItemState = st.familiar === st.steps ? 'done' : st.practised ? 'doing' : 'new';
    // 단원 안의 갈래는 화면에서 '연습'이라 부른다(같이 쓰는 이름: 단계는 학습 탭 1~6, 수업은 단계 안의 줄)
    const count = `익숙한 연습 ${st.familiar}/${st.steps}`;
    return {
      key: `unit:${u}`,
      title: meta.title,
      detail: meta.summary,
      mark: meta.glyph,
      to: `/practice/listen/${u}`,
      state,
      stateText: state === 'done' ? '익숙해짐' : state === 'doing' ? count : `연습 ${st.steps}가지`,
      value: state === 'done' ? '익숙해요' : state === 'doing' ? count : '',
      got: st.familiar,
      of: st.steps,
      counts: true,
    };
  };
  const levels = LISTEN_LEVELS.map((L, li) =>
    level(li + 1, L.title, L.what, [
      ...LADDER.flatMap((s, i) => (LADDER_LEVEL[s.id] === li ? [stepItem(i)] : [])),
      ...L.units.map(unitItem),
    ]),
  );
  // 지금 단계: 오늘 연습(사다리 단계)이 든 단계. 사다리를 다 익혀도 오늘 연습은 마지막 단계를 이어 가므로 같은 규칙
  const at = listenAt(plan);
  const next = levels.flatMap((l) => l.items).find((i) => i.to === '/session/today') ?? null;
  return finish('listen', levels, at, next);
}

/* ── 모두 ─────────────────────────────────────────────────────── */

export type Learn = { plan: Plan; tracks: Record<TrackId, TrackView>; recommended: TrackId };

export function useLearn(): Learn {
  const sessions = usePractice((s) => s.sessions);
  const band = useProfile((p) => p.band);
  const minutes = useProfile((p) => p.minutes);
  const audiogram = useProfile((p) => p.audiogram);
  const device = useProfile((p) => p.device);
  const played = useLipsPlayed();
  const opened = useOpened();
  const spoken = useSpeakDone();
  return useMemo(() => {
    const now = Date.now();
    const plan = todayPlan({ band, minutes, audiogram, device }, sessions, now);
    const entry = todayPlan({ band, minutes }, [], now).stepIndex;
    const tracks: Record<TrackId, TrackView> = {
      listen: listenTrack(plan, sessions, entry),
      lips: lipsTrack(sessions, played),
      speak: speakTrack(spoken),
      talk: talkTrack(opened),
    };
    // 시작점 0('눈으로 먼저')이면 독화부터, 그 밖에는 오늘의 듣기 연습
    const recommended: TrackId = plan.listening ? 'listen' : 'lips';
    return { plan, tracks, recommended };
  }, [sessions, band, minutes, audiogram, device, played, opened, spoken]);
}
