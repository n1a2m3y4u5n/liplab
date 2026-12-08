import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { m as motion } from 'motion/react';
import { Check, LockSimple, Minus } from '@phosphor-icons/react';
import { WifiSlash } from '../../components/icons/lite';
import { SoundMap } from '../../components/SoundMap';
import { WeekTicks, WeeksStrip } from '../../components/charts/Calendar';
import { EffortTrend } from '../../components/charts/EffortTrend';
import { Button, ButtonLink } from '../../components/ui/Button';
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
      <div className={`${m.page} ${m.narrow}`}>
        <PageHead back={{ to: '/me/links', label: '연결' }} title="함께 보는 기록" />
        <Status load={load} onRetry={refresh} />
      </div>
    );
  }
  const v = load.view;
  const name = v.learner.displayName;
  return (
    <div className={m.page}>
      <PageHead
        back={{ to: '/me/links', label: '연결' }}
        title={`${name}님의 연습 기록`}
        lead="학습자가 허락한 것만 보여요. 학습자는 언제든 보여 줄 것을 바꾸거나 연결을 끊을 수 있어요."
        ledger={<>{ROLE_WORD[v.role]}{ro(ROLE_WORD[v.role])} 연결 · <span className="num">{dateKo(v.since)}</span>부터 · 보여 주는 것 <b>{v.scopes.length}</b>/{SEES.length}</>}
      />
      <motion.ul className={css.scopes} aria-label="학습자가 허락한 것" {...enter(0, calm)}>
        {SEES.map((s) => {
          const state = v.scopes.includes(s.key) ? 'on' : v.locked.includes(s.key) ? 'locked' : 'off';
          return (
            <li key={s.key} data-state={state}>
              {state === 'on' ? <Check size={16} weight="bold" aria-hidden /> : state === 'locked' ? <LockSimple size={16} aria-hidden /> : <Minus size={16} aria-hidden />}
              <span>{s.label}</span>
              <small>{state === 'on' ? '보여요' : state === 'locked' ? '보호자 상세 보기에서 열려요' : '허락하지 않았어요'}</small>
            </li>
          );
        })}
      </motion.ul>

      <div className={css.grid}>
        <motion.div {...enter(1, calm)}><SharedHomework learnerId={learnerId} name={name} /></motion.div>
        {v.summary && <motion.div {...enter(1, calm)}><SummaryPanel sum={v.summary} /></motion.div>}
        {v.sounds && <motion.div {...enter(2, calm)}><SoundsPanel sounds={v.sounds} /></motion.div>}
        {v.sessions && <motion.div {...enter(3, calm)}><SessionsList rows={v.sessions} now={new Date(v.generatedAt).getTime()} /></motion.div>}
        {v.effort && <motion.div {...enter(4, calm)}><EffortPanel points={v.effort} sum={v.summary} now={new Date(v.generatedAt).getTime()} /></motion.div>}
      </div>
      <p className={`${page.note} ${css.foot}`}>
        학습자가 백업한 연습 기록에서 서버가 계산한 숫자예요. 청력검사 결과가 아니에요. 녹음, 청력 프로필, 내 귀 노트는 보이지 않아요.
      </p>
    </div>
  );
}

function Status({ load, onRetry }: { load: Load; onRetry: () => void }) {
  if (load.kind === 'loading') return <section className={`${m.panel} ${m.panelPad}`} aria-busy="true"><p className={m.note} role="status">기록을 불러오는 중이에요…</p></section>;
  if (load.kind === 'signed-out') {
    return (
      <section className={`${m.panel} ${m.panelPad}`}>
        <p><b>로그인하면 볼 수 있어요.</b> 학습자가 허락한 기록은 연결한 계정으로 로그인해야 보여요.</p>
        <div><ButtonLink to="/me/account?mode=login" variant="quiet" size="md">로그인</ButtonLink></div>
      </section>
    );
  }
  if (load.kind === 'gone') {
    return (
      <section className={`${m.panel} ${m.panelPad}`}>
        <p><b>지금 볼 수 있는 기록이 없어요.</b> 학습자가 아직 허락하지 않았거나, 연결을 끊었을 수 있어요. 연결 상태는 ‘연결’ 화면에서 볼 수 있어요.</p>
        <div><ButtonLink to="/me/links" variant="quiet" size="md">연결 화면으로</ButtonLink></div>
      </section>
    );
  }
  return (
    <section className={`${m.panel} ${m.panelPad}`}>
      <WifiSlash size={28} aria-hidden />
      <p role="status"><b>서버에 연결하지 못했어요.</b> 함께 보는 기록은 서버에서 가져와서 인터넷 연결이 필요해요.</p>
      <div><Button variant="quiet" size="md" onClick={onRetry}>다시 불러오기</Button></div>
    </section>
  );
}

