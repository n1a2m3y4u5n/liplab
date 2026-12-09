import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { m as motion } from 'motion/react';
import { Check, LockSimple, Minus } from '@phosphor-icons/react';
import { WifiSlash } from '../../components/icons/lite';
import { SoundMap } from '../../components/SoundMap';
import { WeekTicks, WeeksStrip } from '../../components/charts/Calendar';
import { EffortTrend } from '../../components/charts/EffortTrend';
import { ButtonLink } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { Row, Rows } from '../../components/ui/Row';
import { TickMeter } from '../../components/ui/TickMeter';
import { enter, useCalm } from '../../components/ui/useCalm';
import { addDays, daysBetween, fmtDay, fromIso, mondayOf } from '../../lib/dates';
import { ro } from '../../lib/josa';
import { pctOf } from '../../lib/stats';
import { ApiError } from '../../lib/api';
import type { Effort } from '../../state/practice';
import type { Day, Week } from '../../state/records';
import { ROLE_WORD, reachOf, sharing, type Reach, type SharedSummary, type SharedView } from '../../state/sharing';
import { dateKo, SEES } from './data';
import { SharedHomework } from './SharedHomework';
import page from '../../components/practice/page.module.css';
import rec from '../../components/records/records.module.css';
import m from './me.module.css';
import css from './Shared.module.css';

/** state/records WEEKLY_GOAL: three short days a week (02-learning-design §5). Kept here so this chunk stays small. */
const WEEKLY_GOAL = 3;
const DAILY_GOAL = 10;
const MAX_WEEKS = 8;

type Load = { kind: 'loading' } | { kind: Reach | 'gone' } | { kind: 'ready'; view: SharedView };

/** Server weeks (Korean calendar days) → the records charts' Week/Day shape. */
function calendarOf(sum: SharedSummary): { weeks: Week[]; todayIdx: number } {
  const start = fromIso(sum.weeks[0]!.start);
  const todayIdx = daysBetween(start, fromIso(sum.today));
  const flat = sum.weeks.flatMap((w) => w.dayMinutes);
  const firstSeen = flat.findIndex((x) => x > 0);
  const firstIdx = sum.firstAt !== null && sum.firstAt < start.getTime() ? 0 : firstSeen < 0 ? Infinity : firstSeen;
  const weeks = sum.weeks.map((wk, w): Week => {
    const days = wk.dayMinutes.map((min, i): Day => {
      const idx = w * 7 + i;
      const date = addDays(start, idx);
      if (idx > todayIdx) return { idx, date, min: null, state: 'future' };
      if (idx < firstIdx) return { idx, date, min: null, state: 'before' };
      return { idx, date, min, state: min ? 'done' : 'rest' };
    });
    return { w, start: addDays(start, w * 7), days, minutes: wk.minutes, practiced: wk.days };
  });
  return { weeks, todayIdx };
}

/** Weeks for the effort chart when the summary isn't shared: from the first rating's week (at most 8) to this week. */
function plainWeeks(firstAt: number | null, now: number): Week[] {
  const thisMon = mondayOf(now);
  const n = firstAt === null ? 1 : Math.max(1, Math.min(MAX_WEEKS, Math.floor(daysBetween(mondayOf(firstAt), thisMon) / 7) + 1));
  const start = addDays(thisMon, -(n - 1) * 7);
  return Array.from({ length: n }, (_, w) => ({
    w, start: addDays(start, w * 7), minutes: 0, practiced: 0,
    days: Array.from({ length: 7 }, (_, i): Day => ({ idx: w * 7 + i, date: addDays(start, w * 7 + i), min: null, state: 'rest' })),
  }));
}

/**
 * /shared/:learnerId(결정 0020): 보는 사람 쪽. 위 = 보여 주는 것(보라 회색 면: 넷 중 몇, 칸마다 한 문단),
 * 아래 = 숙제와 허락한 기록 판들(1.5px 테두리 판, PC 두 칸, 홀수면 마지막 판이 가로를 채운다).
 */
