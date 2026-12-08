import { PHONEMES, bandOf } from '../data/phonemes';
import css from './FrequencyStrip.module.css';

const MIN = 180;
const MAX = 9000;
const pos = (hz: number) => ((Math.log10(hz) - Math.log10(MIN)) / (Math.log10(MAX) - Math.log10(MIN))) * 100;
const TICKS = [200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000];
const LABELED = new Set([250, 500, 1000, 2000, 4000, 8000]);

/** A ruler of the hearing range with today's focus sounds placed on it (labels spread, leader lines to true position). */
export function FrequencyStrip({ focus, label }: { focus: string[]; label?: string }) {
  const items = PHONEMES.filter((p) => focus.includes(p.label)).sort((a, b) => a.hz - b.hz);
  const lo = Math.min(...items.map((p) => p.hz)) * 0.85;
  const hi = Math.max(...items.map((p) => p.hz)) * 1.18;
  const band = bandOf(items[0]?.hz ?? 4000);
  // spread label anchors so 30px chips never collide (assume >= 260px wide strip → 12% apart)
  const gap = 12;
  const anchors = items.map((p) => pos(p.hz));
  const spread = [...anchors];
  for (let k = 0; k < 20; k++) {
    for (let i = 1; i < spread.length; i++) {
      const d = spread[i] - spread[i - 1];
      if (d < gap) { const push = (gap - d) / 2; spread[i - 1] -= push; spread[i] += push; }
    }
    for (let i = 0; i < spread.length; i++) spread[i] = Math.min(96, Math.max(4, spread[i]));
  }
  return (
    <div className={css.strip} data-band={band} role="img" aria-label={label ?? `오늘 연습할 소리 ${focus.join(', ')}의 높낮이 위치`}>
      <svg className={css.leaders} viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
        {items.map((p, i) => (
          <line key={p.id} x1={spread[i]} y1="16" x2={anchors[i]} y2="40" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div className={css.range} style={{ left: `${pos(lo)}%`, width: `${pos(hi) - pos(lo)}%` }} />
      <div className={css.ruler}>
        {TICKS.map((hz) => (
          <span key={hz} className={css.tick} data-major={LABELED.has(hz) || undefined} style={{ left: `${pos(hz)}%` }}>
            {LABELED.has(hz) && <em className="mono">{hz >= 1000 ? `${hz / 1000}k` : hz}</em>}
          </span>
        ))}
        <span className={`${css.unit} mono`}>Hz</span>
      </div>
      {items.map((p, i) => (
        <span key={p.id} className={css.mark} style={{ left: `${spread[i]}%` }}>{p.label}</span>
      ))}
    </div>
  );
}
