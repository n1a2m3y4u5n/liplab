import { arcPath } from '../../lib/shape';

/**
 * Listening situations for 평소 듣기, drawn to one rule set (brand §3.5 place pictures):
 * 2px ink line, paper fill, one frequency accent (iris = speech), noise as ink-3 waveform ticks.
 * Grid 112×72, ground at y=64. Levels 1→5 add people, then noise.
 */
const GROUND = 64;

function Person({ cx, back = false }: { cx: number; back?: boolean }) {
  const s = back ? 0.86 : 1;
  const top = back ? 46 : 44;
  const hy = back ? 26 : 30;
  const w = 12 * s;
  return (
    <g>
      <path
        d={`M${cx - w} ${GROUND}V${top + 12 * s}C${cx - w} ${top + 3}${' '}${cx - 7 * s} ${top - 1} ${cx} ${top - 1}C${cx + 7 * s} ${top - 1} ${cx + w} ${top + 3} ${cx + w} ${top + 12 * s}V${GROUND}`}
        fill="var(--surface)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"
      />
      <circle cx={cx} cy={hy} r={7 * s} fill="var(--surface)" stroke="currentColor" strokeWidth="2" />
    </g>
  );
}

/** Speech arcs leaving a head at (cx, cy) toward `dir` (1 right, -1 left). */
function Speech({ cx, cy, dir, broken }: { cx: number; cy: number; dir: 1 | -1; broken?: boolean }) {
  const a0 = dir === 1 ? -42 : 138;
  const a1 = dir === 1 ? 42 : 222;
  return (
    <g fill="none" stroke="var(--iris)" strokeWidth="2" strokeLinecap="round" strokeDasharray={broken ? '1.5 4' : undefined}>
      <path d={arcPath(cx + dir * 4, cy, 6, a0, a1)} />
      <path d={arcPath(cx + dir * 4, cy, 11, a0 + dir * 6, a1 - dir * 6)} opacity={broken ? 0.7 : 1} />
    </g>
  );
}

/** A cluster of three waveform ticks = background chatter / clatter. */
function Noise({ x, y }: { x: number; y: number }) {
  const hs = [5, 10, 6, 3];
  return (
    <g stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round">
      {hs.map((h, i) => <line key={i} x1={x + i * 4} x2={x + i * 4} y1={y - h / 2} y2={y + h / 2} />)}
    </g>
  );
}

export function HearingPictogram({ level, className }: { level: 1 | 2 | 3 | 4 | 5; className?: string }) {
  const group = level === 3 || level === 5;
  const noisy = level >= 4;
  return (
    <svg viewBox="0 0 112 72" className={className} aria-hidden style={{ color: 'var(--ink)' }}>
      <line x1="6" x2="106" y1={GROUND + 1} y2={GROUND + 1} stroke="var(--hairline-strong)" strokeWidth="1" />
      {noisy && (
        <g>
          <Noise x={6} y={12} />
          <Noise x={92} y={16} />
          {level === 5 && <Noise x={48} y={8} />}
          {level === 5 && <Noise x={24} y={34} />}
          {level === 5 && <Noise x={76} y={36} />}
        </g>
      )}
      {group ? (
        <g>
          <Person cx={56} back />
          <Person cx={28} />
          <Person cx={84} />
          <Speech cx={62} cy={26} dir={1} />
          <Speech cx={50} cy={26} dir={-1} />
        </g>
      ) : (
        <g>
          <Person cx={36} />
          <Person cx={78} />
          <Speech cx={43} cy={30} dir={1} broken={level === 1} />
        </g>
      )}
    </svg>
  );
}

/** Five rising bars, filled up to `level`: the scale itself, readable without colour. */
export function LevelBars({ level, className }: { level: number; className?: string }) {
  return (
    <svg viewBox="0 0 34 16" className={className} aria-hidden>
      {[1, 2, 3, 4, 5].map((n) => (
        <rect key={n} x={(n - 1) * 7} y={16 - (4 + n * 2.4)} width="4" height={4 + n * 2.4} rx="1.5"
          fill={n <= level ? 'var(--ink)' : 'var(--hairline-strong)'} />
      ))}
    </svg>
  );
}
