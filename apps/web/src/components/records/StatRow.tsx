import type { ReactNode } from 'react';
import { pctOf } from '../../lib/stats';
import type { Totals } from '../../state/records';
import css from './StatRow.module.css';

/**
 * 숫자 칸 셋(연습한 날, 연습 시간, 첫 시도 정답). 나 탭과 연습 기록이 같은 부품을 쓴다. 칸 사이 가는 선, 숫자 아래 이름.
 * `t = null`이면 같은 칸을 빈 채로 그린다(첫 연습 전).
 */
export function StatRow({ t, label, className }: { t: Pick<Totals, 'days' | 'minutes' | 'items' | 'firstCorrect'> | null; label?: string; className?: string }) {
  const first = t ? pctOf(t.firstCorrect, t.items) : null;
  const cells: { k: string; v: ReactNode }[] = [
    { k: '연습한 날', v: t ? <><span className="num">{t.days}</span><small>일</small></> : null },
    { k: '연습 시간', v: t ? <><span className="num">{t.minutes}</span><small>분</small></> : null },
    { k: '첫 시도 정답', v: first === null ? null : <><span className="num">{first}</span><small>%</small></> },
  ];
  return (
    <dl className={`${css.stats} ${className ?? ''}`} aria-label={label}>
      {cells.map((c) => (
        <div key={c.k}>
          <dt>{c.k}</dt>
          <dd>{c.v ?? <span className={css.none}>아직</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
