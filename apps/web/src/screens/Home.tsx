import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, ChatCircleText, Handshake, NotePencil, Sparkle } from '../components/icons/lite';
import { Logo } from '../components/Logo';
import { TrackIcon } from '../components/learn/TrackIcon';
import { useCalm } from '../components/ui/useCalm';
import { Row, Rows } from '../components/ui/Row';
import { PHONEMES } from '../data/phonemes';
import { keepGroups } from '../lib/text';
import { TRACK_NAME, useRecommend, type Recommendation } from '../learn/core';
import type { Plan } from '../session/plan';
import { useAuth } from '../state/auth';
import { homeworkFor, refreshHomework, showOnHome, useHomework } from '../state/homework';
import { listeningOnly, phonemeMastery, thisWeek, usePractice, type SessionLog } from '../state/practice';
import { hearingLine, useProfile } from '../state/profile';
import { SITUATIONS, dueInfo, lastFor, suggestedSituation, useRealLife } from '../state/reallife';
import css from './Home.module.css';

/**
 * 오늘 (결정 0018): 내 수준에 맞는 추천 하나를 크게, 그 아래 학습 종류 넷을 같은 크기로 골라 갈 수 있게.
 * 사장님 2026-12-09 "그 사람 학습 수준에 맞는 것을 추천하되 다른 학습 유형도 선택해서 할 수 있게 선택지를",
 * "특히 모델을 캡처해놓은 것들이 너무 ㅈ구려": 두상 캡처 사진을 걷고, 추천의 근거(뒤에서 내린 판단)를 그림 하나 + 한 줄로.
 * 회색 바탕 위 흰 판 셋(추천, 이번 주, 학습 종류)으로 무리를 나눈다.
 */

const WEEKLY_GOAL = 3; // 02-learning-design §5: three short days a week is enough
// '선생님 숙제' loads on demand: most learners have none, and Home is in the entry chunk
const HomeHomework = lazy(async () => ({ default: (await import('./HomeHomework')).HomeHomework }));
// '다른 학습 고르기'는 듣기 단원의 소리 자료까지 읽어서 첫 묶음 밖에서 불러온다(크기 예산). 자리는 미리 잡아 둔다
const HomeTracks = lazy(() => import('./HomeTracks'));

function useEnter() {
  const calm = useCalm();
  return (i: number) =>
    calm
      ? {}
      : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.05 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } };
}
type Enter = ReturnType<typeof useEnter>;

/** 오늘 배울 글자: 'ㅅ·ㅈ·ㅊ' → ['ㅅ','ㅈ','ㅊ'] (음절 수 같은 글자 아닌 초점은 비운다) */
const jamoOf = (focus?: string) => (focus ?? '').split('·').map((s) => s.trim()).filter((s) => s.length === 1);

const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/** 첫 연습 뒤의 인사: 지금 어디쯤인지 사실만, 재촉 없이 */
function hello(sessions: SessionLog[]): string {
  const heard = listeningOnly(sessions);
  if (!heard.length) return '오늘도 반가워요';
  const last = Math.max(...heard.map((s) => s.startedAt));
  const gap = Math.round((startOfDay(Date.now()) - startOfDay(last)) / 86_400_000);
  if (gap <= 0) return '오늘 한 번 더 해요';
  if (gap === 1) return '어제에 이어서 해요';
  return `${gap}일 만에 다시 이어서 해요`;
}

/* ── 추천 ─────────────────────────────────────────────── */

/** 청력도 한 줄(좋은 귀, dB HL)을 작게: 가로는 음높이(로그), 세로는 아래로 갈수록 안 들림. 강조한 음역은 보라 띠. */
function MiniAudiogram({ line, band }: { line: { hz: number; db: number }[]; band: 'high' | 'low' | 'mid' }) {
  const x = (hz: number) => 6 + (Math.log2(hz / 250) / 5) * 52; // 250 Hz … 8 kHz → 6 … 58
  const y = (db: number) => 8 + (db / 80) * 44;
  const [a, b] = band === 'high' ? [2000, 8000] : band === 'low' ? [250, 750] : [750, 2000];
  const d = line.map((p, i) => `${i ? 'L' : 'M'}${x(p.hz).toFixed(1)} ${y(p.db).toFixed(1)}`).join('');
  return (
    <svg viewBox="0 0 64 60" className={css.audio} aria-hidden>
      <rect x={x(a) - 2} y="4" width={x(b) - x(a) + 4} height="52" rx="6" className={css.audioBand} />
      <path d="M6 8H58" className={css.audioRef} />
      <path d={d} className={css.audioLine} />
      {line.map((p) => <circle key={p.hz} cx={x(p.hz)} cy={y(p.db)} r="2.6" className={css.audioDot} />)}
    </svg>
  );
}

