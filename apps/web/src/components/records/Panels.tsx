import { useState } from 'react';
import { Link } from 'react-router';
import { Check } from '@phosphor-icons/react';
import { unitById } from '../../data/curriculum';
import { learner, today as plan } from '../../data/mock';
import {
  MAPPING_DAY, MASTERED, SESSIONS, SHORTENED_AT, START, STATS, TODAY_IDX, TRANSFER, WEEKS, WEEK_LIST,
  daysBetween, fmtDot, wilson,
} from '../../data/history';
import { WeekTicks, WeeksStrip } from '../charts/Calendar';
import { RangeCompare } from '../charts/RangeCompare';
import { EffortTrend } from '../charts/EffortTrend';
import { BAND_VAR } from '../charts/useWidth';
import page from '../practice/page.module.css';
import css from './records.module.css';

export const MARKERS = [{ idx: MAPPING_DAY, label: '맵핑 조정' }];

/** 이번 주 / 지난 8주 — minutes as tick heights, rest days as rest (not as failures). */
export function CalendarPanel() {
  const [view, setView] = useState<'week' | 'weeks'>('week');
  const wk = WEEK_LIST[WEEKS - 1];
  const done = wk.days.filter((d) => (d.min ?? 0) > 0).length;
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="cal-h">
      <div className={page.blockHead}>
        <h2 id="cal-h" className={css.panelH}>연습한 날</h2>
        <div className={page.seg} role="radiogroup" aria-label="기간">
          <button type="button" role="radio" aria-checked={view === 'week'} onClick={() => setView('week')}>이번 주</button>
          <button type="button" role="radio" aria-checked={view === 'weeks'} onClick={() => setView('weeks')}>지난 8주</button>
        </div>
      </div>
      {view === 'week' ? (
        <>
          <p className={css.panelLead}><b className="mono">{wk.minutes}</b>분 · <b className="mono">{done}</b>일 연습했어요 <span>목표 주 {learner.weeklyGoal}일</span></p>
          <WeekTicks days={wk.days} todayIdx={TODAY_IDX} goal={plan.minutes} />
        </>
      ) : (
        <>
          <p className={css.panelLead}><b className="mono">{WEEK_LIST.reduce((a, w) => a + w.minutes, 0)}</b>분 · <b className="mono">{WEEK_LIST.reduce((a, w) => a + w.practiced, 0)}</b>일 <span>{fmtDot(START)}부터</span></p>
          <WeeksStrip weeks={WEEK_LIST} todayIdx={TODAY_IDX} goal={learner.weeklyGoal} markers={MARKERS} />
        </>
      )}
      <p className={page.note}>쉰 날은 비워 둬요. 연속 기록은 세지 않아요.</p>
    </section>
  );
}

/** Mastered contrast units on an 8-week line, newest first. */
export function MasteredPanel({ limit }: { limit?: number }) {
  const xs = limit ? MASTERED.slice(0, limit) : MASTERED;
  const total = WEEKS * 7;
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="mst-h">
      <div className={page.blockHead}>
        <h2 id="mst-h" className={css.panelH}>숙달한 대조 <span className="mono">{MASTERED.length}</span></h2>
        <Link to="/practice#listen-path" className={page.more}>듣기 길</Link>
      </div>
      <ol className={css.mst}>
        <li className={css.mstHead} aria-hidden>
          <span />
          <span />
          <span className={css.mstScale}>
            <span style={{ left: 0 }}>{fmtDot(START)}</span>
            <span style={{ left: `${(TODAY_IDX / total) * 100}%` }}>오늘</span>
          </span>
          <span />
        </li>
        {xs.map((x) => {
          const at = STATS[x.id].masteredAt!;
          const idx = daysBetween(START, at);
          return (
            <li key={x.id}>
              <span className={`${css.mstDate} mono`}>{fmtDot(at)}</span>
              <span className={css.mstSet}>
                <b style={{ ['--c' as string]: BAND_VAR[x.band] }}>{x.set.join(' / ')}</b>
                <small>{x.where ?? unitById(x.unit)?.title}</small>
              </span>
              <span className={css.mstLine} aria-hidden>
                <i style={{ left: `${(idx / total) * 100}%`, background: BAND_VAR[x.band] }} />
                <em style={{ left: `${(TODAY_IDX / total) * 100}%` }} />
              </span>
              <Check size={14} weight="bold" className={css.mstCheck} aria-hidden />
            </li>
          );
        })}
      </ol>
      {limit && MASTERED.length > limit && <p className={page.note}>그 밖에 {MASTERED.length - limit}개 더 · 기준: 최근 첫 시도 85% 이상, 12번, 목소리 2명, 2일 이상</p>}
    </section>
  );
}

