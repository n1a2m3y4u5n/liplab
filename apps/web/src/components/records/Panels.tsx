import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { NotePencil } from '@phosphor-icons/react';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { dayLabel } from '../../state/practice';
import { SITUATIONS, RATING_LABEL, useRealLife } from '../../state/reallife';
import { MASTERY_RULE, dayIndex, effortMean, labelOf, practiceAndLife, snrHistory, type PhonemeStat } from '../../state/records';
import { fmtDot } from '../../lib/dates';
import { josa } from '../../lib/josa';
import { pctOf } from '../../lib/stats';
import { BAND_VAR, pct } from '../charts/useWidth';
import { ButtonLink } from '../ui/Button';
import { Row, Rows } from '../ui/Row';
import { EffortLine, NoiseLine } from './Trend';
import type { Records } from './useRecords';
import css from './records.module.css';

type Marker = { idx: number; label: string };
const BY_ID = new Map(PHONEMES.map((p) => [p.id, p]));
const bandVar = (id: string) => BAND_VAR[bandOf(BY_ID.get(id)?.hz ?? 1000)];
const SIT_SHORT = { family: '가족', phone: '전화', meeting: '회의', noise: '소음', public: '창구' } as const;
/** 'ㅂ·ㅍ·ㄷ·ㅌ' → 'ㅂ, ㅍ, ㄷ, ㅌ' (결정 0015: 가운뎃점으로 이은 문구 없음) */
export const plainFocus = (s: string) => s.split(/\s*·\s*/).filter(Boolean).join(', ');

/** 한 흐름: 구역 제목 → 결과 문장 한 줄 → 그림 하나 → 짧은 설명. 엔진 수치는 접기 안에(결정 0017 §5). */
function View({ id, title, result, children, note, more }: { id: string; title: string; result: ReactNode; children: ReactNode; note?: ReactNode; more?: ReactNode }) {
  return (
    <section className={css.view} aria-labelledby={id}>
      <h2 id={id} className={css.viewH}>{title}</h2>
      <p className={css.result}>{result}</p>
      <div className={css.fig}>{children}</div>
      {note && <p className={css.note}>{note}</p>}
      {more && (
        <details className={css.more}>
          <summary>숫자로 보기</summary>
          <div>{more}</div>
        </details>
      )}
    </section>
  );
}

/** Finished sessions, newest first: what, when, how long, and how much was right on the first try. */
export function SessionList({ rec, initial = 5 }: { rec: Records; initial?: number }) {
  const [all, setAll] = useState(false);
  const rows = [...rec.rows].reverse();
  const shown = all ? rows : rows.slice(0, initial);
  return (
    <section className={css.block} aria-labelledby="ses-h">
      <div className={css.blockHead}>
        <h2 id="ses-h">최근 연습</h2>
        <span>처음에 바로 맞힘</span>
      </div>
      <Rows framed={false} label="연습 기록, 최근 것부터">
        {shown.map((r) => (
          <Row
            key={r.id}
            title={plainFocus(r.focus)}
            description={<>{r.track === 'lips' ? '입모양 연습, ' : ''}{dayLabel(r.endedAt, rec.now)}, <span className="num">{r.minutes}</span>분</>}
            value={<span className={css.sesPct}><span className="num">{pctOf(r.firstCorrect, r.items) ?? 0}</span>%</span>}
            inline
          />
        ))}
      </Rows>
      {rows.length > initial && (
        <button type="button" className={css.allBtn} onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? '최근 것만 보기' : <>전체 보기 <span className="num">{rows.length}</span></>}
        </button>
      )}
    </section>
  );
}

/** What still stands between a practising sound and 익숙해요, in plain words (the rule's numbers stay in 숫자로 보기). */
function needs(s: PhonemeStat): string {
  if (s.n < MASTERY_RULE.minItems) return `${MASTERY_RULE.minItems - s.n}번 더 들어 보면 돼요`;
  if (s.talkers.length < MASTERY_RULE.minTalkers) return `다른 목소리로 ${MASTERY_RULE.minTalkers - s.talkers.length}명 더 들어 보면 돼요`;
  if (s.est < MASTERY_RULE.threshold) return '몇 번 더 처음에 바로 맞히면 돼요';
  return '힌트 없이 소리만으로 한 번 더 들어 보면 돼요';
}