export function Shared() {
  const calm = useCalm();
  const { learnerId = '' } = useParams();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const refresh = useCallback(async () => {
    try {
      setLoad({ kind: 'ready', view: await sharing.view(learnerId) });
    } catch (e) {
      setLoad({ kind: e instanceof ApiError && (e.status === 404 || e.status === 422) ? 'gone' : reachOf(e) });
    }
  }, [learnerId]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (load.kind !== 'ready') {
    return (
      <div className={m.page}>
        <PageHead back={{ to: '/me/links', label: '연결' }} title="함께 보는 기록" />
        <div className={m.grid}>
          <motion.div className={m.col} {...enter(0, calm)}><Status load={load} onRetry={refresh} /></motion.div>
          <motion.section className={m.section} aria-labelledby="sh-sees" {...enter(1, calm)}>
            <h2 id="sh-sees" className={m.h2}>허락하면 볼 수 있는 것</h2>
            <ul className={m.rows}>
              {SEES.map((s) => <li key={s.key}><p className={m.para}><b>{s.label}</b> {s.hint}</p></li>)}
            </ul>
          </motion.section>
        </div>
      </div>
    );
  }
  const v = load.view;
  const name = v.learner.displayName;
  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me/links', label: '연결' }} title={`${name}님의 연습 기록`} />
      <p className={m.lead}>학습자가 허락한 것만 보여요. 언제든 바뀌거나 끊길 수 있어요.</p>

      <motion.section className={`${m.tile} ${css.scopeTile}`} data-tone="lilac" aria-labelledby="sh-scope" {...enter(0, calm)}>
        <div className={m.head}>
          <h2 id="sh-scope" className={m.tileName}>보여 주는 것 <b className="num">{v.scopes.length}</b>/{SEES.length}</h2>
          <span className={m.headVal}>{ROLE_WORD[v.role]}{ro(ROLE_WORD[v.role])} 연결, <span className="num">{dateKo(v.since)}</span>부터</span>
        </div>
        <ul className={css.scopes} aria-label="학습자가 허락한 것">
          {SEES.map((s) => {
            const state = v.scopes.includes(s.key) ? 'on' : v.locked.includes(s.key) ? 'locked' : 'off';
            return (
              <li key={s.key} data-state={state}>
                {state === 'on' ? <Check size={20} weight="bold" aria-hidden /> : state === 'locked' ? <LockSimple size={20} aria-hidden /> : <Minus size={20} aria-hidden />}
                <p><b>{s.label}</b> {state === 'on' ? '보여요' : state === 'locked' ? '보호자 상세 보기에서 열려요' : '허락하지 않았어요'}</p>
              </li>
            );
          })}
        </ul>
      </motion.section>

      <div className={css.panels}>
        <motion.div {...enter(1, calm)}><SharedHomework learnerId={learnerId} name={name} /></motion.div>
        {v.summary && <motion.div {...enter(1, calm)}><SummaryPanel sum={v.summary} /></motion.div>}
        {v.sounds && <motion.div {...enter(2, calm)}><SoundsPanel sounds={v.sounds} /></motion.div>}
        {v.sessions && <motion.div {...enter(3, calm)}><SessionsList rows={v.sessions} now={new Date(v.generatedAt).getTime()} /></motion.div>}
        {v.effort && <motion.div {...enter(4, calm)}><EffortPanel points={v.effort} sum={v.summary} now={new Date(v.generatedAt).getTime()} /></motion.div>}
      </div>
      <p className={`${m.note} ${css.foot}`}>
        학습자가 백업한 연습 기록에서 서버가 계산한 숫자예요. 청력검사 결과가 아니에요. 녹음, 청력 프로필, 내 귀 노트는 보이지 않아요.
      </p>
    </div>
  );
}

