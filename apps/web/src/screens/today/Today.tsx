import { Link } from 'react-router';
import { ArrowRight } from '@phosphor-icons/react';
import { m as motion } from 'motion/react';
import { Line, Lines } from '../../components/ui/Lines';
import { enter, useCalm } from '../../components/ui/useCalm';
import { doneWord } from '../../learn/core';
import { josa } from '../../lib/josa';
import { usePractice } from '../../state/practice';
import { dueInfo, useRealLife } from '../../state/reallife';
import { useConcept, type NextReview } from './data';
import { TrackLive } from './live';
import { HomeworkSlot, hello } from './parts';
import css from './Today.module.css';

/**
 * 오늘(디자인 v5, 2026-12-09 사장님 "너무 복잡하고 근본없고 짜쳐", "화면 구조가 너무 뒤죽박죽", "구차한 디자인 요소가 많은 느낌").
 * 승인받은 v4 시안의 뼈대로 되돌렸다: 인사 한 줄 → 제목(오늘 추천 하나) → 까닭 한 줄 → 재료 판 하나 → 주 단추 하나 → 줄 목록.
 * 종류 바꾸기 단추·옆으로 미는 무대·'돌아가기' 띠·종류 미니 칸 넷·이렇게 맞췄어요 판은 걷어 냈다. 다른 종류는 '다른 연습' 줄로,
 * 이번 주·다시 들을 짝·실생활 체크는 '이번 주' 줄로 간다. PC는 두 칸: 왼쪽 재료 판, 오른쪽 단추와 줄 목록.
 */
export function Today() {
  const { learn, name, now, order, week, todayMin, goalMin, met, tomorrow } = useConcept();
  const sessions = usePractice((s) => s.sessions);
  const reallife = useRealLife((s) => s.entries);
  const calm = useCalm();
  const { plan } = learn;
  const rec = learn.recommended;
  const t = now[rec];
  const metDay = rec === 'listen' && met && !plan.first;
  const days = week.filter((d) => (d.minutes ?? 0) > 0).length;
  const weekMin = Math.round(week.reduce((a, d) => a + (d.minutes ?? 0), 0));
  const lifeDue = dueInfo(reallife).due;

  const greet = metDay
    ? <>{name ? `${name}님, ` : ''}오늘 <b className="num">{todayMin}</b>분 연습했어요</>
    : <>
        {name ? `${name}님, ` : ''}{hello(sessions, plan.first, met)}
        {!plan.first && <>{' · '}오늘 <b className="num">{todayMin}</b>{met ? '' : `/${goalMin}`}분</>}
      </>;

  return (
    <div className={`${css.page} hub`}>
      <header className={css.top}>
        <p className={css.meta}>{greet}</p>
        <h1 className={css.title}>{metDay ? '오늘 목표를 채웠어요' : t.title}</h1>
        <p className={css.why}>{metDay ? restLine(tomorrow, t.title) : t.why}</p>
      </header>

      <div className={css.grid}>
        <motion.section className={css.stage} data-track={rec} aria-label={`${t.name} 미리보기`} {...enter(0, calm)}>
          <p className={css.where}><b>{t.name}</b> {t.where}</p>
          <div className={css.live}><TrackLive id={rec} learn={learn} size="lg" clockId="today" chips /></div>
        </motion.section>

        <div className={css.side}>
          <motion.div className={css.acts} {...enter(1, calm)}>
            {metDay ? (
              <>
                <Link to={tomorrow ? '/practice/review' : '/practice?track=listen'} className={css.go} viewTransition>
                  <span>{tomorrow ? <>복습 <span className="num">{tomorrow.n}</span>짝 미리 듣기</> : '내일 할 것 보기'}</span>
                  <ArrowRight size={20} weight="bold" aria-hidden />
                </Link>
                <Link to={t.to} className={css.goMore} viewTransition>{t.go}</Link>
              </>
            ) : (
              <Link to={t.to} className={css.go} viewTransition>
                <span>{t.go}</span>
                <ArrowRight size={20} weight="bold" aria-hidden />
              </Link>
            )}
            <p className={css.prog}>
              {t.total ? <>{t.name} {doneWord(t.id)} <b className="num">{t.done}</b>/{t.total}</> : `${t.name} 처음 시작해요`}
            </p>
          </motion.div>

          <motion.div className={css.lists} {...enter(2, calm)}>
            <HomeworkSlot />
            <Lines title="다른 연습" id="today-more">
              {order.filter((id) => id !== rec).map((id) => (
                <Line key={id} to={`/practice?track=${id}`} title={now[id].name} meta={now[id].title} />
              ))}
            </Lines>
            <Lines title="이번 주" id="today-week">
              <Line to="/records" title="연습한 날" meta={<><span className="num">{days}</span>일, <span className="num">{weekMin}</span>분</>} />
              {tomorrow && <Line to="/practice/review" title="다시 들을 짝" meta={<>{tomorrow.when} <span className="num">{tomorrow.n}</span>짝</>} />}
              {lifeDue && <Line to="/reallife" title="실생활 체크 1분" meta="2주에 한 번" />}
            </Lines>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

/** 목표를 채운 날 제목 아래 한 줄: 다음에 다시 나올 짝(마침 화면 예보와 같은 계산), 없으면 내일 이어서 할 수업 */
function restLine(next: NextReview | null, title: string): string {
  if (!next) return `내일은 ‘${title}’${josa(title, '을', '를')} 이어서 해요. 오늘은 쉬어도 좋아요.`;
  const [a, b] = next.pair;
  return `${next.when} ‘${a}/${b}’${next.n > 1 ? ` 등 ${next.n}짝이` : '가'} 다시 나와요. 잊을 때쯤 다시 들어요.`;
}
