import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretRight, ChatCircleText, Handshake, Info, NotePencil } from '../components/icons/lite';
import { Doka } from '../components/Doka';
import { SoundMap } from '../components/SoundMap';
import { useCalm } from '../components/ui/useCalm';
import { Row, Rows } from '../components/ui/Row';
import { TickMeter } from '../components/ui/TickMeter';
import { PHONEMES } from '../data/phonemes';
import { keepGroups } from '../lib/text';
import { SEGMENT_LABEL, todayPlan, type Plan, type Segment } from '../session/plan';
import { useAuth } from '../state/auth';
import { useCards } from '../state/cards';
import { homeworkFor, refreshHomework, showOnHome, useHomework } from '../state/homework';
import { dayLabel, listeningOnly, phonemeMastery, startOfDay, summarize, thisWeek, usePractice, type SessionLog } from '../state/practice';
import { hearingLine, useProfile } from '../state/profile';
import { SITUATIONS, dueInfo, lastFor, suggestedSituation, useRealLife } from '../state/reallife';
import css from './Home.module.css';

const WEEKLY_GOAL = 3; // 02-learning-design §5: three short days a week is enough
// '선생님 숙제' loads on demand: most learners have none, and Home is in the entry chunk
const HomeHomework = lazy(async () => ({ default: (await import('./HomeHomework')).HomeHomework }));
const ON_MAP = new Set(PHONEMES.map((p) => p.label));
const TENSE: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
/** focus labels that have a spot on the sound map (tense consonants sit at their plain partner) */
const mapFocus = (focus: string) => [...new Set(focus.split('·').map((l) => TENSE[l] ?? l))].filter((l) => ON_MAP.has(l));

function useEnter() {
  const calm = useCalm();
  return (i: number) =>
    calm
      ? {}
      : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.04 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } };
}

const SEGMENTS: Segment[] = ['warm', 'core', 'review', 'close'];

/** Today's make-up as one rounded bar with the parts named underneath (minutes and items sit on the hero). */
function PlanBar({ plan }: { plan: Plan }) {
  const segs = SEGMENTS.filter((k) => plan.counts[k] > 0);
  return (
    <div className={css.plan}>
      <div className={css.planBar} aria-hidden>
        {segs.map((k) => <i key={k} data-k={k} style={{ flexGrow: plan.counts[k] }} />)}
      </div>
      <ol className={css.planLegend} aria-label={`오늘 연습 구성, 모두 ${plan.items}문항`}>
        {segs.map((k) => (
          <li key={k} data-k={k}><i aria-hidden />{SEGMENT_LABEL[k]} <span className="num">{plan.counts[k]}</span></li>
        ))}
      </ol>
    </div>
  );
}

/**
 * After the first session the greeting says where things stand, as facts and never as pressure (critique r2 P2):
 * the card title and the frequency strip already name today's sounds.
 */
function Hello({ f, sessions }: { f: string; sessions: SessionLog[] }) {
  const now = Date.now();
  const last = Math.max(...listeningOnly(sessions).map((s) => s.startedAt));
  const gap = Math.round((startOfDay(now) - startOfDay(last)) / 86_400_000);
  if (gap <= 0) return <><em>{f}</em>, 오늘 한 번 더 해요</>;
  if (gap === 1) {
    const nth = thisWeek(sessions, now).filter((d) => !d.today && (d.minutes ?? 0) > 0).length + 1;
    return nth === 1 ? <>어제에 이어 <em>{f}</em>, 이번 주 첫날이에요</> : <>어제에 이어 <em>{f}</em>, 이번 주 <span className="num">{nth}</span>일째예요</>;
  }
  return <><span className="num">{gap}</span>일 만에 <em>{f}</em> 이어서 해요</>;
}

/** v3 hero (decision 0013): purple card with DOKA, today's title, two pills and one white start button; the why and the
 *  make-up sit on a white card tucked under it. One section, so the whole of today reads as one thing. */
