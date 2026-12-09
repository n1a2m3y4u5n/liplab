import { useMemo, useState } from 'react';
import { m as motion } from 'motion/react';
import { useRecords, type Records } from '../../components/records/useRecords';
import { ButtonLink } from '../../components/ui/Button';
import { enter, useCalm } from '../../components/ui/useCalm';
import { PHONEMES } from '../../data/phonemes';
import { familiarPairs, pairMastery } from '../../learn/pairs';
import { pctOf } from '../../lib/stats';
import { todayPlan } from '../../session/plan';
import { dayLabel, type PhonemeMastery } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { WEEKLY_GOAL, effortMean, totals } from '../../state/records';
import { Head, lessonName, letters } from './parts';
import { MiniMap, Tile } from './Tile';
import tile from './Tile.module.css';
import { WeekBars } from './WeekBars';
import css from './Records.module.css';

const SHOWN = 5;

/** No practice yet: what this page will hold in one sentence, and the one way to start (no sample numbers). */
function Empty({ rec }: { rec: Records }) {
  const profile = useProfile((p) => p);
  const plan = todayPlan(profile, []);
  const wk = rec.cal.weeks[rec.cal.weeks.length - 1]!;
  return (
    <section className={css.empty} aria-labelledby="rec-empty-h">
      <h2 id="rec-empty-h">아직 연습 기록이 없어요</h2>
      {/* 회색 설명 문단 대신 잉크색 한 줄(결정 0020) */}
      <p>연습을 마치면 날과 시간, 익숙해진 짝이 쌓여요.</p>
      {profile.onboarded
        ? <ButtonLink to="/session/today" variant="primary">{plan.listening ? `첫 연습 ${plan.minutes}분 시작` : `듣기 연습 ${plan.minutes}분 해 보기`}</ButtonLink>
        : <ButtonLink to="/welcome" variant="primary">내 시작점 3분 만들기</ButtonLink>}
      {/* 이번 주 막대 자리: 연습하면 여기에 막대가 선다(빈 칸과 목표 점선만) */}
      <div className={css.emptyWeek}>
        <WeekBars days={wk.days} todayIdx={rec.cal.todayIdx} dailyGoal={profile.minutes} hidden compact />
      </div>
    </section>
  );
}

/**
 * 최근 연습: 한 줄에 날, 수업 이름(굵게)과 그 수업의 자모, 시간, 처음에 바로 맞힌 비율. 5줄과 전체 보기.
 * 휴대폰에서는 자모가 늘 이름 아래 줄이다(이름이 짧은 줄만 한 줄로 붙어 줄마다 높이가 달랐다, 디자이너 3차 채점).
 */
function Sessions({ rec }: { rec: Records }) {
  const [all, setAll] = useState(false);
  const rows = [...rec.rows].reverse();
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <section className={css.ses} aria-labelledby="ses-h">
      <div className={css.cardHead}>
        <h2 id="ses-h">최근 연습</h2>
        <span>처음에 바로 맞힘</span>
      </div>
      <ul className={css.sesList} aria-label="연습 기록, 최근 것부터">
        {shown.map((r) => {
          const name = lessonName(r.title, r.focus);
          const abc = letters(r.focus);
          return (
            <li key={r.id} className={css.sesRow}>
              <span className={css.sesDay}>{dayLabel(r.endedAt, rec.now)}</span>
              <span className={css.sesWhat}>
                <b>{name}</b>
                {r.track === 'lips' && <span className={css.tag}><span className="visually-hidden">, </span>독화</span>}
                {abc !== name && <span className={css.jamo}><span className="visually-hidden">, </span>{abc}</span>}
              </span>
              <span className={css.sesMin}><span className="visually-hidden">, </span><span className="num">{r.minutes}</span>분</span>
              <span className={css.sesPct}><span className="visually-hidden">, 처음에 바로 맞힘 </span><span className="num">{pctOf(r.firstCorrect, r.items) ?? 0}</span>%</span>
            </li>
          );
        })}
      </ul>
      {rows.length > SHOWN && (
        <button type="button" className={css.allBtn} onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? '최근 것만 보기' : <>전체 보기 <span className="num">{rows.length}</span></>}
        </button>
      )}
    </section>
  );
}

/**
 * 연습 기록(결정 0020): "이번 주 무엇을 했나"를 맨 위 판 하나로 답한다(숫자 셋 + 통 막대, 목표는 점선 하나, 쪽 폭을 다 쓴다).
 * 그 아래 최근 연습 줄과, 옆(PC)·아래(휴대폰)에 자세히 볼 두 타일(소리 지도 20칸, 힘듦 흐름).
 * 대표 숫자 셋째는 '익숙한 짝'이다. 처음에 바로 맞힌 %는 문제가 맞춰 어려워져 80% 근처에 머물러서, 큰 숫자로 두면
 * 늘지 않는 성적표처럼 읽힌다(언어재활사·시니어 3차 채점). 그 %는 판 아래 잉크색 한 줄로 작게 둔다.
 */
