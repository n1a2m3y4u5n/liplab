import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, ChatCircleText, Handshake, Info, NotePencil } from '../components/icons/lite';
import { Logo } from '../components/Logo';
import { useCalm } from '../components/ui/useCalm';
import { Row, Rows } from '../components/ui/Row';
import { PHONEMES } from '../data/phonemes';
import { keepGroups } from '../lib/text';
import { lipsPhoto } from '../lips/photos';
import { todayPlan, type Plan } from '../session/plan';
import { useAuth } from '../state/auth';
import { homeworkFor, refreshHomework, showOnHome, useHomework } from '../state/homework';
import { listeningOnly, phonemeMastery, thisWeek, usePractice, type SessionLog } from '../state/practice';
import { useProfile } from '../state/profile';
import { SITUATIONS, dueInfo, lastFor, suggestedSituation, useRealLife } from '../state/reallife';
import css from './Home.module.css';

const WEEKLY_GOAL = 3; // 02-learning-design §5: three short days a week is enough
// '선생님 숙제' loads on demand: most learners have none, and Home is in the entry chunk
const HomeHomework = lazy(async () => ({ default: (await import('./HomeHomework')).HomeHomework }));

function useEnter() {
  const calm = useCalm();
  return (i: number) =>
    calm
      ? {}
      : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.05 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } };
}
type Enter = ReturnType<typeof useEnter>;

/** 오늘 배울 글자: 'ㅅ·ㅈ·ㅊ' → ['ㅅ','ㅈ','ㅊ'] (음절 수 같은 글자 아닌 초점은 비운다) */
const jamoOf = (focus: string) => focus.split('·').map((s) => s.trim()).filter((s) => s.length === 1);

const CalendarCheck = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M8 3v4M16 3v4M8.5 13l2.5 2.5 4.5-5" />
  </svg>
);

/**
 * 오늘 볼 입모양: 실사 얼굴 렌더. 지금은 개발용 렌더만 있어서(lips/photos.ts) 배포 빌드에서는 사진 대신
 * 오늘의 글자를 크게 보여 준다. 사진을 못 불러와도 같은 자리로 돌아간다.
 */
function TodayVisual({ jamo }: { jamo: string[] }) {
  const src = lipsPhoto('hero');
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <figure className={css.photo}>
        <img src={src} alt="" onError={() => setFailed(true)} decoding="async" />
        <figcaption>소리와 입모양을 같이 봐요</figcaption>
      </figure>
    );
  }
  if (!jamo.length) return null;
  return (
    <div className={css.bigJamo} aria-hidden>
      {jamo.map((j) => <b key={j}>{j}</b>)}
    </div>
  );
}

const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/**
 * 첫 연습 뒤의 인사: 지금 어디쯤인지 사실만, 재촉 없이(critique r2 P2). 제목과 글자 칸이 오늘 소리를 이미 말한다.
 */
function hello(f: string, sessions: SessionLog[]): string {
  const now = Date.now();
  const last = Math.max(...listeningOnly(sessions).map((s) => s.startedAt));
  const gap = Math.round((startOfDay(now) - startOfDay(last)) / 86_400_000);
  if (gap <= 0) return `${f}, 오늘 한 번 더 해요`;
  if (gap === 1) {
    const nth = thisWeek(sessions, now).filter((d) => !d.today && (d.minutes ?? 0) > 0).length + 1;
    return nth === 1 ? `어제에 이어 ${f}, 이번 주 첫날이에요` : `어제에 이어 ${f}, 이번 주 ${nth}일째예요`;
  }
  return `${gap}일 만에 ${f} 이어서 해요`;
}

/** 이번 주 일곱 날: 한 날은 보라 동그라미, 오늘은 고리 */
function Week({ days }: { days: ReturnType<typeof thisWeek> }) {
  const done = days.filter((d) => (d.minutes ?? 0) > 0).length;
  return (
    <section className={css.week} aria-labelledby="week-title">
      <div className={css.weekHead}>
        <h2 id="week-title" className={css.label}>이번 주</h2>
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
    </section>
  );
}

/** 익숙해진 소리 N/전체: 나 화면의 큰 숫자를 작게 */
function Familiar() {
  const sessions = usePractice((s) => s.sessions);
  const m = phonemeMastery(sessions);
  const total = PHONEMES.length;
  const fam = PHONEMES.filter((p) => m[p.id]?.state === 'familiar').length;
  const prac = PHONEMES.filter((p) => m[p.id]?.state === 'practicing').length;
  return (
    <Link to="/me" className={css.familiar}>
      <h2 className={css.label}>익숙해진 소리</h2>
      <p className={css.num}><span className="num">{fam}</span><small>/ {total}</small></p>
      <span className={css.meter} aria-hidden>
        <i style={{ width: `${(fam / total) * 100}%` }} />
        <i data-p style={{ width: `${(prac / total) * 100}%` }} />
      </span>
      <span className="visually-hidden">, 연습 중 {prac}개. 나 화면에서 자세히 보기</span>
    </Link>
  );
}

