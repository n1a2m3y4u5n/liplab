import { useMemo } from 'react';
import { familiarPairs, pairMastery, stepPairs } from '../../learn/pairs';
import { TRACK_IDS, useLearn, type Item, type Learn, type TrackId } from '../../learn/tracks';
import { reviewCards } from '../../session/review';
import { thisWeek, usePractice, type SessionLog } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { lipsNow } from './live';

/** 오늘 화면(과 시안 셋)이 같이 쓰는 오늘의 값: 추천 종류, 종류마다 지금 단계·다음 할 것·시작 주소·시작 버튼 말·권하는 이유 */
export type TrackNow = {
  id: TrackId;
  name: string;
  /** '3단계 자음' */
  where: string;
  /** 지금 할 것의 이름(큰 글자) */
  title: string;
  /** 한 줄: 무엇을 하는지 */
  line: string;
  /** 왜 지금 이걸 하는지(추천 종류는 계획의 이유, 나머지는 진척) */
  why: string;
  to: string;
  go: string;
  done: number;
  total: number;
  item: Item | null;
};

export function useConcept() {
  const learn = useLearn();
  const name = useProfile((p) => p.label);
  const sessions = usePractice((s) => s.sessions);
  const onboardedAt = useProfile((p) => p.onboardedAt);
  // 이번 주는 시작점 체크(옛 기록은 첫 연습)부터 센다
  const since = onboardedAt ?? (sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : null);
  const week = useMemo(() => thisWeek(sessions, Date.now(), since ?? Date.now()), [sessions, since]);
  const days = week.filter((d) => (d.minutes ?? 0) > 0).length;
  const todayMin = Math.round(week.find((d) => d.today)?.minutes ?? 0);
  const met = todayMin >= learn.plan.minutes;
  const now = useMemo(() => tracksNow(learn, met), [learn, met]);
  const tomorrow = useMemo(() => nextReview(sessions, Date.now()), [sessions]);
  // 지금 듣기 수업의 짝: '익숙한 짝 0/3'(학습과학 3차 채점: 수업 단위 숫자는 0에 오래 머문다)
  const pairs = useMemo(() => {
    const stats = pairMastery(sessions);
    return { step: stepPairs(stats, learn.plan.step.id), all: familiarPairs(stats) };
  }, [sessions, learn.plan.step.id]);
  return {
    learn,
    name,
    week,
    now,
    days,
    todayMin,
    met,
    tomorrow,
    pairs,
    goalMin: learn.plan.minutes,
    order: [learn.recommended, ...TRACK_IDS.filter((t) => t !== learn.recommended)] as TrackId[],
  };
}

const DAY = 86_400_000;
const dayStart = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/**
 * 다음에 다시 나올 짝(학습과학 3차 채점: '잊을 때쯤 다시 나온다'를 오늘 화면에서도). 가장 가까운 날에 다시 나올 짝들과
 * 그날의 이름('내일', '모레', 'n일 뒤'). 마침 화면의 예보 한 줄과 같은 계산(session/review reviewCards). 없으면 null.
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

function tracksNow(learn: Learn, met: boolean): Record<TrackId, TrackNow> {
  const { plan, recommended } = learn;
  const out = {} as Record<TrackId, TrackNow>;
  for (const id of TRACK_IDS) {
    const t = learn.tracks[id];
    const lv = t.levels[t.at]!;
    const rec = id === recommended;
    const nextName = t.next?.title ?? lv.title;
    const progress = t.total
      ? `${t.name}는 수업 ${t.total}개 중 ${t.done}개를 ${id === 'listen' ? '익혔어요' : '해 봤어요'}. 다음은 ‘${nextName}’이에요.`
      : `${t.name}는 처음이에요. ‘${nextName}’부터 가볍게 시작해요.`;
    const base = { id, name: t.name, where: `${lv.n}단계 ${lv.title}`, done: t.done, total: t.total, item: t.next };
    if (id === 'listen') {
      out[id] = {
        ...base,
        title: plan.step.title,
        line: plan.step.where,
        why: rec ? plan.why : progress,
        // 오늘 목표를 채운 날은 매듭을 짓고, 더 하고 싶으면 가볍게: 정말 5분(12문항)만 연다(?min=5).
        // 단추는 무엇을 하는지 말한다: 수업 이름 + 5분 더(전문가 채점 2026-12-09)
        to: met ? '/session/today?min=5' : '/session/today',
        go: met ? `${plan.step.title} 5분 더 하기` : `${plan.first ? '첫 연습' : '오늘 연습'} ${plan.minutes}분 시작`,
      };
    } else if (id === 'lips') {
      const { lesson } = lipsNow(learn);
      out[id] = {
        ...base,
        title: lesson.title,
        line: lesson.summary,
        why: rec ? '시작점 체크에서 ‘눈으로 먼저’를 골라서 입모양부터 권해요.' : progress,
        to: t.next?.to ?? `/practice/lips/${lesson.id}`,
        go: `${lesson.title} 보기`,
      };
    } else {
      out[id] = {
        ...base,
        // 학습 탭과 같은 제목·단추 말(상황 대화는 '병원 접수부터 수납까지', '병원 대화 시작')
        title: t.next?.lead ?? t.next?.title ?? lv.title,
        line: t.next?.detail ?? t.what,
        why: progress,
        to: t.next?.to ?? `/practice?track=${id}`,
        go: t.next?.go ?? `${t.next?.title ?? t.name} 시작`,
      };
    }
  }
  return out;
}
