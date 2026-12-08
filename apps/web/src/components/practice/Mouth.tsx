import { useId } from 'react';
import type { Band } from '../Doka';
import { MOUTH, type MouthShape } from '../../data/curriculum';
import { BAND_VAR } from '../charts/useWidth';
import css from './Mouth.module.css';

/** Band of the cue for each jamo (vowels by F1/F2 position, consonants from data/phonemes). */
export const JAMO_BAND: Record<string, Band> = {
  ㅗ: 'low', ㅜ: 'low', ㅠ: 'low', ㅡ: 'low', ㅏ: 'low', ㅓ: 'low', ㅁ: 'low', ㅇ: 'low',
  ㅣ: 'mid', ㅔ: 'mid', ㅐ: 'mid', ㅂ: 'mid', ㅍ: 'mid', ㄱ: 'mid', ㅋ: 'mid', ㅎ: 'mid',
  ㅅ: 'high', ㅈ: 'high', ㅊ: 'high',
};

export const lerpShape = (a: MouthShape, b: MouthShape, t: number): MouthShape => ({
  open: a.open + (b.open - a.open) * t,
  width: a.width + (b.width - a.width) * t,
  round: a.round + (b.round - a.round) * t,
  protrude: a.protrude + (b.protrude - a.protrude) * t,
  teeth: (t < 0.5 ? a.teeth : b.teeth),
  philtrum: a.philtrum + (b.philtrum - a.philtrum) * t,
  closed: t < 0.5 ? a.closed : b.closed,
});

const f = (n: number) => n.toFixed(1);

function geometry(s: MouthShape) {
  const cx = 100;
  const cy = 100 + s.philtrum * 5;
  const W = 32 + s.width * 38;
  // total opening; the jaw carries the lower lip further than the upper
  const ih = s.closed ? 0 : 2 + s.open * 34;
  const iu = ih * 0.4;
  const il = ih * 0.6;
  const roundW = Math.max(ih * 0.62, 7);
  const iw = s.closed ? W * 0.82 : W * 0.8 + (roundW - W * 0.8) * s.round;
  // rounded, pushed-forward lips show more of their red part all the way round: a ring
  const tU = 8 + s.protrude * 6 + s.round * 2 - (s.width > 0.8 ? 1.5 : 0);
  const tL = 10 + s.protrude * 7 + s.round * 2 - (s.width > 0.8 ? 2 : 0);
  const top = cy - iu - tU;
  const bottom = cy + il + tL;
  const cornerY = cy - (s.width - 0.5) * 3 + (il - iu) * 0.3;
  const r = s.round;
  const ring = Math.max(0, r - 0.5) * 2; // 0..1: how far the outline turns into an O

  // outer contour: cupid's bow on top, full curve below; rounder lips pull the shoulders out
  const bow = 10 - r * 4;
  const shU = tU * (0.55 + r * 0.6) + iu * (0.4 + ring * 0.5);
  const shL = tL * (0.75 + r * 0.5) + il * (0.6 + ring * 0.3);
  const upper = [
    `M${f(cx - W)} ${f(cornerY)}`,
    `C${f(cx - W + 4 + ring * 4)} ${f(cornerY - shU)} ${f(cx - bow - 12 + ring * 4)} ${f(top - 1)} ${f(cx - bow)} ${f(top)}`,
    `Q${f(cx - 4)} ${f(top + 0.5)} ${f(cx)} ${f(top + 3.5 - r * 2)}`,
    `Q${f(cx + 4)} ${f(top + 0.5)} ${f(cx + bow)} ${f(top)}`,
    `C${f(cx + bow + 12 - ring * 4)} ${f(top - 1)} ${f(cx + W - 4 - ring * 4)} ${f(cornerY - shU)} ${f(cx + W)} ${f(cornerY)}`,
  ].join('');
  const lower = [
    `C${f(cx + W - 2 - ring * 3)} ${f(cornerY + shL)} ${f(cx + W * (0.55 - ring * 0.1))} ${f(bottom)} ${f(cx)} ${f(bottom)}`,
    `C${f(cx - W * (0.55 - ring * 0.1))} ${f(bottom)} ${f(cx - W + 2 + ring * 3)} ${f(cornerY + shL)} ${f(cx - W)} ${f(cornerY)}Z`,
  ].join('');

  // inner opening: lens (slit) → circle as rounding grows
  const mid = cy + (il - iu) * 0.3;
  const hvU = 0.6 + r * iu * 0.95;
  const hvL = 0.6 + r * il * 0.95;
  const hh = iw * (0.6 - r * 0.05);
  const inner = s.closed
    ? `M${f(cx - iw)} ${f(cornerY + 1)}Q${f(cx - iw * 0.4)} ${f(cy - 1.5)} ${f(cx)} ${f(cy)}Q${f(cx + iw * 0.4)} ${f(cy - 1.5)} ${f(cx + iw)} ${f(cornerY + 1)}`
    : [
      `M${f(cx - iw)} ${f(mid)}`,
      `C${f(cx - iw)} ${f(mid - hvU)} ${f(cx - hh)} ${f(cy - iu)} ${f(cx)} ${f(cy - iu)}`,
      `C${f(cx + hh)} ${f(cy - iu)} ${f(cx + iw)} ${f(mid - hvU)} ${f(cx + iw)} ${f(mid)}`,
      `C${f(cx + iw)} ${f(mid + hvL)} ${f(cx + hh)} ${f(cy + il)} ${f(cx)} ${f(cy + il)}`,
      `C${f(cx - hh)} ${f(cy + il)} ${f(cx - iw)} ${f(mid + hvL)} ${f(cx - iw)} ${f(mid)}Z`,
    ].join('');
  // lower-lip volume line (form without colour)
  const lipLine = `M${f(cx - W * 0.4)} ${f(bottom - tL * 0.32)}Q${f(cx)} ${f(bottom - tL * 0.1)} ${f(cx + W * 0.4)} ${f(bottom - tL * 0.32)}`;
  return { cx, cy, W, ih, iu, il, iw, top, bottom, cornerY, upper: upper + lower, inner, lipLine };
}

