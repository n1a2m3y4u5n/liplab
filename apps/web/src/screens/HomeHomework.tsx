import { Link } from 'react-router';
import { m as motion, type HTMLMotionProps } from 'motion/react';
import { Check } from '@phosphor-icons/react';
import { CaretRight } from '../components/icons/lite';
import { TickMeter } from '../components/ui/TickMeter';
import { doneThisWeek, type LearnerHomework } from '../state/homework';
import { dayKo, targetInfo } from '../state/homeworkTargets';
import { usePractice } from '../state/practice';
import home from './Home.module.css';
import css from './HomeHomework.module.css';

const SHOWN = 3;

/**
 * Home's '선생님 숙제': what a linked teacher or guardian gave, this week's count and a way straight into the practice.
 * Calm by design (02-learning-design §7): no streaks, no countdown, no alarm colour; a finished week just says so.
 * Loaded on demand, only when there is open homework (Home itself stays in the entry chunk).
 */
export function HomeHomework({ items, motionProps }: { items: LearnerHomework[]; motionProps: HTMLMotionProps<'section'> }) {
  const sessions = usePractice((s) => s.sessions);
  const now = Date.now();
  const title = items.some((x) => x.fromRole === 'therapist') ? '선생님 숙제' : '숙제';
  const from = [...new Set(items.map((x) => x.fromName))];
  const shown = items.slice(0, SHOWN);
  return (
    <motion.section className={`${home.block} ${css.card} sq`} aria-labelledby="hw-title" data-home-homework {...motionProps}>
      <div className={home.blockHead}>
        <h3 id="hw-title">{title}</h3>
        <Link to="/me/links" className={home.more}>{items.length > SHOWN ? `모두 ${items.length}개` : '자세히'} <CaretRight size={16} weight="bold" aria-hidden /></Link>
      </div>
      <ul className={css.list}>
        {shown.map((hw) => {
          const info = targetInfo(hw.target);
          const done = doneThisWeek(hw, sessions, now);
          const full = hw.countable && done >= hw.perWeek;
          const label = hw.countable
            ? full
              ? `이번 주 ${hw.perWeek}번 다 했어요`
              : `이번 주 ${hw.perWeek}번 중 ${done}번 했어요`
            : `일주일에 ${hw.perWeek}번`;
          return (
            <li key={hw.id}>
              <Link to={info.to} className={css.row} aria-label={`${info.title}${hw.focus ? `, ${hw.focus}` : ''}. ${label}. ${dayKo(hw.dueOn)}까지`}>
                <span className={`${css.code} sq`} aria-hidden>{info.group === 'situation' ? '상황' : info.code}</span>
                <span className={css.text}>
                  <b>{info.title}</b>
                  <small>{hw.focus ? `${hw.focus} · ` : ''}<span className="num">{dayKo(hw.dueOn)}</span>까지</small>
                </span>
                <span className={css.count} aria-hidden>
                  {hw.countable ? (
                    <>
                      <TickMeter value={Math.min(done, hw.perWeek)} total={hw.perWeek} size="sm" label={label} />
                      {full ? <span className={css.done}><Check size={14} weight="bold" aria-hidden /> 이번 주 다 했어요</span> : <span className="mono">{done}/{hw.perWeek}</span>}
                    </>
                  ) : (
                    <span className={css.plain}>주 <span className="mono">{hw.perWeek}</span>번</span>
                  )}
                </span>
                <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
              </Link>
            </li>
          );
        })}
      </ul>
      <p className={css.note}>
        {from.join(', ')}님이 낸 숙제예요. 하기 어려우면 ‘자세히’에서 이번엔 하지 않기로 할 수 있어요.
      </p>
    </motion.section>
  );
}
