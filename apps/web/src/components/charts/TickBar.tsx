import { useRef } from 'react';
import { useInView } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import type { Band } from '../Doka';
import css from './charts.module.css';

type Props = {
  /** 0..1 (bias-corrected EWMA of first attempts) */
  value: number;
  band: Band;
  threshold?: number;
  ticks?: number;
  /** show 0 · threshold · 100 scale under the bar */
  scale?: boolean;
  /** mastered earlier: keep colour even if the value dipped since */
  mastered?: boolean;
  empty?: boolean;
  label: string;
};

/**
 * Mastery as a measuring ruler: 41 thin ticks for 0–100% in 2.5% steps, filled in the sound's
 * band colour, with the mastery threshold drawn as an ink gate exactly on its tick.
 * Ticks light up left → right once, when the row comes into view.
 */
export function TickBar({ value, band, threshold = 0.85, ticks = 40, scale, mastered, empty, label }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useCalm();
  const on = empty ? -1 : Math.floor(value * ticks + 1e-6);
  const gate = threshold * 100;
  return (
    <div className={css.tickbar} data-band={band} data-mastered={mastered || undefined} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label={label}>
      <div ref={ref} className={css.tickRow}>
        {Array.from({ length: ticks + 1 }, (_, i) => (
          <i
            key={i}
            data-on={(seen || reduce) && i <= on ? '' : undefined}
            data-major={i % 10 === 0 || undefined}
            style={{ transitionDelay: reduce ? undefined : `${i * 12}ms` }}
          />
        ))}
        <span className={css.gate} style={{ left: `calc(${gate}% - ${(threshold * 3 - 0.5).toFixed(2)}px)` }} aria-hidden />
      </div>
      {scale && (
        <div className={`${css.tickScale} mono`} aria-hidden>
          <span style={{ left: 0 }}>0</span>
          <span style={{ left: `${gate}%` }} data-gate>{Math.round(gate)}</span>
          <span style={{ right: 0 }}>100%</span>
        </div>
      )}
    </div>
  );
}

/** The 0 · gate · 100% scale on its own, for a column header above many tick bars. */
export function TickScale({ threshold = 0.85 }: { threshold?: number }) {
  const gate = threshold * 100;
  return (
    <div className={`${css.tickScale} ${css.tickScaleHead} mono`} aria-hidden>
      <span style={{ left: 0 }}>0</span>
      <span style={{ left: '50%' }} data-mid>50</span>
      <span style={{ left: `${gate}%` }} data-gate>기준 {Math.round(gate)}</span>
      <span style={{ right: 0 }}>100</span>
    </div>
  );
}

/** Last N first-attempt outcomes, oldest → newest. Correct = full tick, missed = short calm tick. */
export function TrialStrip({ outcomes, label }: { outcomes: boolean[]; label: string }) {
  const ok = outcomes.filter(Boolean).length;
  return (
    <span className={css.trials} role="img" aria-label={`${label}: 최근 ${outcomes.length}번 중 ${ok}번 첫 시도에 맞음`}>
      {outcomes.map((o, i) => <i key={i} data-ok={o || undefined} />)}
    </span>
  );
}

/** The four practice voices: filled when heard at least once. */
export function TalkerDots({ heard, all }: { heard: string[]; all: { id: string; short: string; label: string }[] }) {
  return (
    <span className={css.talkers} role="img" aria-label={`들은 목소리 ${heard.length}명: ${all.filter((v) => heard.includes(v.id)).map((v) => v.label).join(', ') || '없음'}`}>
      {all.map((v) => <i key={v.id} data-on={heard.includes(v.id) || undefined} title={v.label}>{v.short}</i>)}
    </span>
  );
}
