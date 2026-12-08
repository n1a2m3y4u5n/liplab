import { useState } from 'react';
import { Link } from 'react-router';
import { Check, NotePencil } from '@phosphor-icons/react';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { dayLabel } from '../../state/practice';
import { SITUATIONS, RATING_LABEL, useRealLife } from '../../state/reallife';
import { MASTERY_RULE, WEEKLY_GOAL, dayIndex, effortMean, labelOf, practiceAndLife, snrHistory, type PhonemeStat } from '../../state/records';
import { fmtDot } from '../../lib/dates';
import { pctOf } from '../../lib/stats';
import { WeekTicks, WeeksStrip } from '../charts/Calendar';
import { EffortTrend } from '../charts/EffortTrend';
import { SnrTrend } from '../charts/SnrTrend';
import { TickBar } from '../charts/TickBar';
import { BAND_VAR, pct } from '../charts/useWidth';
import { ButtonLink } from '../ui/Button';
import { Row, Rows } from '../ui/Row';
import { Segmented } from '../ui/Segmented';
import { TickMeter } from '../ui/TickMeter';
import type { Records } from './useRecords';
import page from '../practice/page.module.css';
import css from './records.module.css';

type Marker = { idx: number; label: string };
const BY_ID = new Map(PHONEMES.map((p) => [p.id, p]));
const bandVar = (id: string) => BAND_VAR[bandOf(BY_ID.get(id)?.hz ?? 1000)];
const SIT_SHORT = { family: '가족', phone: '전화', meeting: '회의', noise: '소음', public: '창구' } as const;

/** 이번 주 / 지난 N주 — minutes as ticks, rest days as rest (not as failures). */
export function CalendarPanel({ rec, dailyGoal, markers }: { rec: Records; dailyGoal: number; markers: Marker[] }) {
  const { cal } = rec;
  const [view, setView] = useState<'week' | 'weeks'>('week');
  const wk = cal.weeks[cal.weeks.length - 1]!;
  const multi = cal.weeks.length > 1;
  const empty = rec.sessions.length === 0;
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="cal-h">
      <div className={page.blockHead}>
        <h2 id="cal-h" className={css.panelH}>연습한 날</h2>
        {multi && (
          <Segmented label="기간" value={view} onChange={setView}
            options={[{ value: 'week', label: '이번 주' }, { value: 'weeks', label: `지난 ${cal.weeks.length}주` }]} />
        )}
      </div>
      {view === 'week' || !multi ? (
        <>
          <p className={css.panelLead}>
            {wk.practiced
              ? <><b className="mono">{wk.minutes}</b>분 · <b className="mono">{wk.practiced}</b>일 연습했어요</>
              : <>이번 주는 아직 연습하지 않았어요</>}
            <span>목표 주 {WEEKLY_GOAL}일</span>
          </p>
          <WeekTicks days={wk.days} todayIdx={cal.todayIdx} weeklyGoal={WEEKLY_GOAL} dailyGoal={dailyGoal} />
        </>
      ) : (
        <>
          <p className={css.panelLead}>
            <b className="mono">{cal.weeks.reduce((a, w) => a + w.minutes, 0)}</b>분 · <b className="mono">{cal.weeks.reduce((a, w) => a + w.practiced, 0)}</b>일
            <span>{fmtDot(cal.start)}부터</span>
          </p>
          <WeeksStrip weeks={cal.weeks} todayIdx={cal.todayIdx} goal={WEEKLY_GOAL} markers={markers} />
        </>
      )}
      <p className={page.note}>
        {empty
          ? <>연습한 날마다 1분이 눈금 하나로 쌓여요. 점선이 하루 목표 <span className="mono">{dailyGoal}분</span>이에요.</>
          : <>쉰 날은 비워 둬요. 연속 기록은 세지 않아요.</>}
      </p>
    </section>
  );
}

