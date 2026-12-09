import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Printer } from '@phosphor-icons/react';
import { CaretRight } from '../../components/icons/lite';
import { useRecords, type Records } from '../../components/records/useRecords';
import { Badge } from '../../components/ui/Badge';
import { ButtonLink } from '../../components/ui/Button';
import { KpiStrip } from '../../components/ui/KpiStrip';
import { Line, Lines } from '../../components/ui/Lines';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
import { PHONEMES } from '../../data/phonemes';
import { familiarPairs, pairMastery } from '../../learn/pairs';
import { pctOf } from '../../lib/stats';
import { todayPlan } from '../../session/plan';
import { useEarNotes } from '../../state/notes';
import { dayLabel, type PhonemeMastery } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { WEEKLY_GOAL, effortMean, totals } from '../../state/records';
import { useMe, useVoiceSessions } from '../me/meStore';
import { lessonName, letters } from './parts';
import { MiniMap } from './Tile';
import { WeekBars } from './WeekBars';
import css from './Records.module.css';

const SHOWN = 5;

function Empty({ rec }: { rec: Records }) {
  const profile = useProfile((p) => p);
  const plan = todayPlan(profile, []);
  const wk = rec.cal.weeks[rec.cal.weeks.length - 1]!;
  return (
    <Panel title="아직 연습 기록이 없어요" titleId="rec-empty-h">
      <div className={css.emptyBox}>
        <p className={css.emptyText}>연습을 마치면 날과 시간, 익숙해진 짝이 쌓여요.</p>
        <div className={css.emptyAct}>
          {profile.onboarded ? (
            <ButtonLink to="/session/today" variant="primary">
              {plan.listening ? `첫 연습 ${plan.minutes}분 시작` : `듣기 연습 ${plan.minutes}분 해 보기`}
            </ButtonLink>
          ) : (
            <ButtonLink to="/welcome" variant="primary">내 시작점 3분 만들기</ButtonLink>
          )}
        </div>
        <div className={css.emptyWeek}>
          <WeekBars days={wk.days} todayIdx={rec.cal.todayIdx} dailyGoal={profile.minutes} hidden compact />
        </div>
      </div>
    </Panel>
  );
}

function Sessions({ rec }: { rec: Records }) {
  const [all, setAll] = useState(false);
  const rows = [...rec.rows].reverse();
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <Panel
      title="최근 연습"
      titleId="ses-h"
      meta="처음에 바로 맞힘"
      flush
    >
      <ul className={css.sesList} aria-label="연습 기록, 최근 것부터">
        {shown.map((r) => {
          const name = lessonName(r.title, r.focus);
          const abc = letters(r.focus);
          return (
            <li key={r.id} className={css.sesRow}>
              <span className={css.sesDay}>{dayLabel(r.endedAt, rec.now)}</span>
              <span className={css.sesWhat}>
                <b>{name}</b>
                {r.track === 'lips' && (
                  <Badge tone="accent" className={css.sesTag}>
                    <span className="visually-hidden">, </span>독화
                  </Badge>
                )}
                {abc !== name && (
                  <span className={css.jamo}>
                    <span className="visually-hidden">, </span>{abc}
                  </span>
                )}
              </span>
              <span className={css.sesMin}>
                <span className="visually-hidden">, </span>
                <span className="num">{r.minutes}</span>분
              </span>
              <span className={css.sesPct}>
                <span className="visually-hidden">, 처음에 바로 맞힘 </span>
                <span className="num">{pctOf(r.firstCorrect, r.items) ?? 0}</span>%
              </span>
            </li>
          );
        })}
      </ul>
      {rows.length > SHOWN && (
        <div className={css.sesFoot}>
          <button type="button" className={css.allBtn} onClick={() => setAll(!all)} aria-expanded={all}>
            {all ? '최근 것만 보기' : <>전체 보기 <span className="num">{rows.length}</span></>}
          </button>
        </div>
      )}
    </Panel>
  );
}

/**
 * 기록(v6, 결정 0024):
 * 최상위 독립 탭으로 승격. 상단 4칸 KPI 스트립 → 7:5(이번 주 그래프 : 소리 지도·흐름·노트·가족 목소리) → 최근 연습 표.
 * 병원에 보여 줄 A4 보고서 인쇄가 머리 오른쪽에서 한 번 누르기로 바로 열린다.
 */