/** 익숙해진 소리: 첫 주부터 오늘까지의 줄 위에 익숙해진 날, 그 아래 가까워지는 소리. */
export function FamiliarView({ rec, limit = 8 }: { rec: Records; limit?: number }) {
  const { cal } = rec;
  const all = Object.values(rec.stats);
  const fam = all.filter((s) => s.state === 'familiar').sort((a, b) => (b.familiarAt ?? 0) - (a.familiarAt ?? 0));
  const near = all.filter((s) => s.state === 'practicing').sort((a, b) => b.est - a.est).slice(0, 3);
  const span = Math.max(1, cal.todayIdx);
  const at = (t: number) => Math.max(0, Math.min(1, (dayIndex(cal, t) ?? 0) / span));
  const latest = fam[0] ? labelOf(fam[0].id) : null;
  return (
    <View
      id="fam-h"
      title="익숙해진 소리"
      result={fam.length
        ? <>지금까지 <span className="num">{fam.length}</span>개가 익숙해졌어요. 가장 최근은 {latest}{josa(latest!, '이에요', '예요')}.</>
        : '아직 익숙해진 소리는 없어요. 여러 목소리로 충분히 들으면 날짜와 함께 올라와요.'}
      note={fam.length > limit ? <>그 밖에 {fam.length - limit}개 더 있어요. <Link to="/records/map">소리 지도에서 모두 보기</Link></> : undefined}
      more={<>익숙해요 기준: 최근에 처음에 바로 맞힘 {pct(MASTERY_RULE.threshold)}% 이상, {MASTERY_RULE.minItems}번 이상, 목소리 {MASTERY_RULE.minTalkers}명 이상. 최근 기록에 더 무게를 둬요.</>}
    >
      {fam.length > 0 && (
        <ol className={css.mst} aria-label="익숙해진 소리, 최근 것부터">
          <li className={css.mstHead} aria-hidden>
            <span />
            <span />
            <span className={css.mstScale}>
              <span style={{ left: 0 }}>{fmtDot(cal.start)}</span>
              <span style={{ left: '100%' }}>오늘</span>
            </span>
          </li>
          {fam.slice(0, limit).map((s) => (
            <li key={s.id}>
              <span className={`${css.mstDate} num`}>{fmtDot(new Date(s.familiarAt ?? s.lastAt))}</span>
              <b className={css.mstGlyph} style={{ ['--c' as string]: bandVar(s.id) }}>{labelOf(s.id)}</b>
              <span className={css.mstLine} aria-hidden>
                <i style={{ left: `${at(s.familiarAt ?? s.lastAt) * 100}%`, background: bandVar(s.id) }} />
              </span>
            </li>
          ))}
        </ol>
      )}
      {near.length > 0 && (
        <div className={css.near}>
          <h3>가까워지는 소리</h3>
          <ul>
            {near.map((s) => (
              <li key={s.id}>
                <b style={{ ['--c' as string]: bandVar(s.id) }}>{labelOf(s.id)}</b>
                <span>{needs(s)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </View>
  );
}

/** 힘듦 1–5 the learner chose after each session; device/mapping dates from 내 귀 노트 as context only. */
export function EffortView({ rec, markers }: { rec: Records; markers: Marker[] }) {
  const pts = rec.rows.filter((r): r is typeof r & { idx: number } => r.idx !== null);
  const rated = rec.rows.filter((r) => r.effort !== null);
  const avg = effortMean(rec.rows);
  const firstAvg = rated.length >= 4 ? rated.slice(0, 3).reduce((a, r) => a + r.effort!, 0) / 3 : null;
  const lastAvg = rated.length >= 4 ? rated.slice(-3).reduce((a, r) => a + r.effort!, 0) / 3 : null;
  const result = !avg
    ? '아직 고른 힘듦이 없어요. 연습을 마치고 고르면 여기에 이어져요.'
    : firstAvg !== null && lastAvg !== null && lastAvg <= firstAvg - 0.5
      ? '처음보다 덜 힘들어졌어요.'
      : firstAvg !== null && lastAvg !== null && lastAvg >= firstAvg + 0.5
        ? '요즘 조금 더 힘들어요. 하루 연습을 줄여도 괜찮아요.'
        : '비슷한 힘듦으로 이어지고 있어요.';
  return (
    <View
      id="ef-h"
      title="힘듦"
      result={result}
      note={<>연습을 마치고 고른 힘듦이에요.{markers.length > 0 && ' 세로 점선은 내 귀 노트에 적은 기기, 조절 날짜예요.'}</>}
      more={avg ? <>최근 <span className="num">{avg.n}</span>번 평균 <span className="num">{avg.mean.toFixed(1)}</span>, 5가 가장 힘든 날이에요.</> : undefined}
    >
      <EffortLine rows={pts} weeks={rec.cal.weeks} markers={markers} />
    </View>
  );
}

/** Band 4: where the noise staircase took each session. The engine's threshold estimate stays in 숫자로 보기. */
export function NoiseView({ rec }: { rec: Records }) {
  const h = snrHistory(rec.sessions, rec.cal);
  const pts = h.points.filter((p): p is typeof p & { idx: number } => p.idx !== null);
  if (!h.points.length) return null;
  const firstP = h.points[0]!;
  const lastP = h.points[h.points.length - 1]!;
  const signed = (db: number) => `${db > 0 ? '+' : db < 0 ? '−' : ''}${Math.abs(Math.round(db))}`;
  const result = h.points.length < 2
    ? '잡음 속 연습을 한 번 했어요. 몇 번 더 하면 흐름이 보여요.'
    : lastP.to <= firstP.from - 3
      ? '처음보다 더 시끄러운 데서도 알아들어요.'
      : lastP.to >= firstP.from + 3
        ? '요즘은 조금 더 조용한 데서 듣고 있어요. 괜찮아요, 앱이 맞춰 가요.'
        : '비슷한 시끄러움에서 듣고 있어요.';
  return (
    <View
      id="snr-h"
      title="잡음 속 듣기"
      result={result}
      note="빈 점은 연습을 시작한 곳, 채운 점은 끝난 곳이에요. 맞히면 잡음을 조금씩 키워서 점이 아래로 내려가요."
      more={<>{h.threshold === null ? '잡음 속 문항이 조금 더 쌓이면 지금 알아듣는 잡음 크기를 추정해요.' : <>지금 알아듣는 잡음 크기(추정): 말소리보다 <span className="num">{signed(h.threshold)} dB</span>.</>} 참고 값이고, 청력검사 결과가 아니에요.</>}
    >
      <NoiseLine points={pts} weeks={rec.cal.weeks} />
    </View>
  );
}

/**
 * Listening first-try accuracy and real-life check-ins, week by week, side by side. The check-in is the learner's
 * own feeling about one situation (state/reallife): never combined with practice, never called an effect.
 */
export function LifeView({ rec }: { rec: Records }) {
  const entries = useRealLife((s) => s.entries);
  const { weeks, outside } = practiceAndLife(rec.sessions, entries, rec.cal);
  const inRange = weeks.flatMap((w) => w.checkins);
  const last = rec.cal.weeks.length - 1;
  const latest = inRange[inRange.length - 1];
  return (
    <View
      id="life-h"
      title="연습과 실생활"
      result={latest
        ? <>최근에는 {SITUATIONS[latest.situation].where} {RATING_LABEL[latest.rating]}.</>
        : '아직 실생활 체크가 없어요. 2주에 한 번, 1분이면 돼요.'}
      note={inRange.length ? <><b>나란히 놓기만 해요.</b> 둘이 같이 움직여도 연습 때문이라고 단정하지 않아요.</> : outside ? `이 기간 밖의 체크 ${outside}번은 여기 없어요.` : undefined}
    >
      <div className={css.life} style={{ ['--n' as string]: weeks.length }}>
        <span className={css.lifeCap} aria-hidden>듣기 연습, 처음에 바로 맞힌 만큼</span>
        <ol className={css.lifeLane} aria-label="주별 듣기 연습, 처음에 바로 맞힘">
          {weeks.map((w) => {
            const p = pctOf(w.k, w.n);
            return (
              <li key={w.w} data-empty={p === null || undefined}>
                <span className={css.lifeBar} aria-hidden><i style={{ height: `${p ?? 0}%` }} /></span>
                <span className="visually-hidden">{fmtDot(w.start)} 주 {p === null ? '연습 없음' : `${w.n}문항 중 ${w.k}문항, ${p}퍼센트`}</span>
              </li>
            );
          })}
        </ol>
        <span className={css.lifeCap} aria-hidden>실생활 체크, 알아들은 만큼</span>
        <ol className={css.lifeLane} aria-label="주별 실생활 체크">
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
      {inRange.length === 0 && (
        <ButtonLink to="/reallife" variant="secondary" size="md" icon={<NotePencil size={18} aria-hidden />}>실생활 체크 1분</ButtonLink>
      )}
    </View>
  );
}

