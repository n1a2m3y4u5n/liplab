import { bandOf, type Phoneme } from '../../data/phonemes';
import { useWidth } from './useWidth';
import css from './PhonemeRuler.module.css';

const MIN = 180;
const MAX = 9000;
const TICKS = [250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000];
const LABELED = new Set([250, 500, 1000, 2000, 4000, 8000]);

/**
 * Many sounds on one frequency ruler (low to high, no Hz numbers on screen). Labels are packed into lanes so they never overlap;
 * each keeps a leader line down to its true position. Chip colour = frequency band.
 */
export function PhonemeRuler({ items, label }: { items: Phoneme[]; label: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(320, 200);
  const chip = 24;
  const gap = 3;
  const x = (hz: number) => 4 + ((Math.log10(hz) - Math.log10(MIN)) / (Math.log10(MAX) - Math.log10(MIN))) * (w - 8);
  const sorted = [...items].sort((a, b) => a.hz - b.hz);
  const laneEnd: number[] = [];
  const placed = sorted.map((p) => {
    const cx = Math.max(chip / 2, Math.min(w - chip / 2, x(p.hz)));
    let lane = laneEnd.findIndex((end) => end + gap <= cx - chip / 2);
    if (lane < 0) { lane = laneEnd.length; laneEnd.push(-Infinity); }
    laneEnd[lane] = cx + chip / 2;
    return { p, cx, lane };
  });
  const lanes = Math.max(1, laneEnd.length);
  const rulerY = lanes * (chip + 6) + 12;
  const h = rulerY + 26;
  return (
    <div ref={ref} className={css.wrap}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        {placed.map(({ p, cx, lane }) => {
          const top = (lanes - 1 - lane) * (chip + 6);
          return <line key={`l${p.id}`} className={css.leader} data-band={bandOf(p.hz)} x1={cx} y1={top + chip} x2={x(p.hz)} y2={rulerY} />;
        })}
        <line className={css.base} x1={0} x2={w} y1={rulerY} y2={rulerY} />
        {TICKS.map((hz) => (
          <g key={hz}>
            <line className={LABELED.has(hz) ? css.major : css.minor} x1={x(hz)} x2={x(hz)} y1={rulerY} y2={rulerY + (LABELED.has(hz) ? 7 : 4)} />
          </g>
        ))}
        {/* 0017: Hz 숫자와 단위 대신 양 끝을 말로. 띠 색 설명(낮은·중간·높은 소리)이 아래에 따로 있다. */}
        <text className={css.axis} x={0} y={rulerY + 19} textAnchor="start">낮은 소리</text>
        <text className={css.axis} x={w} y={rulerY + 19} textAnchor="end">높은 소리</text>
        {placed.map(({ p, cx, lane }) => {
          const top = (lanes - 1 - lane) * (chip + 6);
          return (
            <g key={p.id} data-band={bandOf(p.hz)} className={css.chip}>
              <rect x={cx - chip / 2} y={top} width={chip} height={chip} rx="7" />
              <text x={cx} y={top + chip / 2 + 5} textAnchor="middle">{p.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