function SummaryPanel({ sum }: { sum: SharedSummary }) {
  const { weeks, todayIdx } = useMemo(() => calendarOf(sum), [sum]);
  const wk = weeks[weeks.length - 1]!;
  return (
    <section className={`${page.card} ${rec.panel} sq`} aria-labelledby="sh-cal">
      <div className={page.blockHead}>
        <h2 id="sh-cal" className={rec.panelH}>연습한 날과 시간</h2>
        <span className={page.meta}>{sum.lastAt ? <>마지막 연습 <span className="num">{fmtDay(new Date(sum.lastAt))}</span></> : '아직 연습 전이에요'}</span>
      </div>
      <p className={rec.panelLead}>
        {wk.practiced ? <>이번 주 <b className="mono">{wk.minutes}</b>분 · <b className="mono">{wk.practiced}</b>일</> : <>이번 주는 아직 연습하지 않았어요</>}
        <span>목표 주 {WEEKLY_GOAL}일</span>
      </p>
      <WeekTicks days={wk.days} todayIdx={todayIdx} weeklyGoal={WEEKLY_GOAL} dailyGoal={DAILY_GOAL} />
      {weeks.length > 1 && <WeeksStrip weeks={weeks} todayIdx={todayIdx} goal={WEEKLY_GOAL} />}
      <p className={page.note}>
        모두 <span className="mono">{sum.sessions}</span>회 · <span className="mono">{sum.days}</span>일 · <span className="mono">{sum.minutes}</span>분.
        쉰 날은 비워 둬요. 연속 기록은 세지 않아요.
      </p>
    </section>
  );
}

function SoundsPanel({ sounds }: { sounds: NonNullable<SharedView['sounds']> }) {
  const heard = Object.keys(sounds.phonemes).length;
  const familiar = Object.values(sounds.phonemes).filter((p) => p.state === 'familiar').length;
  return (
    <section className={`${page.card} ${rec.panel} sq`} aria-labelledby="sh-map">
      <div className={page.blockHead}>
        <h2 id="sh-map" className={rec.panelH}>소리 지도</h2>
        <span className={page.meta}>들은 소리 <b className="mono">{heard}</b> · 익숙해요 <b className="mono">{familiar}</b></span>
      </div>
      <SoundMap mastery={sounds.phonemes} compact interactive="wide" />
      {sounds.confusions.length > 0 ? (
        <>
          <h3 className={css.h3}>자주 바꿔 들은 짝</h3>
          <Rows framed={false} label="첫 시도에서 서로 바꿔 들은 소리 짝">
            {sounds.confusions.slice(0, 6).map((c) => (
              <Row key={`${c.pos}${c.a}${c.b}`} title={<span className={css.pair}>{c.a}<i aria-label="와">↔</i>{c.b}</span>} description={c.pos}
                value={<span className="mono">{c.n}번</span>} />
            ))}
          </Rows>
        </>
      ) : (
        <p className={page.note}>{heard ? '첫 시도에서 서로 바꿔 들은 짝이 아직 없어요.' : '듣기 연습을 하면 들은 소리의 점이 채워져요.'}</p>
      )}
      <p className={page.note}>입모양 연습은 소리 지도에 넣지 않아요. 보고 맞힌 것은 들은 것과 달라서예요.</p>
    </section>
  );
}

function SessionsList({ rows, now }: { rows: NonNullable<SharedView['sessions']>; now: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 6);
  return (
    <section className={`${page.card} ${rec.panel} sq`} aria-labelledby="sh-ses">
      <div className={page.blockHead}>
        <h2 id="sh-ses" className={rec.panelH}>연습 기록 <span className="mono">{rows.length}</span></h2>
        <span className={page.meta}>첫 시도에 맞힌 문항</span>
      </div>
      {rows.length ? (
        <Rows framed={false} label="연습 기록, 최근 것부터">
          {shown.map((r) => (
            <Row
              key={r.id}
              title={<>{r.track === 'lips' && <span className={page.badge} data-tone="quiet">입모양</span>} {r.focus || r.title}</>}
              description={<><span className="num">{daysBetween(r.endedAt, now) === 0 ? '오늘' : fmtDay(new Date(r.endedAt))}</span> · <span className="mono">{r.minutes}분</span>{r.retests ? <> · 다시 듣기 <span className="mono">{r.retestOk}/{r.retests}</span></> : null}</>}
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
        <p className={page.note}>아직 백업된 연습 기록이 없어요.</p>
      )}
      {rows.length > 6 && (
        <button type="button" className={rec.moreBtn} onClick={() => setAll(!all)} aria-expanded={all}>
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
    <section className={`${page.card} ${rec.panel} sq`} aria-labelledby="sh-ef">
      <div className={page.blockHead}>
        <h2 id="sh-ef" className={rec.panelH}>힘듦</h2>
        <span className={page.meta}>{mean !== null ? <>최근 {last.length}번 평균 <b className="mono">{mean.toFixed(1)}</b> / 5</> : '아직 고른 적 없어요'}</span>
      </div>
      <EffortTrend sessions={dots} weeks={weeks} />
      <p className={page.note}>연습을 마치고 학습자가 고른 힘듦 1–5예요. 고르지 않은 날은 비워 둬요.</p>
    </section>
  );
}
