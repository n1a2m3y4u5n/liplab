import { useMemo } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretRight } from '@phosphor-icons/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { CONTRASTS, HOSPITAL, LIP_LESSONS, PACKS, SPEAK_UNITS, UNITS, contrastsOf, unitById } from '../../data/curriculum';
import { josa } from '../../lib/josa';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { addDays, aheadLabel, daysBetween, startOfDay } from '../../lib/dates';
import { BAND_VAR } from '../../components/charts/useWidth';
import { ListenPath } from '../../components/practice/ListenPath';
import { Mouth } from '../../components/practice/Mouth';
import { PageHead } from '../../components/ui/PageHead';
import { Row, Rows } from '../../components/ui/Row';
import { TickMeter } from '../../components/ui/TickMeter';
import { LADDER, todayPlan } from '../../session/plan';
import { reviewCards } from '../../session/review';
import { listeningOnly, phonemeMastery, usePractice } from '../../state/practice';
import { lipsProgress, useLipsPlayed } from '../../state/lips';
import { useProfile } from '../../state/profile';
import { coveringSteps, ladderStats, stepPhonemes } from '../../state/records';
import { BUILT_UNITS, isBuilt, unitStatus } from './units/status';
import page from '../../components/practice/page.module.css';
import css from './PracticeHome.module.css';

const BY_ID = new Map(PHONEMES.map((p) => [p.id, p]));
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

function ListenTicks({ d }: { d: Data }) {
  return (
    <span className={css.ticks} aria-hidden>
      {d.steps.map((s) => (
        <span key={s.step.id} className={css.tickGroup} data-current={s.state === 'current' || undefined}>
          {s.phonemes.map((id) => (
            <i key={id} data-s={d.mastery[id]?.state ?? 'new'} style={{ ['--c' as string]: BAND_VAR[bandOf(BY_ID.get(id)!.hz)] }} />
          ))}
        </span>
      ))}
    </span>
  );
}