type Props = {
  jamo: string;
  shape?: MouthShape;
  /** dashed outline of a start posture (glides like ㅠ = ㅣ → ㅜ) */
  ghost?: MouthShape;
  /** draw width/opening dimension lines */
  measure?: boolean;
  size?: number;
  label?: boolean;
  /** draw nose/philtrum/chin context lines */
  face?: boolean;
  title?: string;
};

/** Front view of the lips, drawn from posture parameters (coarse teaching shapes, pending SLP review). */
export function Mouth({ jamo, shape, ghost, measure = true, size = 200, label = true, face = true, title }: Props) {
  const s = shape ?? MOUTH[jamo] ?? MOUTH.neutral;
  const g = geometry(s);
  const gh = ghost ? geometry(ghost) : null;
  const clip = useId().replace(/:/g, '');
  const band = JAMO_BAND[jamo] ?? 'mid';
  const accent = BAND_VAR[band];
  const nose = 48;
  const ph = 6.5; // philtrum half-gap
  const toothH = Math.min(g.ih * 0.42, 8);
  return (
    <svg viewBox={face ? '8 26 184 144' : '22 58 156 90'} width={size} height={face ? size * (144 / 184) : size * (90 / 156)} className={css.mouth} role="img" aria-label={title ?? `${jamo} 입모양 앞모습`}>
      {/* face context: nostril wings, philtrum, chin — hairlines */}
      {face && <g className={css.face}>
        <path d={`M72 ${nose}q3 -9 13 -8q5 1 7 6`} />
        <path d={`M128 ${nose}q-3 -9 -13 -8q-5 1 -7 6`} />
        <path d={`M92 ${nose - 2}q8 4 16 0`} />
        <path d={`M${100 - ph} ${nose + 6}Q${f(100 - ph - 1.5)} ${f((nose + g.top) / 2)} ${f(100 - ph - 2.5)} ${f(g.top - 1)}`} />
        <path d={`M${100 + ph} ${nose + 6}Q${f(100 + ph + 1.5)} ${f((nose + g.top) / 2)} ${f(100 + ph + 2.5)} ${f(g.top - 1)}`} />
        <path d={`M72 ${f(g.bottom + 24 + s.open * 5)}q28 11 56 0`} />
      </g>}

      {gh && <path d={gh.upper} className={css.ghost} />}

      <defs>
        <clipPath id={`m${clip}`}><path d={g.inner} /></clipPath>
      </defs>

      {/* lips */}
      <path d={g.upper} className={css.lips} />
      {!s.closed && (
        <g>
          <path d={g.inner} className={css.cavity} />
          <g clipPath={`url(#m${clip})`}>
            {s.open > 0.45 && <ellipse cx={g.cx} cy={g.cy + g.il + 3} rx={g.iw * 0.62} ry={g.il * 0.55} className={css.tongue} />}
            {s.teeth >= 1 && (
              <g className={css.teeth}>
                <rect x={g.cx - g.iw} y={g.cy - g.iu - 1} width={g.iw * 2} height={toothH + 1} rx="2" />
                {[-14, -7, 0, 7, 14].map((dx) => <line key={dx} x1={g.cx + dx} x2={g.cx + dx} y1={g.cy - g.iu} y2={g.cy - g.iu + toothH} />)}
              </g>
            )}
            {s.teeth >= 2 && (
              <g className={css.teeth}>
                <rect x={g.cx - g.iw} y={g.cy + g.il - toothH * 0.8} width={g.iw * 2} height={toothH} rx="2" />
                {[-10, -3.5, 3.5, 10].map((dx) => <line key={dx} x1={g.cx + dx} x2={g.cx + dx} y1={g.cy + g.il - toothH * 0.8} y2={g.cy + g.il} />)}
              </g>
            )}
          </g>
        </g>
      )}
      <path d={g.inner} className={s.closed ? css.seam : css.innerLine} />
      <path d={g.lipLine} className={css.lipLine} />

      {measure && (
        <g className={css.measure} style={{ stroke: accent }}>
          {/* width */}
          <line x1={g.cx - g.W} x2={g.cx + g.W} y1={g.bottom + 10} y2={g.bottom + 10} />
          <line x1={g.cx - g.W} x2={g.cx - g.W} y1={g.bottom + 6} y2={g.bottom + 14} />
          <line x1={g.cx + g.W} x2={g.cx + g.W} y1={g.bottom + 6} y2={g.bottom + 14} />
          {/* opening */}
          {!s.closed && (
            <g>
              <line x1={g.cx + g.W + 12} x2={g.cx + g.W + 12} y1={g.cy - g.iu} y2={g.cy + g.il} />
              <line x1={g.cx + g.W + 8} x2={g.cx + g.W + 16} y1={g.cy - g.iu} y2={g.cy - g.iu} />
              <line x1={g.cx + g.W + 8} x2={g.cx + g.W + 16} y1={g.cy + g.il} y2={g.cy + g.il} />
              <line className={css.leader} x1={g.cx + g.iw + 2} x2={g.cx + g.W + 8} y1={g.cy - g.iu} y2={g.cy - g.iu} />
            </g>
          )}
        </g>
      )}
      {label && <text x="16" y="48" className={css.jamo}>{jamo}</text>}
    </svg>
  );
}

