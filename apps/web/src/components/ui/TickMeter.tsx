import css from './TickMeter.module.css';

type MeterProps = {
  value: number;
  total: number;
  /** accessible text, e.g. "문장 20개 중 8개 녹음" */
  label: string;
  /** mono "8/20" after the ticks */
  showCount?: boolean;
  size?: 'sm' | 'md';
};

/**
 * The tick motif as a measured count (not a progress bar with a "current"): recorded sentences,
 * homework done this week, times a card was shown. Filled ticks = the count, in ink.
 */
export function TickMeter({ value, total, label, showCount, size = 'md' }: MeterProps) {
  const filled = Math.max(0, Math.min(value, total));
  return (
    <span className={css.meter} data-size={size} role="img" aria-label={label}>
      <span className={css.meterTicks} aria-hidden>
        {Array.from({ length: total }, (_, i) => <i key={i} data-on={i < filled || undefined} />)}
      </span>
      {showCount && <span className={`${css.meterCount} mono`} aria-hidden>{value}<i>/</i>{total}</span>}
    </span>
  );
}