/** 불러오기 전·로그인 전·끊김·서버 닿지 않음: 색 면 하나에 큰 한 줄 + 단추 하나 */
function Status({ load, onRetry }: { load: Load; onRetry: () => void }) {
  if (load.kind === 'loading') return <section className={`${m.tile} ${m.grow}`} aria-busy="true"><p className={m.line} role="status">기록을 불러오는 중이에요…</p></section>;
  if (load.kind === 'signed-out') {
    return (
      <section className={`${m.tile} ${m.grow} ${css.status}`} data-tone="lilac">
        <p className={css.statusLine}><b>로그인하면 볼 수 있어요.</b> 연결한 계정으로 로그인해 주세요.</p>
        <div className={m.actions}><ButtonLink to="/me/account?mode=login" variant="primary" size="md">로그인</ButtonLink></div>
      </section>
    );
  }
  if (load.kind === 'gone') {
    return (
      <section className={`${m.tile} ${m.grow} ${css.status}`}>
        <p className={css.statusLine}><b>지금 볼 수 있는 기록이 없어요.</b> 아직 허락 전이거나 연결이 끊겼을 수 있어요.</p>
        <div className={m.actions}><Link to="/me/links" className={m.btn}>연결 화면으로</Link></div>
      </section>
    );
  }
  return (
    <section className={`${m.tile} ${m.grow} ${css.status}`}>
      <WifiSlash size={40} aria-hidden className={css.statusArt} />
      <p role="status" className={css.statusLine}><b>서버에 연결하지 못했어요.</b> 인터넷 연결을 확인해 주세요.</p>
      <div className={m.actions}><button type="button" className={m.btn} onClick={onRetry}>다시 불러오기</button></div>
    </section>
  );
}

function SummaryPanel({ sum }: { sum: SharedSummary }) {
  const { weeks, todayIdx } = useMemo(() => calendarOf(sum), [sum]);
  const wk = weeks[weeks.length - 1]!;
  return (
    <section className={`${m.frame} ${css.panel}`} aria-labelledby="sh-cal">
      <div className={m.head}>
        <h2 id="sh-cal" className={m.h2}>연습한 날과 시간</h2>
        <span className={m.headVal}>{sum.lastAt ? <>마지막 연습 <b className="num">{fmtDay(new Date(sum.lastAt))}</b></> : '아직 연습 전이에요'}</span>
      </div>
      <p className={m.line}>
        {wk.practiced ? <>이번 주 <span className="num">{wk.minutes}</span>분, <span className="num">{wk.practiced}</span>일</> : <>이번 주는 아직 연습하지 않았어요</>}
        {' '}<span className={m.hint}>목표 주 {WEEKLY_GOAL}일</span>
      </p>
      <WeekTicks days={wk.days} todayIdx={todayIdx} weeklyGoal={WEEKLY_GOAL} dailyGoal={DAILY_GOAL} />
      {weeks.length > 1 && <WeeksStrip weeks={weeks} todayIdx={todayIdx} goal={WEEKLY_GOAL} />}
      <p className={m.note}>
        모두 <b className="num">{sum.sessions}</b>회, <b className="num">{sum.days}</b>일, <b className="num">{sum.minutes}</b>분.
        쉰 날은 비워 둬요. 연속 기록은 세지 않아요.
      </p>
    </section>
  );
}

function SoundsPanel({ sounds }: { sounds: NonNullable<SharedView['sounds']> }) {
  const heard = Object.keys(sounds.phonemes).length;
  const familiar = Object.values(sounds.phonemes).filter((p) => p.state === 'familiar').length;
  return (
    <section className={`${m.frame} ${css.panel}`} aria-labelledby="sh-map">
      <div className={m.head}>
        <h2 id="sh-map" className={m.h2}>소리 지도</h2>
        <span className={m.headVal}>들은 소리 <b className="num">{heard}</b>, 익숙해요 <b className="num">{familiar}</b></span>
      </div>
      <SoundMap mastery={sounds.phonemes} compact interactive="wide" />
      {sounds.confusions.length > 0 ? (
        <>
          <h3 className={css.h3}>자주 바꿔 들은 짝</h3>
          <Rows framed={false} label="첫 시도에서 서로 바꿔 들은 소리 짝">
            {sounds.confusions.slice(0, 6).map((c) => (
              <Row key={`${c.pos}${c.a}${c.b}`} title={<span className={css.pair}>{c.a}<i aria-label="와">↔</i>{c.b}</span>} description={c.pos}
                value={<span className="num">{c.n}번</span>} inline />
            ))}
          </Rows>
        </>
      ) : (
        <p className={m.note}>{heard ? '첫 시도에서 서로 바꿔 들은 짝이 아직 없어요.' : '듣기 연습을 하면 들은 소리의 점이 채워져요.'}</p>
      )}
      <p className={m.note}>입모양 연습은 소리 지도에 넣지 않아요.</p>
    </section>
  );
}