/** 말소리와 잡음의 크기 차이(SNR)를 막대 둘로: 말소리 보라, 잡음 회색. 차이가 줄수록 잡음 막대가 자란다. */
function SnrBars({ db }: { db: number }) {
  const noise = Math.max(8, Math.min(34, 34 * 10 ** (-db / 40)));
  return (
    <span className={css.snr} aria-hidden>
      <i style={{ height: 34 }} />
      <i data-n style={{ height: noise }} />
    </span>
  );
}

type Reason = { key: string; fig: ReactNode; title: string; text: ReactNode };

/**
 * 추천이 무엇에 맞췄는지(사장님 2026-12-09 "너무 뒤에서 알아서 돌아가면 너무 단순해보이는"): 계획이 뒤에서 내린
 * 판단을 실제 값의 작은 그림 하나와 한 줄로. 지난 연습에서 찾은 것, 청력도 맞춤, 잡음 크기, 섞인 복습.
 */
function listenReasons(plan: Plan, line: ReturnType<typeof hearingLine>): Reason[] {
  const rows: Reason[] = [];
  const c = plan.confusion;
  rows.push({
    key: 'why',
    fig: c
      ? <span className={css.pair} aria-hidden><b>{c.answer}</b><i>⇄</i><b>{c.picked}</b></span>
      : <span className={css.figText} aria-hidden>{plan.stepIndex + 1}<small>단계</small></span>,
    title: plan.first ? '이렇게 시작해요' : c ? '지난 연습에서 찾은 것' : '내 수준',
    text: plan.why,
  });
  if (plan.hearing) {
    const n = plan.hearing.note;
    const band = n.includes('높은') ? 'high' : n.includes('낮은') ? 'low' : 'mid';
    rows.push({
      key: 'hearing',
      fig: line ? <MiniAudiogram line={line} band={band} /> : <span className={css.figText} aria-hidden>dB</span>,
      title: '내 청력도에 맞춤',
      text: n,
    });
  }
  if (plan.noise) {
    const db = Math.round(plan.noise.start);
    rows.push({
      key: 'noise',
      fig: <SnrBars db={db} />,
      title: '잡음 속에서 듣기',
      text: <>처음엔 말소리를 잡음보다 또렷하게 들려주고, 맞히면 잡음을 조금씩 키워요.</>, // 오늘 화면에는 dB를 쓰지 않는다(그림 막대가 차이를 보인다)
    });
  }
  if (plan.counts.review > 0) {
    const pairs = plan.reviewPairs.slice(0, 2).map((p) => p.join('/')).join(', ');
    rows.push({
      key: 'review',
      fig: <span className={css.figText} aria-hidden>{plan.reviewPairs.length || plan.counts.review}<small>짝</small></span>,
      title: '섞인 복습',
      text: <>헷갈렸던 짝{pairs ? `(${pairs})` : ''}을 사이사이 <b className="num">{plan.counts.review}</b>문항 섞어요. 잊을 때쯤 다시 나와요.</>,
    });
  }
  return rows;
}

