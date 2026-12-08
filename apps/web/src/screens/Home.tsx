import { Link } from 'react-router';
import { motion } from 'motion/react';
import { ArrowRight, CaretRight, ChalkboardTeacher, NotePencil, Play, Stack } from '@phosphor-icons/react';
import { Doka } from '../components/Doka';
import { SoundMap } from '../components/SoundMap';
import { FrequencyStrip } from '../components/FrequencyStrip';
import { cards, learner, mastery, recent, today, todayIndex, week } from '../data/mock';
import { useProfile } from '../state/profile';
import { SITUATIONS, dueInfo, lastFor, suggestedSituation, useRealLife } from '../state/reallife';
import css from './Home.module.css';

const enter = (i: number) => ({
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: 0.04 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
});

function TodayCard() {
  const total = today.plan.reduce((a, p) => a + p.min, 0);
  return (
    <motion.section className={`${css.today} sq`} aria-labelledby="today-title" {...enter(1)}>
      <div className={css.todayHead}>
        <span className={css.kicker}>오늘의 연습</span>
        <span className={`${css.minutes} mono`}>{today.minutes}분</span>
      </div>
      <h2 id="today-title" className={css.todayTitle}>
        {today.focus.join(' · ')} <span>{today.where} 구별하기</span>
      </h2>
      <p className={css.todayWhy}>내 소리 지도에서 가장 헷갈린 영역이에요. 높은 소리라 작고 짧게 들려요.</p>
      <FrequencyStrip focus={today.focus} />
      <div className={css.plan}>
        <div className={css.planBar} aria-hidden>
          {today.plan.flatMap((p) => Array.from({ length: p.min }, (_, i) => <i key={`${p.key}${i}`} data-k={p.key} data-first={i === 0 || undefined} />))}
        </div>
        <ol className={css.planLegend} aria-label={`오늘 연습 구성, 총 ${total}분`}>
          {today.plan.map((p) => (
            <li key={p.key} data-k={p.key}><i aria-hidden />{p.label} <span className="mono">{p.min}분</span></li>
          ))}
        </ol>
      </div>
      <Link to="/session/demo" className={`${css.primary} sq`} viewTransition>
        <Play size={22} weight="fill" aria-hidden />
        오늘 연습 {today.minutes}분 시작
      </Link>
    </motion.section>
  );
}

function Week() {
  const done = week.filter((d) => (d.min ?? 0) > 0).length;
  return (
    <motion.section className={css.block} aria-labelledby="week-title" {...enter(2)}>
      <div className={css.blockHead}>
        <h3 id="week-title">이번 주</h3>
        <span className={css.meta}>목표 주 {learner.weeklyGoal}일 중 <b className="num">{done}일</b></span>
      </div>
      <ol className={css.week}>
        {week.map((d, i) => (
          <li key={d.d} data-state={d.min === null ? 'future' : d.min > 0 ? 'done' : 'rest'} data-today={i === todayIndex || undefined}>
            <span className={`${css.cell} sq`}>
              {d.min ? <b className="mono">{d.min}</b> : d.min === 0 ? <i aria-hidden /> : null}
            </span>
            <span className={css.dayLabel}>{d.d}</span>
            <span className="visually-hidden">{d.min ? `${d.min}분 연습` : d.min === 0 ? '쉼' : '아직'}</span>
          </li>
        ))}
      </ol>
      <p className={css.weekNote}>쉬는 날도 괜찮아요. 주 {learner.weeklyGoal}일이면 충분해요.</p>
    </motion.section>
  );
}

function MapBlock({ compact }: { compact?: boolean }) {
  return (
    <motion.section className={`${css.block} ${css.mapBlock}`} aria-labelledby="map-title" {...enter(3)}>
      <div className={css.blockHead}>
        <h3 id="map-title">내 소리 지도</h3>
        <Link to="/records/map" className={css.more}>자세히 <CaretRight size={16} weight="bold" aria-hidden /></Link>
      </div>
      <SoundMap mastery={mastery} audiogram={learner.audiogram} focus={today.focus} compact={compact} />
    </motion.section>
  );
}