/** Side profile: how far the lips come forward past the neutral line (dashed). */
export function MouthProfile({ jamo, shape, size = 84 }: { jamo: string; shape?: MouthShape; size?: number }) {
  const s = shape ?? MOUTH[jamo] ?? MOUTH.neutral;
  const p = s.protrude;
  const o = s.closed ? 0 : s.open;
  const ref = 47;
  const lipX = ref + 1 + p * 11;
  const band = JAMO_BAND[jamo] ?? 'mid';
  // nose tip → columella → upper lip → lip seam → lower lip → chin
  const pts: [number, number][] = [
    [46, 0], [56, 10], [62, 16], [57, 20], [48, 22],
    [ref + p * 8, 29], [lipX, 33],
    [ref - 3 + p * 7, 36 + o * 4],
    [lipX - 1, 41 + o * 7], [ref - 1 + p * 7, 46 + o * 8],
    [41, 51 + o * 8], [46, 61 + o * 9], [44, 69 + o * 9], [30, 75 + o * 9],
  ];
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return (
    <svg viewBox="22 -4 48 90" width={size * (48 / 90)} height={size} className={css.profile} role="img" aria-label={`${jamo} 옆모습: 입술 내밀기 5단계 중 ${Math.round(p * 4) + 1}`}>
      <line x1={ref} x2={ref} y1="24" y2="58" className={css.refLine} />
      <path d={d} className={css.profileLine} />
      {p > 0.15 && (
        <g style={{ stroke: BAND_VAR[band] }} className={css.measure}>
          <line x1={ref} x2={lipX + 2} y1="62" y2="62" />
          <line x1={lipX + 2} x2={lipX + 2} y1="59" y2="65" />
        </g>
      )}
    </svg>
  );
}

/** 1–5 step meter for a posture parameter. */
export function PostureMeter({ label, value }: { label: string; value: number }) {
  const n = Math.max(1, Math.min(5, Math.round(value * 4) + 1));
  return (
    <div className={css.meter} role="meter" aria-valuemin={1} aria-valuemax={5} aria-valuenow={n} aria-label={`${label} 5단계 중 ${n}`}>
      <span>{label}</span>
      <span className={css.meterTicks} aria-hidden>{[1, 2, 3, 4, 5].map((k) => <i key={k} data-on={k <= n || undefined} />)}</span>
    </div>
  );
}
