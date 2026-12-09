import { useMemo } from 'react';
import { m as motion } from 'motion/react';
import { SessionList } from '../../components/records/Panels';
import { StatRow } from '../../components/records/StatRow';
import { useRecords } from '../../components/records/useRecords';
import { WeekTicks } from '../../components/charts/Calendar';
import { ButtonLink } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { Row, Rows } from '../../components/ui/Row';
import { enter, useCalm } from '../../components/ui/useCalm';
import { PHONEMES } from '../../data/phonemes';
import { todayPlan } from '../../session/plan';
import { useProfile } from '../../state/profile';
import { WEEKLY_GOAL, totals } from '../../state/records';
import css from './Records.module.css';

/** No practice yet: what this page will hold in two lines, and the one way to start (no sample numbers). */
function Empty() {
  const profile = useProfile((p) => p);
  const plan = todayPlan(profile, []);
  return (
    <section className={`${css.empty} sq`} aria-labelledby="rec-empty-h">
      <h2 id="rec-empty-h">아직 연습 기록이 없어요</h2>
      <p>연습을 한 번 마치면 연습한 날과 시간, 첫 시도에 맞힌 비율이 여기에 쌓여요. 예시 숫자 없이, 내가 한 연습만 보여 줘요.</p>
      {profile.onboarded
        ? <ButtonLink to="/session/today" variant="primary">{plan.listening ? `첫 연습 ${plan.minutes}분 시작` : `듣기 연습 ${plan.minutes}분 해 보기`}</ButtonLink>
        : <ButtonLink to="/welcome" variant="primary">내 시작점 3분 만들기</ButtonLink>}
    </section>
  );
}

/**
 * 연습 기록(결정 0017): "이번 주 무엇을 했나" 하나만 답한다. 숫자 칸 셋(나 탭과 같은 부품) → 이번 주 막대 → 최근 연습 5줄과
 * 전체 보기. 소리 지도와 바꿔 들은 짝, 힘듦·잡음·실생활 그래프는 한 줄씩 '자세히' 화면으로 보낸다.
 */
export function RecordsHome() {
  const reduce = useCalm();
  const rec = useRecords();
  const dailyGoal = useProfile((p) => p.minutes);
  const empty = rec.sessions.length === 0;
  const wk = rec.cal.weeks[rec.cal.weeks.length - 1]!;
  const week = useMemo(() => totals(rec.sessions.filter((s) => s.startedAt >= wk.start.getTime())), [rec.sessions, wk]);

  return (
    <div className={css.page}>
      <PageHead
        back={{ to: '/me', label: '나' }}
        title="연습 기록"
        lead={empty ? '연습한 날과 시간이 이 기기에 쌓여요. 점수보다 흐름을 봐요.' : '이번 주에 한 연습이에요. 쉰 날은 비워 두고, 연속 기록은 세지 않아요.'}
      />

      <div className={css.stack}>
        {empty ? (
          <motion.div {...enter(0, reduce)}><Empty /></motion.div>
        ) : (
          <>
            <motion.section className={css.section} aria-labelledby="week-h" {...enter(0, reduce)}>
              <div className={css.secHead}>
                <h2 id="week-h">이번 주</h2>
                <span>목표 주 {WEEKLY_GOAL}일</span>
              </div>
              <StatRow t={week} label="이번 주 연습" />
              {!week.sessions && <p className={css.note}>이번 주는 아직 연습하지 않았어요. 쉬어도 괜찮아요.</p>}
              <div className={css.week}>
                <WeekTicks days={wk.days} todayIdx={rec.cal.todayIdx} weeklyGoal={WEEKLY_GOAL} dailyGoal={dailyGoal} />
              </div>
            </motion.section>
            <motion.div {...enter(1, reduce)}><SessionList rec={rec} /></motion.div>
          </>
        )}

        <motion.nav className={css.section} aria-labelledby="more-h" {...enter(2, reduce)}>
          <div className={css.secHead}><h2 id="more-h">더 자세히</h2></div>
          <Rows framed={false}>
            <Row
              to="/records/map"
              title="소리 지도 자세히"
              description="소리 20개가 어디까지 왔는지, 자주 바꿔 들은 짝"
              value={<><span className="num">{rec.totals.familiar}/{PHONEMES.length}</span> 익숙해요</>}
            />
            <Row to="/records/trends" title="흐름 자세히" description="익숙해진 소리, 힘듦, 잡음 속 듣기, 실생활을 하나씩" />
          </Rows>
        </motion.nav>
      </div>
    </div>
  );
}