function Tracks({ d, onboarded }: { d: Data; onboarded: boolean }) {
  const reduce = useCalm();
  const cur = d.steps.findIndex((s) => s.state === 'current');
  const lipsNext = LIP_LESSONS.find((l) => !d.lipsDone.has(l.id)) ?? LIP_LESSONS[0]!;
  const lipsN = LIP_LESSONS.filter((l) => d.lipsDone.has(l.id)).length;
  const speakReady = SPEAK_UNITS.filter((s) => s.ready).length;
  const packsReady = PACKS.filter((p) => p.ready).length;
  return (
    <motion.ul className={css.tracks} aria-label="연습 트랙" {...enter(1, reduce)}>
      <li>
        <a href="#listen-path" className={css.track}>
          <span className={css.trackName}><b>듣기</b><span className={page.badge} data-tone="quiet">주 트랙</span></span>
          <span className={`${css.trackCount} mono`} aria-label={`연습 길 소리 ${LADDER_SOUNDS.length}개 중 ${d.familiar}개 익숙해요`}>{d.familiar}<i>/</i>{LADDER_SOUNDS.length}</span>
          <span className={css.trackDesc}>
            {d.listened === 0
              ? <>소리만 듣고 구별해요. {onboarded ? <>첫 연습은 <b>{cur + 1}단계 {d.plan.step.title}</b>부터예요.</> : '시작점을 만들면 첫 단계가 정해져요.'}</>
              : <>소리만 듣고 구별해요. 지금 <b>{cur + 1}단계 {d.plan.step.title}</b>, 익숙해진 소리 <b className="num">{d.familiar}</b>개예요.</>}
          </span>
          <span className={css.trackViz}><ListenTicks d={d} /></span>
        </a>
      </li>
      <li>
        <Link to={`/practice/lips/${lipsNext.id}`} className={css.track}>
          <span className={css.trackName}><b>입모양</b><span className={page.badge} data-tone="quiet"><i />미리보기</span></span>
          <span className={`${css.trackCount} mono`} aria-label={`입모양 단원 ${LIP_LESSONS.length}개 중 ${lipsN}개를 봤어요`}>{lipsN}<i>/</i>{LIP_LESSONS.length}</span>
          <span className={css.trackDesc}>
            입술로 보이는 것과 안 보이는 것을 나눠 봐요.{lipsN > 0 ? <> 단원 <b className="num">{lipsN}</b>개를 봤어요.</> : ` ${lipsNext.n}단원 ‘${lipsNext.title}’부터 시작해요.`}
          </span>
          <span className={`${css.trackViz} ${css.mouths}`} aria-hidden>
            {LIP_LESSONS.map((l) => (
              <span key={l.id} data-seen={d.lipsDone.has(l.id) || undefined}><Mouth jamo={l.jamo[0]!} size={46} measure={false} label={false} face={false} /></span>
            ))}
          </span>
        </Link>
      </li>
      <li>
        <Link to="/practice/speak" className={css.track}>
          <span className={css.trackName}><b>말하기</b><span className={page.badge} data-tone="quiet">선택 · 참고용</span></span>
          <span className={css.trackOpen}>{speakReady}/{SPEAK_UNITS.length} 열림</span>
          <span className={css.trackDesc}>목소리 크기와 높낮이를 눈으로 보며 말해요. 단원 <b className="num">{SPEAK_UNITS.length}</b>개 중 <b className="num">{speakReady}</b>개를 지금 해 볼 수 있어요.</span>
          <span className={`${css.trackViz} ${css.units}`} aria-hidden>
            {SPEAK_UNITS.map((s) => <i key={s.id} data-ready={s.ready || undefined} className="mono">{s.id}</i>)}
          </span>
        </Link>
      </li>
      <li>
        <Link to="/practice/situations/hospital" className={css.track}>
          <span className={css.trackName}><b>대화 준비</b></span>
          <span className={css.trackOpen}>{packsReady}/{PACKS.length} 열림</span>
          <span className={css.trackDesc}>병원에서 자주 듣는 말 <b className="num">{HOSPITAL.phrases.length}</b>개를 미리 읽고, 못 들었을 때 되묻는 법을 골라 봐요. 다른 장소는 준비 중이에요.</span>
          <span className={`${css.trackViz} ${css.packs}`} aria-hidden>
            {PACKS.map((p) => <i key={p.id} data-ready={p.ready || undefined} />)}
          </span>
        </Link>
      </li>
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
      <Link to="/practice/review" className={`${css.review} sq`}>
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
  const names = (open: boolean) => BUILT_UNITS.filter((u) => built.get(u)!.open === open).map((u) => unitById(u)!.title);
  const list = (xs: string[]) => xs.join(', ');
  const openNames = names(true);
  const waitNames = names(false);
  return (
    <section className={css.roadmap} aria-labelledby="ahead-h">
      <div className={page.blockHead}>
        <h2 id="ahead-h">앞으로 열릴 단원</h2>
        <span className={page.meta}>L0–L7 · 대조 <b className="num">{CONTRASTS.length}</b>개</span>
      </div>
      <p className={page.note}>
        생활 소리부터 숫자 듣기까지 여덟 단원으로 넓혀 가요. 소리 자료를 만드는 중이라, 지금 연습 길이 이미 들려주는 대조만 눈금으로 채웠어요.
        {openNames.length > 0 && ` ${list(openNames)}${josa(openNames[openNames.length - 1]!, '은', '는')} 단원 안에서 바로 연습할 수 있어요.`}
        {waitNames.length > 0 && ` ${list(waitNames)}${josa(waitNames[waitNames.length - 1]!, '은', '는')} 문제를 준비해 두었고, 녹음이 준비되면 열려요.`}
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
        lead={<>듣기가 주 트랙이에요. 오늘 할 단계는 기록을 보고 앱이 골라요. <b>잠긴 단계는 없어요.</b></>}
      />
      <div className={css.grid}>
        <div className={css.colTracks}>
          <Tracks d={d} onboarded={onboarded} />
          <ReviewRow d={d} />
        </div>
        <motion.section id="listen-path" className={css.colPath} aria-labelledby="path-title" {...enter(3, reduce)}>
          <div className={page.blockHead}>
            <h2 id="path-title">듣기 길</h2>
            <span className={page.meta}>{LADDER.length}단계 · 익숙해진 소리 <b className="num">{d.familiar}</b>/{LADDER_SOUNDS.length}</span>
          </div>
          <p className={page.note}>단계마다 듣는 소리가 정해져 있어요. 시작점보다 쉬운 단계는 건너뛰지만, 그 소리가 헷갈리면 복습으로 다시 나와요.</p>
          <ul className={css.legend} aria-label="표시 방법">
            <li><i data-s="familiar" />익숙해요</li>
            <li><i data-s="practicing" />연습 중</li>
            <li><i data-s="new" />아직</li>
            <li className={css.legendBands}><b /><b /><b />아래 색 = 그 소리의 높낮이</li>
          </ul>
          <ListenPath steps={d.steps} mastery={d.mastery} plan={d.plan} onboarded={onboarded} />
          <Roadmap />
        </motion.section>
      </div>
    </div>
  );
}