function TodayCard({ plan, enter }: { plan: Plan; enter: ReturnType<typeof useEnter> }) {
  const label = plan.first ? '첫 연습' : '오늘 연습';
  return (
    <motion.section className={css.today} aria-labelledby="today-title" {...enter(1)}>
      <div className={css.hero}>
        <div className={css.heroDoka} aria-hidden><Doka state="idle" size={150} band={plan.step.freq} /></div>
        <p className={css.tag}>{plan.first ? '첫 연습' : '오늘의 연습'}</p>
        <h2 id="today-title" className={css.heroTitle}>{keepGroups(plan.step.title)}</h2>
        <ul className={css.pills}>
          <li><span><span className="num">{plan.minutes}</span>분</span></li>
          <li><span><span className="num">{plan.items}</span>문항</span></li>
        </ul>
        <Link to="/session/today" className={css.go} viewTransition>
          <span>{label} <span className="num">{plan.minutes}</span>분 시작</span>
          <ArrowRight size={18} weight="bold" aria-hidden />
        </Link>
      </div>
      <div className={css.detail}>
        <p className={css.where}>{plan.step.where}</p>
        {plan.why && <p className={css.why}>{plan.why}</p>}
        <PlanBar plan={plan} />
        {plan.hearing && (
          <p className={css.hearingNote}><Info size={18} weight="fill" aria-hidden /><span>{plan.hearing.note}</span></p>
        )}
      </div>
    </motion.section>
  );
}

/** Band 0 (eyes first): the visual tools lead; listening stays one tap away. */
function EyesFirstCard({ enter }: { enter: ReturnType<typeof useEnter> }) {
  const tools = [
    { icon: <Handshake size={22} weight="fill" aria-hidden />, tone: 'purple' as const, t: '함께', d: '‘나와 대화하는 법’ 카드 보내기', to: '/cards/together' },
    { icon: <ChatCircleText size={22} weight="fill" aria-hidden />, tone: 'blue' as const, t: '대화 준비', d: '병원·은행에서 오갈 말 미리 보기', to: '/practice' },
  ];
  return (
    <motion.section className={`${css.eyes} card`} aria-labelledby="today-title" {...enter(1)}>
      <h2 id="today-title" className={css.eyesTitle}>오늘 쓸 도구</h2>
      <Rows framed={false}>
        {tools.map((x) => <Row key={x.t} to={x.to} icon={x.icon} tone={x.tone} title={x.t} description={x.d} />)}
      </Rows>
      <Link to="/session/today" className={css.alt}>듣기 연습도 5분 해 볼게요</Link>
    </motion.section>
  );
}

const Check = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

/** This week as seven circles: a done day is a filled purple check, today is a ring (approved comp). */
function Week({ days, enter }: { days: ReturnType<typeof thisWeek>; enter: ReturnType<typeof useEnter> }) {
  const done = days.filter((d) => (d.minutes ?? 0) > 0).length;
  return (
    <motion.section className={`${css.block} card`} aria-labelledby="week-title" {...enter(2)}>
      <div className={css.blockHead}>
        <h3 id="week-title">이번 주</h3>
        <span className={css.meta}>목표 주 {WEEKLY_GOAL}일 중 <b className="num">{done}일</b></span>
      </div>
      <ol className={css.week}>
        {days.map((d) => {
          const state = d.minutes === null ? 'future' : d.minutes > 0 ? 'done' : 'rest';
          return (
            <li key={d.label} data-state={state} data-today={d.today || undefined}>
              <span className={css.dot} aria-hidden>{d.minutes ? <Check /> : null}</span>
              <span className={css.dayLabel}>{d.label}<span className="visually-hidden">{d.minutes ? ` ${d.minutes}분 연습` : d.minutes === 0 && !d.today ? ' 쉼' : d.before ? ' 시작 전' : ' 아직'}{d.today ? ', 오늘' : ''}</span></span>
            </li>
          );
        })}
      </ol>
    </motion.section>
  );
}

/** 골라서 연습하기: the four kinds of practice as pastel tiles with a 3D icon (Fluent Emoji 3D, MIT: public/f3d). */
const KINDS = [
  { to: '/practice', t: '듣기', d: '소리 구별', tone: 'sky', icon: 'ear-aid' },
  { to: '/practice/lips', t: '입모양', d: '보고 맞히기', tone: 'peach', icon: 'mouth' },
  { to: '/practice/speak', t: '말하기', d: '따라 말하기', tone: 'mint', icon: 'mic' },
  { to: '/practice/situations', t: '대화 준비', d: '상황별 표현', tone: 'lemon', icon: 'balloon' },
] as const;