/** Practised items vs unseen voices/words, side by side with honest ranges. */
export function TransferPanel() {
  const recent = TRANSFER.slice(-4);
  const trainK = recent.reduce((a, t) => a + t.trainOk, 0);
  const trainN = recent.reduce((a, t) => a + t.trainN, 0);
  const tK = recent.reduce((a, t) => a + t.tOk, 0);
  const tN = recent.reduce((a, t) => a + t.tN, 0);
  const [lo, hi] = wilson(tK, tN);
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="tr-h">
      <div className={page.blockHead}>
        <h2 id="tr-h" className={css.panelH}>전이 확인</h2>
        <span className={page.meta}>최근 4주</span>
      </div>
      <p className={css.panelSub}>연습한 목소리·낱말과, 한 번도 안 들어 본 목소리·낱말을 나란히 놓았어요.</p>
      <RangeCompare rows={[
        { id: 'train', label: '연습한 것', sub: '첫 시도', k: trainK, n: trainN, tone: 'quiet' },
        { id: 'transfer', label: '처음 듣는 것', sub: '주 3문항', k: tK, n: tN, tone: 'ink' },
      ]} />
      <ol className={css.trWeeks} aria-label="주별 처음 듣는 문항 결과">
        {TRANSFER.map((t) => (
          <li key={t.w} data-empty={!t.tN || undefined}>
            <span className={css.trDots} aria-hidden>
              {Array.from({ length: Math.max(3, t.tN) }, (_, i) => <i key={i} data-s={i < t.tOk ? 'ok' : i < t.tN ? 'miss' : undefined} />)}
            </span>
            <span className="mono">{t.tN ? `${t.tOk}/${t.tN}` : '—'}</span>
            <small>{t.w === WEEKS - 1 ? '이번 주' : `${WEEKS - 1 - t.w}주 전`}</small>
          </li>
        ))}
      </ol>
      <p className={`${page.note} ${css.honest}`}>
        <b>효과를 단정하지 않아요.</b> 처음 듣는 문항은 {tN}개뿐이라 실제 비율은 {Math.round(lo * 100)}~{Math.round(hi * 100)}% 사이 어디쯤일 수 있어요. 두 막대 범위가 겹치면 차이가 없다고 봐요.
      </p>
    </section>
  );
}

/** 힘듦 1–5 trend, the mapping change as context, and the session the app shortened. */
export function EffortPanel() {
  const rated = SESSIONS.filter((s) => s.effort !== null);
  const recent = rated.slice(-5);
  const mean = recent.reduce((a, s) => a + (s.effort ?? 0), 0) / Math.max(1, recent.length);
  const short = SESSIONS.find((s) => s.idx === SHORTENED_AT);
  return (
    <section className={`${page.card} ${css.panel} sq`} aria-labelledby="ef-h">
      <div className={page.blockHead}>
        <h2 id="ef-h" className={css.panelH}>힘듦</h2>
        <span className={page.meta}>최근 5번 평균 <b className="mono">{mean.toFixed(1)}</b> / 5</span>
      </div>
      <EffortTrend sessions={SESSIONS} weeks={WEEK_LIST} markers={MARKERS} adjustedAt={SHORTENED_AT} />
      <p className={page.note}>
        {short ? <>{fmtDot(short.date)}에 힘듦 4 이상이 두 번 이어져서 다음 연습을 {short.minutes}분으로 줄였어요. </> : null}
        평가하지 않아도 괜찮아요. 건너뛴 날은 바닥의 작은 눈금이에요.
      </p>
    </section>
  );
}
