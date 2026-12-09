import { Link } from 'react-router';
import { ArrowRight, ChatCircle, CornersOut } from '@phosphor-icons/react';
import { CaretRight } from '../../components/icons/lite';
import { Badge } from '../../components/ui/Badge';
import { ButtonLink } from '../../components/ui/Button';
import { Line, Lines } from '../../components/ui/Lines';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
import { doneWord } from '../../learn/core';
import { josa } from '../../lib/josa';
import { usePractice } from '../../state/practice';
import { dueInfo, useRealLife } from '../../state/reallife';
import { useConcept, type NextReview } from './data';
import { TrackLive } from './live';
import { HomeworkSlot, hello } from './parts';
import css from './Today.module.css';

/**
 * 홈(v6, 결정 0024):
 * 한 화면의 할 일 — 오늘 바로 할 추천 연습 1개를 실시간 재료 무대와 함께 시작하고,
 * 나머지 3가지 훈련 영역과 이번 주 기록·현장 대화 도구를 한눈에 본다.
 * 12컬럼 닫힌 그리드: 상단 7:5(재료 무대 : 이번 주 요약 + 빠른 대화) → 하단 3등분(다른 연습 3종).
 */
export function Today() {
  const { learn, name, now, order, week, todayMin, goalMin, met, tomorrow } = useConcept();
  const sessions = usePractice((s) => s.sessions);
  const reallife = useRealLife((s) => s.entries);
  const { plan } = learn;
  const rec = learn.recommended;
  const t = now[rec];
  const metDay = rec === 'listen' && met && !plan.first;
  const days = week.filter((d) => (d.minutes ?? 0) > 0).length;
  const weekMin = Math.round(week.reduce((a, d) => a + (d.minutes ?? 0), 0));
  const lifeDue = dueInfo(reallife).due;
  const others = order.filter((id) => id !== rec);

  const greet = metDay ? (
    <>
      {name ? `${name}님, ` : ''}오늘 <b className="num">{todayMin}</b>분 연습했어요
    </>
  ) : (
    <>
      {name ? `${name}님, ` : ''}{hello(sessions, plan.first, met)}
      {!plan.first && (
        <>
          {' · '}오늘 <b className="num">{todayMin}</b>{met ? '' : `/${goalMin}`}분
        </>
      )}
    </>
  );

  const primaryActions = metDay ? (
    <>
      <ButtonLink
        to={tomorrow ? '/practice/review' : '/practice?track=listen'}
        variant="primary"
        size="lg"
        iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
        viewTransition
      >
        {tomorrow ? <>복습 <span className="num">{tomorrow.n}</span>짝 미리 듣기</> : '내일 할 것 보기'}
      </ButtonLink>
      <ButtonLink to={t.to} variant="secondary" size="lg" viewTransition>
        {t.go}
      </ButtonLink>
    </>
  ) : (
    <ButtonLink
      to={t.to}
      variant="primary"
      size="lg"
      iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
      viewTransition
    >
      {t.go}
    </ButtonLink>
  );

  return (
    <div className={`${css.page} hub`}>
      <SheetHead
        meta={greet}
        title={metDay ? '오늘 목표를 채웠어요' : t.title}
        summary={metDay ? restLine(tomorrow, t.title) : t.why}
        actions={primaryActions}
      />

      <div className={css.topGrid}>
        <section className={css.stagePanel} data-track={rec} aria-label={`${t.name} 미리보기`}>
          <div className={css.stageHead}>
            <span className={css.stageWhere}>
              <b>{t.name}</b> {t.where}
            </span>
            <span className={css.stageProg}>
              {t.total ? (
                <>
                  {doneWord(t.id)} <b className="num">{t.done}</b>/{t.total}
                </>
              ) : (
                '처음 시작해요'
              )}
            </span>
          </div>
          <div className={css.stageLive}>
            <TrackLive id={rec} learn={learn} size="lg" clockId="today" chips />
          </div>
        </section>

        <div className={css.rail}>
          <HomeworkSlot />

          <Panel
            title="이번 주"
            titleId="today-week"
            action={<Link to="/records" className={css.headLink} viewTransition>기록 전체</Link>}
            flush
          >
            <div className={css.panelLines}>
              <Lines id="today-week-list">
                <Line
                  to="/records"
                  title="연습한 날"
                  meta={<><span className="num">{days}</span>일, <span className="num">{weekMin}</span>분</>}
                />
                {tomorrow && (
                  <Line
                    to="/practice/review"
                    title="다시 들을 짝"
                    meta={<>{tomorrow.when} <span className="num">{tomorrow.n}</span>짝</>}
                  />
                )}
                {lifeDue && <Line to="/reallife" title="실생활 체크 1분" meta="2주에 한 번" />}
                <Line to="/records/map" title="내 소리 지도" meta="20개 소리" />
                <Line to="/records/report" title="병원에 보여 줄 보고서" meta="한 장 인쇄" />
              </Lines>
            </div>
          </Panel>

          <Panel title="지금 바로 대화" titleId="today-quick-talk">
            <div className={css.quickGrid}>
              <Link to="/cards" className={css.quickCard} viewTransition>
                <CornersOut size={20} weight="bold" aria-hidden className={css.quickIcon} />
                <span className={css.quickLabel}>큰 글씨 카드</span>
                <CaretRight size={16} weight="bold" aria-hidden className={css.quickChev} />
              </Link>
              <Link to="/cards/across" className={css.quickCard} viewTransition>
                <ChatCircle size={20} weight="bold" aria-hidden className={css.quickIcon} />
                <span className={css.quickLabel}>마주 보고 글로</span>
                <CaretRight size={16} weight="bold" aria-hidden className={css.quickChev} />
              </Link>
            </div>
          </Panel>
        </div>
      </div>

      <section className={css.moreSec} aria-labelledby="today-more">
        <div className={css.moreHead}>
          <h2 id="today-more" className={css.moreTitle}>다른 연습</h2>
        </div>
        <div className={css.trackGrid}>
          {others.map((id) => {
            const item = now[id];
            const ratio = item.total > 0 ? Math.min(100, Math.round((item.done / item.total) * 100)) : 0;
            return (
              <Link key={id} to={`/practice?track=${id}`} className={css.trackCard} viewTransition>
                <div className={css.trackTop}>
                  <span className={css.trackName}>{item.name}</span>
                  <Badge tone="neutral">{item.where}</Badge>
                </div>
                <p className={css.trackLesson}>{item.title}</p>
                <div className={css.trackFoot}>
                  <span className={css.trackBar} aria-hidden="true">
                    <i style={{ width: `${ratio}%` }} />
                  </span>
                  <span className={css.trackCount}>
                    <span className="num">{item.done}</span>/{item.total}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function restLine(next: NextReview | null, title: string): string {
  if (!next) return `내일은 ‘${title}’${josa(title, '을', '를')} 이어서 연습해요. 오늘은 편히 쉬어도 좋아요.`;
  const [a, b] = next.pair;
  return `${next.when} ‘${a}/${b}’${next.n > 1 ? ` 등 ${next.n}짝이` : '가'} 다시 나와요. 잊을 때쯤 다시 들어요.`;
}