function Kinds({ enter }: { enter: ReturnType<typeof useEnter> }) {
  return (
    <motion.section className={css.kinds} aria-labelledby="kinds-title" {...enter(3)}>
      <h3 id="kinds-title" className={css.secTitle}>골라서 연습하기</h3>
      <ul className={css.tiles}>
        {KINDS.map((k) => (
          <li key={k.to}>
            <Link to={k.to} className={css.tile} data-tone={k.tone} viewTransition>
              <b>{k.t}</b>
              <small>{k.d}</small>
              <img src={`/f3d/${k.icon}.webp`} alt="" width={76} height={76} loading="lazy" decoding="async" />
            </Link>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}

function MapBlock({ sessions, focus, enter }: { sessions: SessionLog[]; focus: string[]; enter: ReturnType<typeof useEnter> }) {
  const audiogram = useProfile((p) => p.audiogram);
  const mastery = phonemeMastery(sessions);
  return (
    <motion.section className={`${css.block} ${css.mapBlock} card`} aria-labelledby="map-title" {...enter(3)}>
      <div className={css.blockHead}>
        <h3 id="map-title">내 소리 지도</h3>
        <Link to="/records/map" className={css.more}>자세히 <CaretRight size={16} weight="bold" aria-hidden /></Link>
      </div>
      <SoundMap mastery={mastery} audiogram={hearingLine(audiogram)} focus={focus} interactive="wide" />
      {sessions.length === 0 && <p className={css.mapEmpty}>연습한 소리부터 점이 채워져요. 아직은 모든 점이 비어 있어요.</p>}
    </motion.section>
  );
}

/** Open homework from a linked teacher or guardian (signed in only); the last known list shows while offline. */
function HomeworkSlot({ enter }: { enter: ReturnType<typeof useEnter> }) {
  const { signedIn, learnerId } = useAuth();
  const cache = useHomework((s) => s);
  useEffect(() => {
    if (signedIn) void refreshHomework(learnerId);
  }, [signedIn, learnerId]);
  const open = signedIn ? homeworkFor(learnerId, cache).filter(showOnHome) : [];
  if (!open.length) return null;
  return (
    <Suspense fallback={null}>
      <HomeHomework items={open} motionProps={enter(2)} />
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

/** `lead`: for eyes-first learners the cards are today's main tool, so they come big, right under the tools. */
function CardShortcut({ enter, lead = false }: { enter: ReturnType<typeof useEnter>; lead?: boolean }) {
  const cards = useCards((s) => s.cards);
  const list = [...cards].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.uses - a.uses).slice(0, 3);
  if (!list.length) return null;
  return (
    <motion.section className={`${css.block} ${lead ? css.cardsLead : ''} card`} aria-labelledby="cards-title" {...enter(lead ? 2 : 5)}>
      <div className={css.blockHead}>
        <h3 id="cards-title">바로 보여 줄 카드</h3>
        <Link to="/cards" className={css.more}>전체 <CaretRight size={16} weight="bold" aria-hidden /></Link>
      </div>
      <ul className={css.cardList}>
        {list.map((c) => (
          <li key={c.id}>
            <Link to={`/cards/show/${c.id}?deck=${c.pinned ? 'pinned' : 'all'}`} className={css.chip}>
              <span>{c.text}</span>
              <ArrowRight size={16} aria-hidden />
              <span className="visually-hidden">, 크게 보여 주기</span>
            </Link>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}

/** Eyes first, no listening yet: the map is a promise, not an empty chart with a hearing line. */
function MapLater({ enter }: { enter: ReturnType<typeof useEnter> }) {
  return (
    <motion.section className={`${css.block} card`} aria-labelledby="map-title" {...enter(3)}>
      <div className={css.blockHead}><h3 id="map-title">내 소리 지도</h3></div>
      <p className={css.mapLater}>
        듣기 연습을 하면 여기에 소리 지도가 생겨요. <Link to="/session/today" className={css.more}>5분 해 보기 <CaretRight size={16} weight="bold" aria-hidden /></Link>
      </p>
    </motion.section>
  );
}

function Recent({ sessions, enter }: { sessions: SessionLog[]; enter: ReturnType<typeof useEnter> }) {
  const now = Date.now();
  const rows = [...sessions].sort((a, b) => b.endedAt - a.endedAt).slice(0, 4);
  return (
    <motion.section className={`${css.block} card`} aria-labelledby="recent-title" {...enter(4)}>
      <div className={css.blockHead}>
        <h3 id="recent-title">최근 연습</h3>
        {rows.length > 0 && <Link to="/records" className={css.more}>기록 <CaretRight size={16} weight="bold" aria-hidden /></Link>}
      </div>
      {rows.length === 0 ? (
        <div className={css.empty}>
          <Doka state="idle" size={44} />
          <p>첫 연습을 마치면 여기에 쌓여요.</p>
        </div>
      ) : (
        <table className={css.table}>
          <thead>
            <tr><th scope="col">언제</th><th scope="col">무엇</th><th scope="col" className="num">첫 시도</th><th scope="col">힘듦</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const sum = summarize(r);
              return (
                <tr key={r.id}>
                  <td>{dayLabel(r.endedAt, now)}</td>
                  <td>{r.focus}<small className="num">{sum.items}문항</small></td>
                  <td className="num">{sum.items ? Math.round((sum.correctFirst / sum.items) * 100) : 0}%</td>
                  <td>
                    {r.effort ? (
                      <TickMeter value={r.effort} total={5} size="sm" label={`힘듦 5단계 중 ${r.effort}`} />
                    ) : (
                      <span className={css.none}>–<span className="visually-hidden">기록 안 함</span></span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </motion.section>
  );
}

export function Home() {
  const profile = useProfile((p) => p);
  const sessions = usePractice((s) => s.sessions);
  const enter = useEnter();
  if (!profile.onboarded) return <Navigate to="/welcome" replace />;

  const plan = todayPlan(profile, sessions);
  const focus = mapFocus(plan.step.focus);
  const heard = listeningOnly(sessions).length > 0;
  const f = keepGroups(plan.step.focus.replaceAll('·', ' · '));
  // the week starts at onboarding (or, for older profiles, the first session)
  const since = profile.onboardedAt ?? (sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : Date.now());
  const days = thisWeek(sessions, Date.now(), since);
  const doneDays = days.filter((d) => (d.minutes ?? 0) > 0).length;

  return (
    <div className={`${css.page} hub`}>
      <motion.header className={css.greet} {...enter(0)}>
        <div>
          <p className={css.hi}>{profile.label ? `${profile.label}님, 안녕하세요` : '안녕하세요'}</p>
          <h1 className={css.hello}>
            {!plan.listening ? '오늘은 보이는 도구부터 써요' : plan.first ? <>첫 연습은 <em>{f}</em>부터 해요</> : <Hello f={f} sessions={sessions} />}
          </h1>
        </div>
        {plan.listening && doneDays > 0 && (
          <p className={css.streak}>
            <img src="/f3d/fire.webp" alt="" width={26} height={26} />
            <b className="num">{doneDays}</b>
            <span className="visually-hidden">일, 이번 주에 연습한 날</span>
          </p>
        )}
      </motion.header>

      <div className={css.grid}>
        <div className={css.colMain}>
          {plan.listening ? <TodayCard plan={plan} enter={enter} /> : <EyesFirstCard enter={enter} />}
          {!plan.listening && <CardShortcut enter={enter} lead />}
          {plan.listening && <Week days={days} enter={enter} />}
          <HomeworkSlot enter={enter} />
          <RealLifeRow />
          <Kinds enter={enter} />
        </div>
        <div className={css.colSide}>
          {plan.listening || heard ? <MapBlock sessions={sessions} focus={focus} enter={enter} /> : <MapLater enter={enter} />}
          <Recent sessions={sessions} enter={enter} />
          {plan.listening && <CardShortcut enter={enter} />}
        </div>
      </div>
    </div>
  );
}
