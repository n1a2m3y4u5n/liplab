import { useMemo } from 'react';
import { UNITS, type UnitId } from '../data/curriculum';
import { LADDER, todayPlan, type Plan } from '../session/plan';
import { useLipsPlayed } from '../state/lips';
import { useOpened } from '../state/opened';
import { usePractice, type SessionLog } from '../state/practice';
import { useProfile } from '../state/profile';
import { ladderStats } from '../state/records';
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

function listenTrack(plan: Plan, sessions: SessionLog[], entry: number): TrackView {
  const steps = ladderStats(sessions, plan, entry);
  const stepItem = (i: number): Item => {
    const s = steps[i]!;
    const all = s.phonemes.length;
    const state: ItemState = all > 0 && s.familiar === all ? 'done' : s.sessions > 0 ? 'doing' : 'new';
    return {
      key: `step:${s.step.id}`,
      title: s.step.title,
      detail: s.step.where ?? '',
      tag: s.step.focus,
      to: i === plan.stepIndex ? '/session/today' : `/session/today?step=${s.step.id}`,
      state,
      stateText: state === 'done' ? '익숙해짐' : state === 'doing' ? `연습 중 ${s.familiar}/${all}` : '처음',
      counts: true,
    };
  };
  const unitItem = (u: UnitId): Item => {
    const meta = UNITS.find((x) => x.id === u)!;
    if (!isBuilt(u)) {
      // 모음·자음 단원은 아직 따로 연습 화면이 없다: 짝 목록과 오늘 연습에서 들은 기록을 본다
      return { key: `unit:${u}`, title: `${meta.title} 짝 전체`, detail: '어떤 짝을 듣는지, 내 기록', to: `/practice/listen/${u}`, state: 'new', stateText: '목록', counts: false };
    }
    const st = unitStatus(u, sessions);
    if (st.stepsOpen === 0) return soon(`unit:${u}`, meta.title, meta.summary);
    const state: ItemState = st.familiar === st.steps ? 'done' : st.practised ? 'doing' : 'new';
    return {
      key: `unit:${u}`,
      title: meta.title,
      detail: meta.summary,
      to: `/practice/listen/${u}`,
      state,
      stateText: state === 'done' ? '익숙해짐' : state === 'doing' ? `${st.familiar}/${st.steps}단계 익숙해짐` : `${st.steps}단계`,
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
  return useMemo(() => {
    const now = Date.now();
    const plan = todayPlan({ band, minutes, audiogram, device }, sessions, now);
    const entry = todayPlan({ band, minutes }, [], now).stepIndex;
    const tracks: Record<TrackId, TrackView> = {
      listen: listenTrack(plan, sessions, entry),
      lips: lipsTrack(sessions, played),
      speak: speakTrack(opened),
      talk: talkTrack(opened),
    };
    // 시작점 0('눈으로 먼저')이면 독화부터, 그 밖에는 오늘의 듣기 연습
    const recommended: TrackId = plan.listening ? 'listen' : 'lips';
    return { plan, tracks, recommended };
  }, [sessions, band, minutes, audiogram, device, played, opened]);
}
