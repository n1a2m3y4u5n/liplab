import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretRight, ChatCircleText, Handshake, NotePencil, Play } from '../components/icons/lite';
import { Doka } from '../components/Doka';
import { SoundMap } from '../components/SoundMap';
import { FrequencyStrip } from '../components/FrequencyStrip';
import { useCalm } from '../components/ui/useCalm';
import { ButtonLink } from '../components/ui/Button';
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

function PlanTicks({ plan }: { plan: Plan }) {
  const segs = SEGMENTS.filter((k) => plan.counts[k] > 0);
  return (
    <div className={css.plan}>
      <div className={css.planBar} aria-hidden>
        {segs.flatMap((k) => Array.from({ length: plan.counts[k] }, (_, i) => <i key={`${k}${i}`} data-k={k} data-first={i === 0 || undefined} />))}
      </div>
      <ol className={css.planLegend} aria-label={`오늘 연습 구성, 모두 ${plan.items}문항`}>
        {segs.map((k) => (
          <li key={k} data-k={k}><i aria-hidden />{SEGMENT_LABEL[k]} <span className="mono">{plan.counts[k]}</span></li>
        ))}
        <li className={css.planUnit}>= <span className="mono">{plan.items}</span>문항, 약 <span className="mono">{plan.minutes}</span>분</li>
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

function TodayCard({ plan, enter }: { plan: Plan; enter: ReturnType<typeof useEnter> }) {
  const strip = mapFocus(plan.step.focus);
  return (
    <motion.section className={`${css.today} sq`} aria-labelledby="today-title" {...enter(1)}>
      <h2 id="today-title" className={css.todayTitle}>{keepGroups(plan.step.title)}</h2>
      <p className={css.todayWhy}>{plan.step.where} {plan.why}</p>
      {strip.length > 0 && <FrequencyStrip focus={strip} />}
      <PlanTicks plan={plan} />
      {plan.hearing && <p className={css.hearingNote}>{plan.hearing.note}</p>}
      <ButtonLink to="/session/today" block className={css.primary} icon={<Play size={22} weight="fill" aria-hidden />} viewTransition>
        {plan.first ? '첫 연습' : '오늘 연습'} {plan.minutes}분 시작
      </ButtonLink>
    </motion.section>
  );
}

/** Band 0 (eyes first): the visual tools lead; listening stays one tap away. */
function EyesFirstCard({ enter }: { enter: ReturnType<typeof useEnter> }) {
  const tools = [
    { icon: <Handshake size={22} aria-hidden />, t: '함께', d: '‘나와 대화하는 법’ 카드 보내기', to: '/cards/together' },
    { icon: <ChatCircleText size={22} aria-hidden />, t: '대화 준비', d: '병원·은행에서 오갈 말 미리 보기', to: '/practice' },
  ];
  return (
    <motion.section className={`${css.today} sq`} aria-labelledby="today-title" {...enter(1)}>
      <h2 id="today-title" className={css.todayTitle}>오늘 쓸 도구</h2>
      <Rows framed={false}>
        {tools.map((x) => <Row key={x.t} to={x.to} icon={x.icon} title={x.t} description={x.d} />)}
      </Rows>
      <Link to="/session/today" className={css.alt}>듣기 연습도 5분 해 볼게요</Link>
    </motion.section>
  );
}

function Week({ sessions, goalMin, since, enter }: { sessions: SessionLog[]; goalMin: number; since: number; enter: ReturnType<typeof useEnter> }) {
  const days = thisWeek(sessions, Date.now(), since);
  const done = days.filter((d) => (d.minutes ?? 0) > 0).length;
  return (
    <motion.section className={css.block} aria-labelledby="week-title" {...enter(2)}>
      <div className={css.blockHead}>
        <h3 id="week-title">이번 주</h3>
        <span className={css.meta}>목표 주 {WEEKLY_GOAL}일 중 <b className="num">{done}일</b></span>
      </div>
      <ol className={css.week}>
        {days.map((d) => {
          const state = d.minutes === null ? 'future' : d.minutes > 0 ? 'done' : 'rest';
          const fill = d.minutes ? Math.min(1, d.minutes / goalMin) : 0;
          return (
            <li key={d.label} data-state={state} data-today={d.today || undefined}>
              <span className={`${css.val} mono`} aria-hidden>{d.minutes ? <>{d.minutes}<small>분</small></> : d.minutes === 0 && !d.today ? '–' : ''}</span>
              <span className={css.track} aria-hidden><i style={{ height: `${Math.max(fill, d.minutes ? 0.12 : 0) * 100}%` }} /></span>
              <span className={css.dayLabel}>{d.label}<span className="visually-hidden">{d.minutes ? ` ${d.minutes}분 연습` : d.minutes === 0 && !d.today ? ' 쉼' : d.before ? ' 시작 전' : ' 아직'}{d.today ? ', 오늘' : ''}</span></span>
            </li>
          );
        })}
      </ol>
      <p className={css.weekNote}>막대 끝이 하루 목표 <span className="mono">{goalMin}분</span>이에요. 쉬는 날도 괜찮아요.</p>
    </motion.section>
  );
}

function MapBlock({ sessions, focus, enter }: { sessions: SessionLog[]; focus: string[]; enter: ReturnType<typeof useEnter> }) {
  const audiogram = useProfile((p) => p.audiogram);
  const mastery = phonemeMastery(sessions);
  return (
    <motion.section className={`${css.block} ${css.mapBlock}`} aria-labelledby="map-title" {...enter(3)}>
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
        icon={<NotePencil size={22} aria-hidden />}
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
    <motion.section className={`${css.block} ${lead ? css.cardsLead : ''}`} aria-labelledby="cards-title" {...enter(lead ? 2 : 5)}>
      <div className={css.blockHead}>
        <h3 id="cards-title">바로 보여 줄 카드</h3>
        <Link to="/cards" className={css.more}>전체 <CaretRight size={16} weight="bold" aria-hidden /></Link>
      </div>
      <ul className={css.cardList}>
        {list.map((c) => (
          <li key={c.id}>
            <Link to={`/cards/show/${c.id}?deck=${c.pinned ? 'pinned' : 'all'}`} className={`${css.chip} sq`}>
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
    <motion.section className={css.block} aria-labelledby="map-title" {...enter(3)}>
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
    <motion.section className={css.block} aria-labelledby="recent-title" {...enter(4)}>
      <div className={css.blockHead}>
        <h3 id="recent-title">최근 연습</h3>
        {rows.length > 0 && <Link to="/records" className={css.more}>기록 <CaretRight size={16} weight="bold" aria-hidden /></Link>}
      </div>
      {rows.length === 0 ? (
        <div className={css.empty}>
          <span className={css.emptyRule} aria-hidden>{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</span>
          <p>첫 연습을 마치면 날짜, 문항 수, 첫 시도에 맞힌 비율이 여기에 쌓여요.</p>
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
                  <td>{r.focus}<small className="mono">{sum.items}문항</small></td>
                  <td className="mono">{sum.items ? Math.round((sum.correctFirst / sum.items) * 100) : 0}%</td>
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
  const date = new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
  const f = keepGroups(plan.step.focus.replaceAll('·', ' · '));
  // the week starts at onboarding (or, for older profiles, the first session)
  const since = profile.onboardedAt ?? (sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : Date.now());

  return (
    <div className={css.page}>
      <motion.header className={css.greet} {...enter(0)}>
        <Doka state="idle" size={56} band={plan.step.freq} />
        <div>
          <p className={css.date}>{date}</p>
          <h1 className={css.hello}>
            {!plan.listening ? '오늘은 보이는 도구부터 써요' : plan.first ? <>첫 연습은 <em>{f}</em>부터 해요</> : <Hello f={f} sessions={sessions} />}
          </h1>
        </div>
      </motion.header>

      <div className={css.grid}>
        <div className={css.colMain}>
          {plan.listening ? <TodayCard plan={plan} enter={enter} /> : <EyesFirstCard enter={enter} />}
          {!plan.listening && <CardShortcut enter={enter} lead />}
          <HomeworkSlot enter={enter} />
          <RealLifeRow />
        </div>
        <div className={css.colMap}>
          {plan.listening || heard ? <MapBlock sessions={sessions} focus={focus} enter={enter} /> : <MapLater enter={enter} />}
          {/* 1280+: recent practice sits under the map, so the middle column has no hole (critique r2 P1-9) */}
          <div className={css.wideOnly}><Recent sessions={sessions} enter={enter} /></div>
        </div>
        <div className={css.colSide}>
          {/* the week gauge counts listening minutes against the goal: not an eyes-first learner's yardstick */}
          {plan.listening && <Week since={since} sessions={sessions} goalMin={profile.minutes} enter={enter} />}
          {plan.listening && <CardShortcut enter={enter} />}
        </div>
      </div>
    </div>
  );
}
