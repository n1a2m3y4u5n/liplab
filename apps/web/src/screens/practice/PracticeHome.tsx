import { useMemo } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretRight } from '@phosphor-icons/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { CONTRASTS, LIP_LESSONS, PACKS, SPEAK_UNITS, UNITS, contrastsOf } from '../../data/curriculum';
import { addDays, aheadLabel, daysBetween, startOfDay } from '../../lib/dates';
import { ListenPath } from '../../components/practice/ListenPath';
import { PageHead } from '../../components/ui/PageHead';
import { Row, Rows } from '../../components/ui/Row';
import { TickMeter } from '../../components/ui/TickMeter';
import { LADDER, todayPlan } from '../../session/plan';
import { reviewCards } from '../../session/review';
import { josa } from '../../lib/josa';
import { listeningOnly, phonemeMastery, usePractice } from '../../state/practice';
import { lipsProgress, useLipsPlayed } from '../../state/lips';
import { useProfile } from '../../state/profile';
import { coveringSteps, ladderStats, stepPhonemes } from '../../state/records';
import { BUILT_UNITS, isBuilt, unitStatus } from './units/status';
import page from '../../components/practice/page.module.css';
import css from './PracticeHome.module.css';

const LADDER_SOUNDS = [...new Set(LADDER.flatMap(stepPhonemes))];
/** curriculum contrasts today's ladder already plays (some step's option set holds all of its examples) */
const coveredIn = (unit: (typeof UNITS)[number]['id']) => contrastsOf(unit).filter((x) => coveringSteps(x.examples).length > 0).length;
const FORECAST = 14;

function usePracticeData() {
  const sessions = usePractice((s) => s.sessions);
  const band = useProfile((p) => p.band);
  const minutes = useProfile((p) => p.minutes);
  const audiogram = useProfile((p) => p.audiogram);
  const device = useProfile((p) => p.device);
  const played = useLipsPlayed();
  return useMemo(() => {
    const now = Date.now();
    const plan = todayPlan({ band, minutes, audiogram, device }, sessions, now);
    const entry = todayPlan({ band, minutes }, [], now).stepIndex;
    const mastery = phonemeMastery(sessions);
    const steps = ladderStats(sessions, plan, entry);
    const cards = reviewCards(sessions);
    const today = startOfDay(now);
    const forecast = Array.from({ length: FORECAST }, (_, i) =>
      cards.filter((c) => (i === 0 ? c.card.due < addDays(today, 1).getTime() : daysBetween(today, new Date(c.card.due)) === i)).length);
    const later = cards.map((c) => c.card.due).filter((d) => d > now);
    const lips = lipsProgress(sessions, played) as Record<string, { state: string }>;
    const lipsDone = new Set(LIP_LESSONS.filter((l) => (lips[l.id]?.state ?? 'new') !== 'new').map((l) => l.id));
    return {
      now, plan, mastery, steps, cards, forecast,
      due: cards.filter((c) => c.card.due <= now).length,
      next: later.length ? Math.min(...later) : null,
      listened: listeningOnly(sessions).length,
      familiar: LADDER_SOUNDS.filter((id) => mastery[id]?.state === 'familiar').length,
      lipsDone,
    };
  }, [sessions, band, minutes, audiogram, device, played]);
}
type Data = ReturnType<typeof usePracticeData>;