function SessionsList({ rows, now }: { rows: NonNullable<SharedView['sessions']>; now: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 6);
  return (
    <section className={`${m.frame} ${css.panel}`} aria-labelledby="sh-ses">
      <div className={m.head}>
        <h2 id="sh-ses" className={m.h2}>연습 기록 <span className="num">{rows.length}</span></h2>
        <span className={m.headVal}>첫 시도에 맞힌 문항</span>
      </div>
      {rows.length ? (
        <Rows framed={false} label="연습 기록, 최근 것부터">
          {shown.map((r) => (
            <Row
              key={r.id}
              title={<>{r.track === 'lips' && <span className={page.badge} data-tone="quiet">입모양</span>} {r.focus || r.title}</>}
              description={<><span className="num">{daysBetween(r.endedAt, now) === 0 ? '오늘' : fmtDay(new Date(r.endedAt))}</span>, <span className="mono">{r.minutes}분</span>{r.retests ? <>, 다시 듣기 <span className="mono">{r.retestOk}/{r.retests}</span></> : null}</>}
              value={
                <span className={rec.sesVal}>
                  <TickMeter value={r.firstCorrect} total={r.items} size="sm" label={`${r.items}문항 중 ${r.firstCorrect}문항 첫 시도에 맞힘`} />
                  <span className="mono">{pctOf(r.firstCorrect, r.items) ?? 0}%</span>
                </span>
              }
            />
          ))}
        </Rows>
      ) : (
        <p className={m.note}>아직 백업된 연습 기록이 없어요.</p>
      )}
      {rows.length > 6 && (
        <button type="button" className={`${m.btn} ${css.more}`} onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? '최근 것만 보기' : `${rows.length - 6}개 더 보기`}
        </button>
      )}
    </section>
  );
}

function EffortPanel({ points, sum, now }: { points: NonNullable<SharedView['effort']>; sum: SharedSummary | null; now: number }) {
  const { weeks, dots } = useMemo(() => {
    const weeks = sum ? calendarOf(sum).weeks : plainWeeks(points[0]?.at ?? null, now);
    const start = weeks[0]!.start;
    const dots = points
      .map((p, i) => ({ id: `${i}-${p.at}`, effort: p.effort as Effort, idx: daysBetween(start, p.at) }))
      .filter((p) => p.idx >= 0 && p.idx < weeks.length * 7);
    return { weeks, dots };
  }, [points, sum, now]);
  const last = points.slice(-5);
  const mean = last.length ? last.reduce((a, p) => a + p.effort, 0) / last.length : null;
  return (
    <section className={`${m.frame} ${css.panel}`} aria-labelledby="sh-ef">
      <div className={m.head}>
        <h2 id="sh-ef" className={m.h2}>힘듦</h2>
        <span className={m.headVal}>{mean !== null ? <>최근 {last.length}번 평균 <b className="num">{mean.toFixed(1)}</b> / 5</> : '아직 고른 적 없어요'}</span>
      </div>
      <EffortTrend sessions={dots} weeks={weeks} />
      <p className={m.note}>연습 뒤 학습자가 고른 힘듦 1–5예요.</p>
    </section>
  );
}