/** What still stands between a practising sound and 익숙해요, in the engine's terms. */
function needs(s: PhonemeStat): string {
  const out: string[] = [];
  if (s.est < MASTERY_RULE.threshold) out.push(`최근 정답 ${pct(s.est)}% → ${pct(MASTERY_RULE.threshold)}%`);
  if (s.n < MASTERY_RULE.minItems) out.push(`${MASTERY_RULE.minItems - s.n}번 더`);
  if (s.talkers.length < MASTERY_RULE.minTalkers) out.push(`목소리 ${MASTERY_RULE.minTalkers - s.talkers.length}명 더`);
  return out.length ? out.join(' · ') : '힌트 없이 소리만으로 한 번 더';
}

/** Sounds that became familiar, on a line from the first week to today; then the ones closest to it. */
export function FamiliarPanel({ rec, limit = 6 }: { rec: Records; limit?: number }) {
  const { cal } = rec;
  const all = Object.values(rec.stats);
  const fam = all.filter((s) => s.state === 'familiar').sort((a, b) => (b.familiarAt ?? 0) - (a.familiarAt ?? 0));
  const near = all.filter((s) => s.state === 'practicing').sort((a, b) => b.est - a.est).slice(0, 3);
  const span = Math.max(1, cal.todayIdx);
  const at = (t: number) => Math.max(0, Math.min(1, (dayIndex(cal, t) ?? 0) / span));
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="fam-h">
      <div className={page.blockHead}>
        <h2 id="fam-h" className={css.panelH}>익숙해진 소리 <span className="mono">{fam.length}<i>/</i>{PHONEMES.length}</span></h2>
        <Link to="/practice#listen-path" className={page.more}>연습 길</Link>
      </div>
      {fam.length > 0 ? (
        <ol className={css.mst} aria-label="익숙해진 소리, 최근 것부터">
          <li className={css.mstHead} aria-hidden>
            <span />
            <span />
            <span className={css.mstScale}>
              <span style={{ left: 0 }}>{fmtDot(cal.start)}</span>
              <span style={{ left: '100%' }}>오늘</span>
            </span>
            <span />
          </li>
          {fam.slice(0, limit).map((s) => (
            <li key={s.id}>
              <span className={`${css.mstDate} mono`}>{fmtDot(new Date(s.familiarAt ?? s.lastAt))}</span>
              <span className={css.mstSet}>
                <b style={{ ['--c' as string]: bandVar(s.id) }}>{labelOf(s.id)}</b>
                <small><span className="mono">{pct(s.est)}%</span> · {s.n}번 · 목소리 {s.talkers.length}명</small>
              </span>
              <span className={css.mstLine} aria-hidden>
                <i style={{ left: `${at(s.familiarAt ?? s.lastAt) * 100}%`, background: bandVar(s.id) }} />
                <em style={{ left: '100%' }} />
              </span>
              <Check size={14} weight="bold" className={css.mstCheck} aria-hidden />
            </li>
          ))}
        </ol>
      ) : (
        <p className={css.panelSub}>아직 익숙해진 소리는 없어요. 아래 기준을 모두 넘으면 날짜와 함께 여기에 올라와요.</p>
      )}
      {fam.length > limit && <p className={page.note}>그 밖에 {fam.length - limit}개 더 · <Link to="/records/map">소리 지도에서 모두 보기</Link></p>}
      {near.length > 0 && (
        <div className={css.near}>
          <h3>가까워지는 소리</h3>
          <ul>
            {near.map((s) => (
              <li key={s.id}>
                <b style={{ ['--c' as string]: bandVar(s.id) }}>{labelOf(s.id)}</b>
                <TickBar value={s.est} band={bandOf(BY_ID.get(s.id)!.hz)} label={`${labelOf(s.id)} 최근 첫 시도 정답 ${pct(s.est)}퍼센트, 기준 85퍼센트`} />
                <small>{needs(s)}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className={page.note}>기준: 최근 첫 시도 정답 {pct(MASTERY_RULE.threshold)}% 이상 · {MASTERY_RULE.minItems}번 이상 · 목소리 {MASTERY_RULE.minTalkers}명 이상. 최근 기록에 더 무게를 둬요.</p>
    </section>
  );
}

/** Every finished session, newest first: what, when, how long, first-try result, effort. */
export function SessionsPanel({ rec, initial = 5 }: { rec: Records; initial?: number }) {
  const [all, setAll] = useState(false);
  const rows = [...rec.rows].reverse();
  const shown = all ? rows : rows.slice(0, initial);
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="ses-h">
      <div className={page.blockHead}>
        <h2 id="ses-h" className={css.panelH}>연습 기록 <span className="mono">{rows.length}</span></h2>
        <span className={page.meta}>첫 시도에 맞힌 문항</span>
      </div>
      <Rows framed={false} label="연습 기록, 최근 것부터">
        {shown.map((r) => (
          <Row
            key={r.id}
            title={<>{r.track === 'lips' && <span className={page.badge} data-tone="quiet">입모양</span>} {r.focus}</>}
            description={<>{dayLabel(r.endedAt, rec.now)} · <span className="mono">{r.minutes}분</span>{r.noisy ? <> · 잡음 속 <span className="mono">{r.noisy}</span>문항</> : null}{r.effort ? <> · 힘듦 <span className="mono">{r.effort}</span></> : null}</>}
            value={
              <span className={css.sesVal}>
                <TickMeter value={r.firstCorrect} total={r.items} size="sm" label={`${r.items}문항 중 ${r.firstCorrect}문항 첫 시도에 맞힘`} />
                <span className="mono">{pctOf(r.firstCorrect, r.items) ?? 0}%</span>
              </span>
            }
          />
        ))}
      </Rows>
      {rows.length > initial && (
        <button type="button" className={css.moreBtn} onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? '최근 것만 보기' : `${rows.length - initial}개 더 보기`}
        </button>
      )}
    </section>
  );
}

/** 힘듦 1–5 the learner chose after each session; device/mapping dates from 내 귀 노트 as context only. */
export function EffortPanel({ rec, markers, height }: { rec: Records; markers: Marker[]; height?: number }) {
  const pts = rec.rows.filter((r): r is typeof r & { idx: number } => r.idx !== null);
  const avg = effortMean(rec.rows);
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="ef-h">
      <div className={page.blockHead}>
        <h2 id="ef-h" className={css.panelH}>힘듦</h2>
        <span className={page.meta}>{avg ? <>최근 {avg.n}번 평균 <b className="mono">{avg.mean.toFixed(1)}</b> / 5</> : '아직 고른 적 없어요'}</span>
      </div>
      <EffortTrend sessions={pts} weeks={rec.cal.weeks} markers={markers} height={height} />
      <p className={page.note}>
        {avg ? '연습을 마치고 고른 힘듦이에요. 고르지 않은 날은 바닥의 작은 눈금이에요.' : '연습을 마치고 힘듦을 고르면 점으로 이어져요. 고르지 않아도 괜찮아요.'}
        {markers.length > 0 && ' 세로 점선은 내 귀 노트의 기기·조절 날짜예요.'}
      </p>
    </section>
  );
}

/**
 * Listening first-try accuracy and real-life check-ins, week by week, side by side. The check-in is the learner's
 * own feeling about one situation (state/reallife): never combined with practice, never called an effect.
 */
export function LifePanel({ rec }: { rec: Records }) {
  const entries = useRealLife((s) => s.entries);
  const { weeks, outside } = practiceAndLife(rec.sessions, entries, rec.cal);
  const inRange = weeks.reduce((a, w) => a + w.checkins.length, 0);
  const last = rec.cal.weeks.length - 1;
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="life-h">
      <div className={page.blockHead}>
        <h2 id="life-h" className={css.panelH}>연습과 실생활</h2>
        <span className={page.meta}>주별</span>
      </div>
      <p className={css.panelSub}>듣기 연습의 첫 시도 정답과, 실생활 체크에 스스로 적은 느낌을 같은 주에 나란히 놓았어요.</p>
      <div className={css.life} style={{ ['--n' as string]: weeks.length }}>
        <span className={css.lifeCap} aria-hidden>듣기 연습 첫 시도</span>
        <ol className={css.lifeLane} aria-label="주별 듣기 연습 첫 시도 정답">
          {weeks.map((w) => {
            const p = pctOf(w.k, w.n);
            return (
              <li key={w.w} data-empty={p === null || undefined}>
                <span className={css.lifeBar} aria-hidden><i style={{ height: `${p ?? 0}%` }} /></span>
                <span className="mono">{p === null ? '—' : `${p}%`}</span>
                <span className="visually-hidden">{fmtDot(w.start)} 주 {p === null ? '연습 없음' : `${w.n}문항 중 ${w.k}문항`}</span>
              </li>
            );
          })}
        </ol>
        <span className={css.lifeCap} aria-hidden>실생활 체크</span>
        <ol className={css.lifeLane} data-lane="life" aria-label="주별 실생활 체크">
          {weeks.map((w) => {
            const c = w.checkins[w.checkins.length - 1];
            return (
              <li key={w.w} data-empty={!c || undefined}>
                {c ? (
                  <>
                    <span className={css.lifeRate} aria-hidden>{[5, 4, 3, 2, 1].map((k) => <i key={k} data-on={k <= c.rating || undefined} />)}</span>
                    <small aria-hidden>{SIT_SHORT[c.situation]}</small>
                    <span className="visually-hidden">{fmtDot(w.start)} 주 {SITUATIONS[c.situation].label}: {RATING_LABEL[c.rating]}</span>
                  </>
                ) : <span className={css.lifeNone} aria-hidden />}
              </li>
            );
          })}
        </ol>
        <ol className={css.lifeWeeks} aria-hidden>
          {weeks.map((w) => <li key={w.w}>{w.w === last ? '이번 주' : fmtDot(w.start)}</li>)}
        </ol>
      </div>
      {inRange === 0 ? (
        <div className={css.lifeEmpty}>
          <p>2주에 한 번, 1분이면 돼요. 가족과 대화할 때처럼 한 상황이 요즘 어땠는지 적으면 그 주 칸에 눈금이 생겨요.{outside ? ` 이 기간 밖의 체크 ${outside}번은 여기 없어요.` : ''}</p>
          <ButtonLink to="/reallife" variant="secondary" size="md" icon={<NotePencil size={18} aria-hidden />}>실생활 체크 1분</ButtonLink>
        </div>
      ) : (
        <p className={`${page.note} ${css.honest}`}><b>나란히 놓기만 해요.</b> 둘이 같이 움직여도 연습 때문이라고 단정하지 않아요. 눈금 5칸은 ‘거의 다 알아들었어요’예요.</p>
      )}
    </section>
  );
}