function RealLifeRow() {
  const entries = useRealLife((s) => s.entries);
  const goals = useProfile((p) => p.goals);
  const { due } = dueInfo(entries);
  if (!due) return null;
  const s = lastFor(entries)?.situation ?? suggestedSituation(goals);
  return (
    <li>
      <Link to="/reallife" className={css.row} viewTransition>
        <span className={css.rowIcon} data-tone="ink"><NotePencil size={22} aria-hidden /></span>
        <span className={css.rowText}>
          <b>실생활 체크 <span className="mono">1분</span></b>
          <small>{entries.length ? `${SITUATIONS[s].where} 요즘 어땠는지 적어 두기` : '앱 밖에서 어떤지 처음 한 번 적어 두기'}</small>
        </span>
        <CaretRight size={18} aria-hidden className={css.chev} />
      </Link>
    </li>
  );
}

function Rows() {
  return (
    <motion.ul className={css.rows} {...enter(4)}>
      <RealLifeRow />
      <li>
        <Link to="/practice/review" className={css.row}>
          <span className={css.rowIcon} data-tone="iris"><Stack size={22} aria-hidden /></span>
          <span className={css.rowText}><b>복습 카드 <span className="num">{today.reviewDue}</span>장</b><small>오늘 연습 사이사이에 섞여 나와요</small></span>
          <CaretRight size={18} aria-hidden className={css.chev} />
        </Link>
      </li>
      <li>
        <Link to="/practice/homework" className={css.row}>
          <span className={css.rowIcon} data-tone="saffron"><ChalkboardTeacher size={22} aria-hidden /></span>
          <span className={css.rowText}>
            <b>{today.homework.from} 숙제</b>
            <small>{today.homework.title} · <span className="mono">{today.homework.done}/{today.homework.total}</span>회</small>
          </span>
          <span className={css.miniTicks} aria-hidden>
            {Array.from({ length: today.homework.total }, (_, i) => <i key={i} data-on={i < today.homework.done || undefined} />)}
          </span>
        </Link>
      </li>
    </motion.ul>
  );
}

function CardShortcut() {
  return (
    <motion.section className={css.block} aria-labelledby="cards-title" {...enter(5)}>
      <div className={css.blockHead}>
        <h3 id="cards-title">바로 보여 줄 카드</h3>
        <Link to="/cards" className={css.more}>전체 <CaretRight size={16} weight="bold" aria-hidden /></Link>
      </div>
      <ul className={css.cardList}>
        {cards.slice(0, 3).map((c) => (
          <li key={c}><Link to="/cards" className={`${css.chip} sq`}>{c}<ArrowRight size={16} aria-hidden /></Link></li>
        ))}
      </ul>
    </motion.section>
  );
}

function Recent() {
  return (
    <motion.section className={css.block} aria-labelledby="recent-title" {...enter(4)}>
      <div className={css.blockHead}><h3 id="recent-title">최근 연습</h3></div>
      <table className={css.table}>
        <thead>
          <tr><th scope="col">언제</th><th scope="col">무엇</th><th scope="col" className="num">첫 시도</th><th scope="col">힘듦</th></tr>
        </thead>
        <tbody>
          {recent.map((r) => (
            <tr key={r.when}>
              <td>{r.when}</td>
              <td>{r.unit}<small className="mono">{r.items}문항</small></td>
              <td className="mono">{Math.round(r.first * 100)}%</td>
              <td><span className={css.effort} role="img" aria-label={`힘듦 5단계 중 ${r.effort}`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} data-on={n <= r.effort || undefined} />)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </motion.section>
  );
}

export function Home() {
  const now = new Date(2026, 11, 9);
  const date = now.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
  return (
    <div className={css.page}>
      <motion.header className={css.greet} {...enter(0)}>
        <Doka state="idle" size={56} />
        <div>
          <p className={css.date}>{date}</p>
          <h1 className={css.hello}>오늘은 <em>ㅅ · ㅈ</em> 이어서 해요</h1>
        </div>
      </motion.header>

      <div className={css.grid}>
        <div className={css.colMain}>
          <TodayCard />
          <Rows />
        </div>
        <div className={css.colMap}>
          <MapBlock />
        </div>
        <div className={css.colSide}>
          <Week />
          <CardShortcut />
          <div className={css.desktopOnly}><Recent /></div>
        </div>
      </div>
    </div>
  );
}