export function RecordsHome() {
  const calm = useCalm();
  const rec = useRecords();
  const dailyGoal = useProfile((p) => p.minutes);
  const empty = rec.sessions.length === 0;
  const wk = rec.cal.weeks[rec.cal.weeks.length - 1]!;
  const week = useMemo(() => totals(rec.sessions.filter((s) => s.startedAt >= wk.start.getTime())), [rec.sessions, wk]);
  const first = pctOf(week.firstCorrect, week.items);
  const stateOf = (id: string): PhonemeMastery['state'] => rec.mastery[id]?.state ?? 'new';
  const rated = rec.rows.filter((r) => r.effort !== null).slice(-10);
  const effort = effortMean(rec.rows, 10);
  const familiar = rec.totals.familiar;
  const pairs = useMemo(() => familiarPairs(pairMastery(rec.sessions)), [rec.sessions]);

  return (
    <div className={css.page}>
      <Head
        back={{ to: '/me', label: '나' }}
        title="연습 기록"
        line={empty ? '연습한 날과 시간이 이 기기에 쌓여요.' : '쉰 날은 비워 두고, 연속 기록은 세지 않아요.'}
      />

      <div className={css.home}>
        {empty ? (
          <motion.div className={css.homeMain} {...enter(0, calm)}><Empty rec={rec} /></motion.div>
        ) : (
          <>
            <motion.section className={css.weekCard} aria-labelledby="week-h" {...enter(0, calm)}>
              <div className={css.cardHead}>
                <h2 id="week-h">이번 주</h2>
                <span className={css.goalKey}><i aria-hidden />하루 목표 {dailyGoal}분, 주 {WEEKLY_GOAL}일</span>
              </div>
              <div className={css.weekBody}>
                <dl className={css.nums} aria-label="이번 주 연습">
                  <div><dt>연습한 날</dt><dd><span className="num">{week.days}</span><small>일</small></dd></div>
                  <div><dt>연습 시간</dt><dd><span className="num">{week.minutes}</span><small>분</small></dd></div>
                  <div><dt>익숙한 짝</dt><dd><span className="num">{pairs}</span><small>개</small></dd></div>
                </dl>
                <div className={css.weekPlot}>
                  <WeekBars days={wk.days} todayIdx={rec.cal.todayIdx} dailyGoal={dailyGoal} label={`이번 주 연습 시간, 하루 목표 ${dailyGoal}분, 주 ${WEEKLY_GOAL}일`} />
                </div>
              </div>
              {!week.sessions && <p className={css.note}>이번 주는 아직 연습하지 않았어요. 쉬어도 괜찮아요.</p>}
              {first !== null && (
                <p className={css.firstLine}>처음에 바로 맞힘 <b className="num">{first}%</b>, 80% 안팎이면 알맞아요</p>
              )}
            </motion.section>
            <motion.div className={css.homeMain} {...enter(1, calm)}><Sessions rec={rec} /></motion.div>
          </>
        )}

        <motion.nav className={css.more} aria-label="더 자세히" {...enter(2, calm)}>
          <Tile
            to="/records/map" name="소리 지도 자세히" tone="lilac"
            label={`소리 지도 자세히, 소리 ${PHONEMES.length}개 중 ${familiar}개 익숙해요, 자주 바꿔 들은 짝`}
          >
            <span className={tile.big}>{familiar}<small>/{PHONEMES.length} 익숙해요</small></span>
            <MiniMap stateOf={stateOf} letters />
          </Tile>
          <Tile
            to="/records/trends" name="흐름 자세히" tone="sky" fill
            label={`흐름 자세히, 익숙해진 소리, 힘듦, 잡음 속 듣기, 실생활${effort ? `, 최근 힘듦 평균 5점 중 ${effort.mean.toFixed(1)}, 5가 가장 힘들어요` : ''}`}
          >
            {rated.length >= 2 ? (
              <>
                {/* 칩은 한 줄(휴대폰 반 칸에서 두 줄로 꺾였다, 디자이너 3차 채점). 1~5 눈금 뜻은 읽기 이름에 */}
                <span className={`${tile.chip} ${css.effortChip}`}>힘듦 평균 <b className="num">{effort!.mean.toFixed(1)}</b>/5</span>
                <span className={css.effort}>{rated.map((r) => <i key={r.id} style={{ height: `${(r.effort! / 5) * 100}%` }} />)}</span>
              </>
            ) : (
              <>
                <span className={tile.chip}>익숙해진 소리 {familiar}개</span>
                <span className={css.effort} data-empty>{[2, 3, 2, 4, 3, 2].map((h, i) => <i key={i} style={{ height: `${h * 20}%` }} />)}</span>
              </>
            )}
          </Tile>
        </motion.nav>
      </div>
    </div>
  );
}
