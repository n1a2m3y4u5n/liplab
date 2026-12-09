import type { ReactNode } from 'react';
import { Link } from 'react-router';
import css from './KpiStrip.module.css';

export type KpiCell = {
  key: string;
  label: string;
  value: ReactNode;
  unit?: string;
  note?: ReactNode;
  /** 화면의 대표 지표 하나만 강조(옵틱 틸 상단 표시선 없이 숫자 크기·색으로 구분) */
  lead?: boolean;
  /** 클릭 시 이동 경로 */
  to?: string;
  /** 기호를 읽기용 문장으로 바꿀 때 */
  ariaValue?: string;
};

/**
 * v6 KPI 스트립(app-screens.md §5):
 * 하나의 테두리 컨테이너를 1px 구분선으로 균등 분할한다.
 * 색 원 아이콘, 스파크라인, 과장된 장식 배지를 넣지 않는다. 모바일에서는 2열 그리드로 접힌다.
 */
export function KpiStrip({ items, label, className }: { items: KpiCell[]; label: string; className?: string }) {
  return (
    <dl
      className={className ? `${css.strip} ${className}` : css.strip}
      aria-label={label}
      data-count={items.length}
      style={{ ['--cols' as string]: items.length }}
    >
      {items.map((item) => {
        const inner = (
          <>
            <dt className={css.label}>{item.label}</dt>
            <dd className={css.val} data-lead={item.lead || undefined}>
              <span className="num" aria-hidden={item.ariaValue ? true : undefined}>
                {item.value}
              </span>
              {item.ariaValue && <span className="visually-hidden">{item.ariaValue}</span>}
              {item.unit && <span className={css.unit}>{item.unit}</span>}
            </dd>
            {item.note && <span className={css.note}>{item.note}</span>}
          </>
        );
        return (
          <div key={item.key} className={css.cell} data-lead={item.lead || undefined}>
            {item.to ? (
              <Link to={item.to} className={css.cellLink} viewTransition>
                {inner}
              </Link>
            ) : (
              <div className={css.cellInner}>{inner}</div>
            )}
          </div>
        );
      })}
    </dl>
  );
}
