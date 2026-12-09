import { useCalm } from '../../components/ui/useCalm';
import { fmtDot, fmtWd } from '../../lib/dates';
import type { Day } from '../../state/records';
import css from './WeekBars.module.css';

const SR_STATE = { done: '', rest: '쉼', before: '시작 전', future: '아직' } as const;

/**
 * 이번 주 막대(결정 0020): 하루에 통 막대 하나, 하루 목표는 가로 점선 하나. 막대 위에 그날 분, 아래에 요일.
 * 지난날은 옅은 보라, 오늘은 진한 보라. 쉰 날은 바닥에 짧은 자국과 '쉼'. 칸 폭은 놓인 자리를 꽉 채운다.
 * `hidden`이면 그림만 그리고 화면 낭독기에는 감춘다(감싼 링크가 한 문장으로 말할 때).
 */
export function WeekBars({ days, todayIdx, dailyGoal, label, hidden, compact }: {
  days: Day[];
  todayIdx: number;
  dailyGoal: number;
  label?: string;
  hidden?: boolean;
  compact?: boolean;
}) {
  const calm = useCalm();
  const most = Math.max(0, ...days.map((d) => d.min ?? 0));
  // 맨 위는 목표의 1.6배나 가장 긴 날보다 조금 위: 막대 위 숫자가 잘리지 않게
  const top = Math.max(dailyGoal * 1.6, most * 1.22, 6);
  const frac = (m: number) => Math.min(1, m / top);
  return (
    <div className={css.wrap} data-compact={compact || undefined} data-calm={calm || undefined} aria-hidden={hidden || undefined} style={{ ['--g' as string]: frac(dailyGoal) }}>
      <ol className={css.cols} aria-label={hidden ? undefined : label}>
        {days.map((d) => {
          const m = d.min ?? 0;
          const today = d.idx === todayIdx;
          return (
            <li key={d.idx} data-state={d.state} data-today={today || undefined}>
              <span className={css.area} aria-hidden>
                {m > 0 && (
                  <span className={css.bar} style={{ height: `${frac(m) * 100}%` }}>
                    <b className={`${css.val} num`}>{m}</b>
                  </span>
                )}
                {d.state === 'rest' && <span className={css.rest}><b className={css.val}>쉼</b></span>}
              </span>
              <span className={css.day} aria-hidden>{fmtWd(d.date)}</span>
              {!hidden && (
                <span className="visually-hidden">
                  {fmtDot(d.date)} {fmtWd(d.date)}요일 {m ? `${m}분 연습` : SR_STATE[d.state]}{today ? ', 오늘' : ''}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