function Recommend({ rec, enter }: { rec: Recommendation; enter: Enter }) {
  const audiogram = useProfile((p) => p.audiogram);
  const [open, setOpen] = useState(false);
  const { plan, recommended, level: lv, next: item } = rec;
  const listen = recommended === 'listen';
  const title = listen ? plan.step.title : item?.title ?? lv.title;
  const what = listen ? plan.step.where : item?.detail;
  const jamo = jamoOf(listen ? plan.step.focus : item?.tag);
  const to = listen ? '/session/today' : item?.to ?? `/practice?track=${recommended}`;
  const go = listen ? `${plan.first ? '첫 연습' : '오늘 연습'} ${plan.minutes}분 시작` : '수업 시작';
  const reasons: Reason[] = listen
    ? listenReasons(plan, hearingLine(audiogram))
    : [{
        key: 'eyes',
        fig: <span className={css.figIcon} aria-hidden><TrackIcon id="lips" size={44} /></span>,
        title: '눈으로 먼저',
        text: '시작점 체크에서 소리보다 눈이 편한 쪽으로 나와서, 입모양을 읽는 독화부터 권해요. 듣기도 아래에서 언제든 고를 수 있어요.',
      }];
  return (
    <motion.section className={css.rec} aria-labelledby="rec-title" {...enter(1)}>
      <div className={css.recHead}>
        <TrackIcon id={recommended} size={32} />
        <span className={css.recWhere}>{TRACK_NAME[recommended]} · {lv.n}단계 {lv.title}</span>
        <span className={css.badge}><Sparkle size={13} weight="fill" aria-hidden />내 수준 추천</span>
      </div>
      <h2 id="rec-title" className={css.recTitle}>{keepGroups(title)}</h2>
      {what && <p className={css.recWhat}>{what}</p>}
      {jamo.length > 0 && (
        <ul className={css.jamo} aria-label={`연습할 소리 ${jamo.join(', ')}`}>
          {jamo.map((j) => <li key={j}>{j}</li>)}
        </ul>
      )}
      <Link to={to} className={css.go} viewTransition>
        <span>{go}</span>
        <ArrowRight size={20} weight="bold" aria-hidden />
      </Link>
      <div className={css.whyHead}>
        <h3 className={css.whyTitle}>이렇게 맞췄어요</h3>
        <button type="button" className={css.more} aria-expanded={open} aria-controls="rec-reasons" onClick={() => setOpen((o) => !o)}>
          {open ? '접기' : '자세히'}
        </button>
      </div>
      <ul id="rec-reasons" className={css.reasons} data-open={open || undefined}>
        {reasons.map((r) => (
          <li key={r.key} className={css.reason}>
            <span className={css.fig}>{r.fig}</span>
            <div>
              <h4>{r.title}</h4>
              <p>{r.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}

/* ── 이번 주 ───────────────────────────────────────────── */

/** 이번 주 일곱 날: 한 날은 보라 동그라미, 오늘은 고리. 아래에 익숙해진 소리 막대 */
function WeekCard({ days, showSounds, enter }: { days: ReturnType<typeof thisWeek>; showSounds: boolean; enter: Enter }) {
  const sessions = usePractice((s) => s.sessions);
  const done = days.filter((d) => (d.minutes ?? 0) > 0).length;
  const m = phonemeMastery(sessions);
  const total = PHONEMES.length;
  const fam = PHONEMES.filter((p) => m[p.id]?.state === 'familiar').length;
  const prac = PHONEMES.filter((p) => m[p.id]?.state === 'practicing').length;
  return (
    <motion.section className={css.week} aria-labelledby="week-title" {...enter(2)}>
      <div className={css.weekHead}>
        <h2 id="week-title" className={css.cardTitle}>이번 주</h2>
        <span className={css.goal}>목표 주 {WEEKLY_GOAL}일 중 <b className="num">{done}일</b></span>
      </div>
      <ol className={css.dots}>
        {days.map((d) => {
          const state = d.minutes === null ? 'future' : d.minutes > 0 ? 'done' : 'rest';
          return (
            <li key={d.label} data-state={state} data-today={d.today || undefined}>
              <span aria-hidden>{d.label}</span>
              <span className="visually-hidden">{d.label}요일{d.minutes ? ` ${d.minutes}분 연습` : d.minutes === 0 && !d.today ? ' 쉼' : d.before ? ' 시작 전' : ' 아직'}{d.today ? ', 오늘' : ''}</span>
            </li>
          );
        })}
      </ol>
      {showSounds && (
        <Link to="/me" className={css.sounds}>
          <span className={css.soundsHead}>
            <span>익숙해진 소리</span>
            <b className="num">{fam}<small> / {total}</small></b>
          </span>
          <span className={css.meter} aria-hidden>
            <i style={{ width: `${(fam / total) * 100}%` }} />
            <i data-p style={{ width: `${(prac / total) * 100}%` }} />
          </span>
          <span className="visually-hidden">, 연습 중 {prac}개. 나 화면에서 자세히 보기</span>
        </Link>
      )}
    </motion.section>
  );
}

/* ── 그 밖에 ───────────────────────────────────────────── */

/** Open homework from a linked teacher or guardian (signed in only); the last known list shows while offline. */
function HomeworkSlot({ enter }: { enter: Enter }) {
  const { signedIn, learnerId } = useAuth();
  const cache = useHomework((s) => s);
  useEffect(() => {
    if (signedIn) void refreshHomework(learnerId);
  }, [signedIn, learnerId]);
  const open = signedIn ? homeworkFor(learnerId, cache).filter(showOnHome) : [];
  if (!open.length) return null;
  return (
    <Suspense fallback={null}>
      <HomeHomework items={open} motionProps={enter(4)} />
    </Suspense>
  );
}

function RealLifeRow() {
  const entries = useRealLife((s) => s.entries);
  const goals = useProfile((p) => p.goals);
  const { due } = dueInfo(entries);
  if (!due) return null;
  const s = lastFor(entries)?.situation ?? suggestedSituation(goals);
  return (
    <Rows>
      <Row
        to="/reallife"
        icon={<NotePencil size={22} weight="fill" aria-hidden />}
        tone="orange"
        title="실생활 체크"
        description={entries.length ? `1분이면 돼요. ${SITUATIONS[s].where} 요즘 어땠는지 적어 두기` : '1분이면 돼요. 앱 밖에서 어떤지 처음 한 번 적어 두기'}
      />
    </Rows>
  );
}

/** 보는 도구(시작점 0 '눈으로 먼저'): 함께 카드와 대화 준비 */
function EyesTools() {
  return (
    <Rows label="오늘 쓸 도구">
      <Row to="/cards/together" icon={<Handshake size={22} weight="fill" aria-hidden />} tone="purple" title="함께" description="‘나와 대화하는 법’ 카드 보내기" />
      <Row to="/cards" icon={<ChatCircleText size={22} weight="fill" aria-hidden />} tone="blue" title="대화" description="상대에게 보여 줄 말, 병원과 은행에서 오갈 말" />
    </Rows>
  );
}

export function Home() {
  const profile = useProfile((p) => p);
  const sessions = usePractice((s) => s.sessions);
  const rec = useRecommend();
  const enter = useEnter();
  if (!profile.onboarded) return <Navigate to="/welcome" replace />;

  const { plan } = rec;
  const heard = listeningOnly(sessions).length > 0;
  // the week starts at onboarding (or, for older profiles, the first session)
  const since = profile.onboardedAt ?? (sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : Date.now());
  const days = thisWeek(sessions, Date.now(), since);
  const label = profile.label ?? undefined;
  const sub = plan.first ? `${label ? `${label}님, ` : ''}처음 오셨네요` : `${label ? `${label}님, ` : ''}${hello(sessions)}`;

  return (
    <div className={`${css.page} hub`} data-grey>
      <motion.header className={css.bar} {...enter(0)}>
        <Logo height={24} />
      </motion.header>

      <motion.div className={css.hello} {...enter(0)}>
        <p className={css.sub}>{sub}</p>
        <h1 className={css.h1}>오늘은 이걸 추천해요</h1>
      </motion.div>

      <div className={css.top}>
        <Recommend rec={rec} enter={enter} />
        <Suspense fallback={<div className={css.choosePh} aria-hidden />}>
          <HomeTracks motionProps={enter(3)} />
        </Suspense>
        <div className={css.side}>
          <WeekCard days={days} showSounds={plan.listening || heard} enter={enter} />
          {!plan.listening && <EyesTools />}
          <HomeworkSlot enter={enter} />
          <RealLifeRow />
        </div>
      </div>
    </div>
  );
}
