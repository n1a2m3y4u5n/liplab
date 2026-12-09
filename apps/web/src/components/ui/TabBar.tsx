import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { m as motion } from 'motion/react';
import { useCalm } from './useCalm';
import css from './TabBar.module.css';

export type TabItem<T extends string> = {
  value: T;
  label: string;
  badge?: ReactNode;
  srNote?: string;
};

type Props<T extends string> = {
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  controlsId: string;
  idPrefix?: string;
};

/**
 * v6 밑줄 탭 바(Framed Sheet 핵심 장치):
 * 전체 1px 기준선 위에 선택된 탭만 2px 옵틱 틸 밑줄로 표시한다.
 * 화살표 키로 이동(roving tabindex)하며, 줄인 모션이 아니면 밑줄이 자연스럽게 미끄러진다.
 */
export function TabBar<T extends string>({
  label,
  items,
  value,
  onChange,
  controlsId,
  idPrefix = 'tab',
}: Props<T>) {
  const calm = useCalm();
  const lid = useId();

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = items[(i + d + items.length) % items.length]!;
    onChange(next.value);
    document.getElementById(`${idPrefix}-${next.value}`)?.focus();
  };

  return (
    <div className={css.bar} role="tablist" aria-label={label}>
      {items.map((item, i) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            id={`${idPrefix}-${item.value}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={controlsId}
            tabIndex={active ? 0 : -1}
            className={css.tab}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            <span className={css.label}>{item.label}</span>
            {item.badge !== undefined && <span className={css.badge}>{item.badge}</span>}
            {item.srNote && <span className="visually-hidden">, {item.srNote}</span>}
            {active && (
              <motion.span
                layoutId={`tab-line-${lid}`}
                className={css.line}
                aria-hidden="true"
                transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