/** The four kinds of practice as the Home tiles (v3), each with its one real number. */
function Tracks({ d }: { d: Data }) {
  const reduce = useCalm();
  const lipsNext = LIP_LESSONS.find((l) => !d.lipsDone.has(l.id)) ?? LIP_LESSONS[0]!;
  const lipsN = LIP_LESSONS.filter((l) => d.lipsDone.has(l.id)).length;
  const speakReady = SPEAK_UNITS.filter((s) => s.ready).length;
  const packsReady = PACKS.filter((p) => p.ready).length;
  const tiles = [
    { href: '#listen-path', t: '듣기', tag: '주 트랙', tone: 'sky', icon: 'ear-aid', n: `${d.familiar}/${LADDER_SOUNDS.length}`, sub: '익숙해진 소리', label: `듣기: 연습 길 소리 ${LADDER_SOUNDS.length}개 중 ${d.familiar}개 익숙해요` },
    { to: `/practice/lips/${lipsNext.id}`, t: '입모양', tag: '미리보기', tone: 'peach', icon: 'mouth', n: `${lipsN}/${LIP_LESSONS.length}`, sub: '본 단원', label: `입모양: 단원 ${LIP_LESSONS.length}개 중 ${lipsN}개를 봤어요` },
    { to: '/practice/speak', t: '말하기', tag: '참고용', tone: 'mint', icon: 'mic', n: `${speakReady}/${SPEAK_UNITS.length}`, sub: '열린 단원', label: `말하기: 단원 ${SPEAK_UNITS.length}개 중 ${speakReady}개 열림` },
    { to: '/practice/situations/hospital', t: '대화 준비', tag: '', tone: 'lemon', icon: 'balloon', n: `${packsReady}/${PACKS.length}`, sub: '열린 장소', label: `대화 준비: 장소 ${PACKS.length}곳 중 ${packsReady}곳 열림` },
  ] as const;
  return (
    <motion.ul className={css.tiles} aria-label="연습 트랙" {...enter(1, reduce)}>
      {tiles.map((x) => {
        const inner = (
          <>
            <span className={css.tileName}><b>{x.t}</b>{x.tag && <small>{x.tag}</small>}</span>
            <span className={css.tileNum} aria-hidden><b className="num">{x.n}</b><small>{x.sub}</small></span>
            <span className="visually-hidden">{x.label}</span>
            <img src={`/f3d/${x.icon}.webp`} alt="" width={72} height={72} loading="lazy" decoding="async" />
          </>
        );
        return (
          <li key={x.t}>
            {'href' in x
              ? <a href={x.href} className={css.tile} data-tone={x.tone}>{inner}</a>
              : <Link to={x.to} className={css.tile} data-tone={x.tone} viewTransition>{inner}</Link>}
          </li>
        );
      })}
    </motion.ul>
  );
}

/** Spaced review of confused pairs (session/review.ts): how many are due now and the next two weeks, from the real cards. */
function ReviewRow({ d }: { d: Data }) {
  const reduce = useCalm();
  const max = Math.max(1, ...d.forecast);
  const total = d.cards.length;
  const label = total
    ? `앞으로 ${FORECAST}일 복습할 짝: ${d.forecast.map((n, i) => (n ? `${i === 0 ? '오늘' : `${i}일 뒤`} ${n}개` : null)).filter(Boolean).join(', ') || '없음'}`
    : '아직 복습할 짝이 없어요';
  return (
    <motion.div {...enter(2, reduce)}>
      <Link to="/practice/review" className={css.review}>
        <img className={css.reviewIcon} src="/f3d/calendar.webp" alt="" width={44} height={44} loading="lazy" />
        <span className={css.reviewText}>
          {total === 0
            ? <><b>복습할 짝 아직 없어요</b><small>첫 시도에서 헷갈린 소리 짝은 카드가 되어 잊을 때쯤 다시 나와요.</small></>
            : d.due > 0
              ? <><b>오늘 복습할 짝 <span className="num">{d.due}</span>개</b><small>오늘 연습 안에 섞여 나와요 · 모두 {total}개</small></>
              : <><b>오늘 복습할 짝은 없어요</b><small>{d.next ? `다음 복습은 ${aheadLabel(d.next, d.now)}` : ''} · 모두 {total}개</small></>}
        </span>
        <span className={css.reviewTicks} role="img" aria-label={label}>
          {d.forecast.map((n, i) => <i key={i} data-today={i === 0 || undefined} data-zero={n === 0 || undefined} style={{ height: n ? `${Math.max(4, (n / max) * 28)}px` : undefined }} />)}
        </span>
        <CaretRight size={18} aria-hidden className={css.chev} />
      </Link>
    </motion.div>
  );
}