/** Band 4: where the noise staircase took each session, and the engine's current threshold estimate. */
export function NoisePanel({ rec }: { rec: Records }) {
  const h = snrHistory(rec.sessions, rec.cal);
  const pts = h.points.filter((p): p is typeof p & { idx: number } => p.idx !== null);
  if (!h.points.length) return null;
  const signed = (db: number) => `${db > 0 ? '+' : db < 0 ? '−' : ''}${Math.abs(Math.round(db))}`;
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="snr-h">
      <div className={page.blockHead}>
        <h2 id="snr-h" className={css.panelH}>잡음 속 듣기</h2>
        <span className={page.meta}>{h.threshold === null ? '문턱 추정 중' : <>추정 문턱 <b className="mono">{signed(h.threshold)} dB</b></>}</span>
      </div>
      <SnrTrend points={pts} weeks={rec.cal.weeks} threshold={h.threshold} />
      <p className={page.note}>
        속이 빈 점은 연습을 시작한 잡음 크기, 채운 점은 끝난 크기예요. 맞히면 잡음이 커져서(선이 내려가요) 점점 더 시끄러운 데서 들어요.
        {h.threshold === null ? ' 잡음 속 문항이 조금 더 쌓이면 문턱을 추정해요.' : ' 문턱은 참고 값이에요. 청력검사 결과가 아니에요.'}
      </p>
    </section>
  );
}