export function RecordsHome() {
  const rec = useRecords();
  const dailyGoal = useProfile((p) => p.minutes);
  const notes = useEarNotes((s) => s.notes);
  const me = useMe((s) => s);
  const voices = useVoiceSessions();
  const empty = rec.sessions.length === 0;
  const wk = rec.cal.weeks[rec.cal.weeks.length - 1]!;
  const week = useMemo(() => totals(rec.sessions.filter((s) => s.startedAt >= wk.start.getTime())), [rec.sessions, wk]);
  const first = pctOf(week.firstCorrect, week.items);
  const stateOf = (id: string): PhonemeMastery['state'] => rec.mastery[id]?.state ?? 'new';
  const rated = rec.rows.filter((r) => r.effort !== null).slice(-10);
  const effort = effortMean(rec.rows, 10);
  const familiar = rec.totals.familiar;
  const pairs = useMemo(() => familiarPairs(pairMastery(rec.sessions)), [rec.sessions]);
  const voiceValue = voices.length ? `가족 ${voices.length}명` : me.invites.length ? `초대 ${me.invites.length}명` : '초대하기';

  return (
    <div className={`${css.page} hub`}>
      <SheetHead
        title="연습 기록"
        summary={empty ? '연습한 날과 시간이 이 기기에 쌓여요.' : '쉰 날은 비워 두고, 연속 기록은 세지 않아요.'}
        actions={
          <ButtonLink
            to="/records/report"
            variant="secondary"
            size="lg"
            icon={<Printer size={18} weight="bold" aria-hidden />}
            viewTransition
          >
            병원에 보여 줄 보고서
          </ButtonLink>
        }
      />

      {!empty && (
        <KpiStrip
          label="누적 연습 요약"
          items={[
            {
              key: 'familiar',
              label: '익숙해진 소리',
              value: `${familiar}`,
              unit: `/ ${PHONEMES.length}`,
              lead: true,
              to: '/records/map',
            },
            {
              key: 'days',
              label: '누적 연습한 날',
              value: rec.totals.days,
              unit: '일',
            },
            {
              key: 'pairs',
              label: '익숙한 짝',
              value: pairs,
              unit: '개',
            },
            {
              key: 'minutes',
              label: '누적 연습 시간',
              value: rec.totals.minutes,
              unit: '분',
            },
          ]}
        />
      )}

      <div className={css.midGrid}>
        <div className={css.mainCol}>
          {empty ? (
            <Empty rec={rec} />
          ) : (
            <Panel
              title="이번 주"
              titleId="week-h"
              meta={
                <span className={css.goalKey}>
                  <i aria-hidden="true" />하루 목표 {dailyGoal}분, 주 {WEEKLY_GOAL}일
                </span>
              }
            >
              <div className={css.weekBody}>
                <dl className={css.nums} aria-label="이번 주 연습">
                  <div>
                    <dt>연습한 날</dt>
                    <dd><span className="num">{week.days}</span><small>일</small></dd>
                  </div>
                  <div>
                    <dt>연습 시간</dt>
                    <dd><span className="num">{week.minutes}</span><small>분</small></dd>
                  </div>
                  <div>
                    <dt>익숙한 짝</dt>
                    <dd><span className="num">{pairs}</span><small>개</small></dd>
                  </div>
                </dl>
                <div className={css.weekPlot}>
                  <WeekBars
                    days={wk.days}
                    todayIdx={rec.cal.todayIdx}
                    dailyGoal={dailyGoal}
                    label={`이번 주 연습 시간, 하루 목표 ${dailyGoal}분, 주 ${WEEKLY_GOAL}일`}
                  />
                </div>
              </div>
              {!week.sessions && <p className={css.note}>이번 주는 아직 연습하지 않았어요. 쉬어도 괜찮아요.</p>}
              {first !== null && (
                <p className={css.firstLine}>
                  처음에 바로 맞힘 <b className="num">{first}%</b>, 80% 안팎이면 알맞아요
                </p>
              )}
            </Panel>
          )}
        </div>

        <nav className={css.sideCol} aria-label="더 자세히">
          <Link
            to="/records/map"
            className={css.mapCard}
            aria-label={`소리 지도 자세히, 소리 ${PHONEMES.length}개 중 ${familiar}개 익숙해요, 자주 바꿔 들은 짝`}
            viewTransition
          >
            <div className={css.cardTop}>
              <span className={css.cardTitle}>소리 지도 자세히</span>
              <span className={css.cardVal}>
                <b className="num">{familiar}</b>/{PHONEMES.length}
                <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />
              </span>
            </div>
            <MiniMap stateOf={stateOf} letters />
          </Link>

          <Panel title="기록 도구" titleId="rec-tools" flush>
            <div className={css.panelLines}>
              <Lines id="rec-tools-list">
                <Line
                  to="/records/trends"
                  title="흐름 자세히"
                  meta={
                    rated.length >= 2
                      ? <>힘듦 평균 <span className="num">{effort!.mean.toFixed(1)}</span>/5</>
                      : <>익숙해진 소리 <span className="num">{familiar}</span>개</>
                  }
                />
                <Line
                  to="/records/notes"
                  title="내 귀 노트"
                  meta={notes.length ? <>노트 <span className="num">{notes.length}</span>개</> : '첫 노트 쓰기'}
                />
                <Line
                  to="/me/family"
                  title="가족 목소리로 연습"
                  meta={voiceValue}
                />
                <Line
                  to="/records/report"
                  title="병원에 보여 줄 보고서"
                  meta="한 장으로 인쇄"
                />
              </Lines>
            </div>
          </Panel>
        </nav>
      </div>

      {!empty && <Sessions rec={rec} />}
    </div>
  );
}