/** L0–L7: the curriculum ahead. Not progress — how much of each unit today's ladder already plays. */
function Roadmap() {
  const sessions = usePractice((s) => s.sessions);
  const built = useMemo(() => new Map(BUILT_UNITS.map((u) => [u, unitStatus(u, sessions)])), [sessions]);
  const openNames = BUILT_UNITS.filter((u) => built.get(u)!.open).map((u) => UNITS.find((x) => x.id === u)!.title);
  return (
    <section className={css.roadmap} aria-labelledby="ahead-h">
      <div className={page.blockHead}>
        <h2 id="ahead-h">앞으로 열릴 단원</h2>
        <span className={page.meta}>L0–L7 · 대조 <b className="num">{CONTRASTS.length}</b>개</span>
      </div>
      <p className={page.note}>
        생활 소리부터 숫자 듣기까지 여덟 단원으로 넓혀 가요.
        {openNames.length > 0 && ` ${openNames.join(', ')}${josa(openNames[openNames.length - 1]!, '은', '는')} 단원 안에서 바로 연습할 수 있어요.`}
      </p>
      <Rows label="앞으로 열릴 단원">
        {UNITS.map((u) => {
          const b = isBuilt(u.id) ? built.get(u.id) : undefined;
          if (b) {
            return (
              <Row
                key={u.id}
                icon={<span className={`${css.unitCode} mono`}>{u.id}</span>}
                title={u.title}
                description={!b.open
                  ? `${u.stage} · 문제 ${b.items}개 준비 · 녹음이 준비되면 열려요`
                  : b.stepsOpen < b.steps
                    ? `${u.stage} · 단계 ${b.steps}개 중 ${b.stepsOpen}개는 지금 연습할 수 있어요 · 나머지는 녹음 대기`
                    : `${u.stage} · 지금 연습할 수 있어요 · 단계 ${b.steps}개, 문제 ${b.ready}개`}
                value={<TickMeter value={b.familiar} total={b.steps} size="sm" label={`${u.title} 단계 ${b.steps}개 중 ${b.familiar}개가 익숙해요`} />}
                to={`/practice/listen/${u.id}`}
              />
            );
          }
          const total = contrastsOf(u.id).length;
          const on = coveredIn(u.id);
          return (
            <Row
              key={u.id}
              icon={<span className={`${css.unitCode} mono`}>{u.id}</span>}
              title={u.title}
              description={on ? `${u.stage} · 대조 ${total}개 중 ${on}개는 지금 연습에서 들어요` : `${u.stage} · 대조 ${total}개 · 준비 중`}
              value={<TickMeter value={on} total={total} size="sm" label={`${u.title} 대조 ${total}개 중 ${on}개를 지금 연습에서 들어요`} />}
              to={`/practice/listen/${u.id}`}
            />
          );
        })}
      </Rows>
    </section>
  );
}

export function PracticeHome() {
  const reduce = useCalm();
  const d = usePracticeData();
  const onboarded = useProfile((p) => p.onboarded);
  return (
    <div className={page.page}>
      <PageHead
        title="연습"
        lead={<>오늘 할 단계는 앱이 골라요. <b>잠긴 단계는 없어요.</b></>}
      />
      <div className={css.grid}>
        <div className={css.colTracks}>
          <Tracks d={d} />
          <ReviewRow d={d} />
        </div>
        <motion.section id="listen-path" className={css.colPath} aria-labelledby="path-title" {...enter(3, reduce)}>
          <div className={page.blockHead}>
            <h2 id="path-title">듣기 길</h2>
            <span className={page.meta}>{LADDER.length}단계 · 익숙해진 소리 <b className="num">{d.familiar}</b>/{LADDER_SOUNDS.length}</span>
          </div>
          <p className={page.note}>단계마다 듣는 소리가 정해져 있어요. 앱이 오늘 할 단계를 골라요.</p>
          <ListenPath steps={d.steps} mastery={d.mastery} plan={d.plan} onboarded={onboarded} />
          <Roadmap />
        </motion.section>
      </div>
    </div>
  );
}