/** 오늘의 연습: 할 일 하나, 버튼 하나. 왼쪽 글, 오른쪽(휴대폰은 아래) 입모양 */
function Today({ plan, label, sessions, enter }: { plan: Plan; label?: string; sessions: SessionLog[]; enter: Enter }) {
  const jamo = jamoOf(plan.step.focus);
  const f = keepGroups(plan.step.focus.replaceAll('·', ' · '));
  const start = `${plan.first ? '첫 연습' : '오늘 연습'} ${plan.minutes}분 시작`;
  return (
    <section className={css.today} aria-labelledby="today-title">
      <motion.div className={css.copy} {...enter(1)}>
        <p className={css.sub}>{plan.first ? `${label ? `${label}님, ` : ''}첫 연습이에요` : hello(f, sessions)}</p>
        <h1 id="today-title" className={css.title}>
          {plan.first ? <>첫 연습은 {f}부터</> : keepGroups(plan.step.title)}
        </h1>
        {plan.first && <h2 className={css.stepName}>{keepGroups(plan.step.title)}</h2>}
        {plan.step.where && <p className={css.where}>{plan.step.where}</p>}
        {jamo.length > 0 && (
          <ul className={css.jamo} aria-label={`오늘 연습할 소리 ${jamo.join(', ')}`}>
            {jamo.map((j) => <li key={j}>{j}</li>)}
          </ul>
        )}
        <ul className={css.chips}>
          <li><span className="num">{plan.minutes}</span>분</li>
          <li><span className="num">{plan.items}</span>문항</li>
          {plan.counts.review > 0 && <li>섞인 복습&nbsp;<span className="num">{plan.counts.review}</span></li>}
          {plan.noise && <li>잡음 조금</li>}
        </ul>
        <div className={css.goBar}>
          <Link to="/session/today" className={css.go} viewTransition>
            <span>{start}</span>
            <ArrowRight size={20} weight="bold" aria-hidden />
          </Link>
        </div>
      </motion.div>
      <motion.div className={css.visual} {...enter(2)}>
        <TodayVisual jamo={jamo} />
      </motion.div>
    </section>
  );
}

/** 보는 도구부터(듣기 0단계): 함께 카드와 대화 준비가 먼저, 듣기는 한 번 더 누르면 */
function EyesFirst({ label, enter }: { label?: string; enter: Enter }) {
  return (
    <section className={css.eyes} aria-labelledby="today-title">
      <motion.div {...enter(1)}>
        <p className={css.sub}>{label ? `${label}님, ` : ''}오늘 쓸 도구예요</p>
        <h1 id="today-title" className={css.title}>오늘은 보이는 도구부터 써요</h1>
      </motion.div>
      <motion.div className={css.eyesRows} {...enter(2)}>
        <Rows framed={false}>
          <Row to="/cards/together" icon={<Handshake size={22} weight="fill" aria-hidden />} tone="purple" title="함께" description="‘나와 대화하는 법’ 카드 보내기" />
          <Row to="/cards" icon={<ChatCircleText size={22} weight="fill" aria-hidden />} tone="blue" title="대화" description="상대에게 보여 줄 말, 병원과 은행에서 오갈 말" />
        </Rows>
        <Link to="/session/today" className={css.alt}>듣기 연습도 5분 해 볼게요</Link>
      </motion.div>
    </section>
  );
}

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
    <Rows framed={false}>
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

export function Home() {
  const profile = useProfile((p) => p);
  const sessions = usePractice((s) => s.sessions);
  const enter = useEnter();
  if (!profile.onboarded) return <Navigate to="/welcome" replace />;

  const plan = todayPlan(profile, sessions);
  const heard = listeningOnly(sessions).length > 0;
  // the week starts at onboarding (or, for older profiles, the first session)
  const since = profile.onboardedAt ?? (sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : Date.now());
  const days = thisWeek(sessions, Date.now(), since);
  const doneDays = days.filter((d) => (d.minutes ?? 0) > 0).length;

  return (
    <div className={`${css.page} hub`}>
      <motion.header className={css.bar} {...enter(0)}>
        <Logo height={24} />
        {plan.listening && doneDays > 0 && (
          <p className={css.streak}>
            <CalendarCheck />
            <span>이번 주 <b className="num">{doneDays}</b>일</span>
          </p>
        )}
      </motion.header>

      {plan.listening ? <Today plan={plan} label={profile.label ?? undefined} sessions={sessions} enter={enter} /> : <EyesFirst label={profile.label ?? undefined} enter={enter} />}

      <motion.div className={css.strip} {...enter(3)}>
        <Week days={days} />
        {plan.why && (
          <div className={css.found}>
            <h2 className={css.label}>{plan.first ? '이렇게 시작해요' : '지난 연습에서 찾은 것'}</h2>
            <p>{plan.why}</p>
          </div>
        )}
        {(plan.listening || heard) && <Familiar />}
      </motion.div>

      {plan.hearing && (
        <p className={css.hearing}><Info size={18} weight="fill" aria-hidden /><span>{plan.hearing.note}</span></p>
      )}

      <div className={css.more}>
        <HomeworkSlot enter={enter} />
        <RealLifeRow />
      </div>
    </div>
  );
}
