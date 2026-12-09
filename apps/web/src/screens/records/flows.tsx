import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { NotePencil } from '@phosphor-icons/react';
import type { Records } from '../../components/records/useRecords';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { ButtonLink } from '../../components/ui/Button';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { fmtDot } from '../../lib/dates';
import { josa } from '../../lib/josa';
import { pctOf } from '../../lib/stats';
import { RATING_LABEL, SITUATIONS, useRealLife } from '../../state/reallife';
import { MASTERY_RULE, dayIndex, labelOf, practiceAndLife, type PhonemeStat } from '../../state/records';
import css from './Records.module.css';

/*
 * 흐름 자세히의 두 흐름(익숙해진 소리, 연습과 실생활)을 이 화면 글자 규칙(15px 이상, ink-2까지)으로 다시 그린 것.
 * 내용과 문장은 components/records/Panels와 같다. 힘듦·잡음 속은 Panels 것을 그대로 쓴다.
 */

const BY_ID = new Map(PHONEMES.map((p) => [p.id, p]));
const bandVar = (id: string) => BAND_VAR[bandOf(BY_ID.get(id)?.hz ?? 1000)];
const SIT_SHORT = { family: '가족', phone: '전화', meeting: '회의', noise: '소음', public: '창구' } as const;

/** 한 흐름: 제목 → 결과 한 줄 → 그림 하나 → 짧은 설명 → 숫자로 보기 */
function Flow({ id, title, result, children, note, more }: { id: string; title: string; result: ReactNode; children?: ReactNode; note?: ReactNode; more?: ReactNode }) {
  return (
    <section className={css.flow} aria-labelledby={id}>
      <h2 id={id} className={css.flowH}>{title}</h2>
      <p className={css.result}>{result}</p>
      <div className={css.fig}>{children}</div>
      {note && <p className={css.note}>{note}</p>}
      {more && (
        <details className={css.moreNum}>
          <summary>숫자로 보기</summary>
          <div>{more}</div>
        </details>
      )}
    </section>
  );
}

/** What still stands between a practising sound and 익숙해요, in plain words. */
function needs(s: PhonemeStat): string {
  if (s.n < MASTERY_RULE.minItems) return `${MASTERY_RULE.minItems - s.n}번 더 들어 보면 돼요`;
  if (s.talkers.length < MASTERY_RULE.minTalkers) return `다른 목소리로 ${MASTERY_RULE.minTalkers - s.talkers.length}명 더 들어 보면 돼요`;
  if (s.est < MASTERY_RULE.threshold) return `첫 시도 ${pct(MASTERY_RULE.threshold)}%를 넘기면 돼요`;
  return '힌트 없이 소리만으로 한 번 더 들어 보면 돼요';
}

/** 익숙해진 소리: 첫 주부터 오늘까지의 줄 위에 익숙해진 날, 그 아래 가까워지는 소리. */
export function FamiliarFlow({ rec, limit = 8 }: { rec: Records; limit?: number }) {
  const { cal } = rec;
  const all = Object.values(rec.stats);
  const fam = all.filter((s) => s.state === 'familiar').sort((a, b) => (b.familiarAt ?? 0) - (a.familiarAt ?? 0));
  const near = all.filter((s) => s.state === 'practicing').sort((a, b) => b.est - a.est).slice(0, 3);
  const span = Math.max(1, cal.todayIdx);
  const at = (t: number) => Math.max(0, Math.min(1, (dayIndex(cal, t) ?? 0) / span));
  const latest = fam[0] ? labelOf(fam[0].id) : null;
  return (
    <Flow
      id="fam-h"
      title="익숙해진 소리"
      result={fam.length
        ? <>지금까지 <span className="num">{fam.length}</span>개가 익숙해졌어요. 가장 최근은 {latest}{josa(latest!, '이에요', '예요')}.</>
        : '아직 익숙해진 소리는 없어요. 여러 목소리로 충분히 들으면 날짜와 함께 올라와요.'}
      note={fam.length > limit ? <>그 밖에 {fam.length - limit}개 더 있어요. <Link to="/records/map">소리 지도에서 모두 보기</Link></> : undefined}
      more={<>익숙해요 기준: 최근 첫 시도 정답 {pct(MASTERY_RULE.threshold)}% 이상, {MASTERY_RULE.minItems}번 이상, 목소리 {MASTERY_RULE.minTalkers}명 이상. 최근 기록에 더 무게를 둬요.</>}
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
                {/* 지금 첫 시도 정답과 익숙해요 선(점선) */}
                <span className={css.nearMeter} aria-hidden>
                  <i style={{ width: `${pct(s.est)}%`, background: bandVar(s.id) }} />
                  <u style={{ left: `${pct(MASTERY_RULE.threshold)}%` }} />
                </span>
                <span className={`${css.nearPct} num`}><span className="visually-hidden">지금 첫 시도 정답 </span>{pct(s.est)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Flow>
  );
}

/**
 * Listening first-try accuracy and real-life check-ins, week by week, side by side. The check-in is the learner's
 * own feeling about one situation (state/reallife): never combined with practice, never called an effect.
 */
export function LifeFlow({ rec }: { rec: Records }) {
  const entries = useRealLife((s) => s.entries);
  const { weeks, outside } = practiceAndLife(rec.sessions, entries, rec.cal);
  const inRange = weeks.flatMap((w) => w.checkins);
  const last = rec.cal.weeks.length - 1;
  const latest = inRange[inRange.length - 1];
  return (
    <Flow
      id="life-h"
      title="연습과 실생활"
      result={latest
        ? <>최근에는 {SITUATIONS[latest.situation].where} {RATING_LABEL[latest.rating]}.</>
        : '아직 실생활 체크가 없어요. 2주에 한 번, 1분이면 돼요.'}
      note={inRange.length ? <><b>나란히 놓기만 해요.</b> 둘이 같이 움직여도 연습 때문이라고 단정하지 않아요.</> : outside ? `이 기간 밖의 체크 ${outside}번은 여기 없어요.` : undefined}
    >
      <div className={css.life} style={{ ['--n' as string]: weeks.length }}>
        <span className={css.lifeCap} aria-hidden>듣기 연습, 첫 시도에 맞힌 만큼</span>
        <ol className={css.lifeLane} aria-label="주별 듣기 연습 첫 시도 정답">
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
    </Flow>
  );
}
