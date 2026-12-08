import { useWidth } from '../charts/useWidth';
import css from './Voice.module.css';

export const DB_MIN = -60;
export const DB_MAX = 0;
export const TARGET: [number, number] = [-32, -16];

const xOf = (db: number) => (Math.max(DB_MIN, Math.min(DB_MAX, db)) - DB_MIN) / (DB_MAX - DB_MIN);

export type LevelZone = 'quiet' | 'soft' | 'good' | 'loud';
export const zoneOf = (db: number | null): LevelZone =>
  db === null || db < -50 ? 'quiet' : db < TARGET[0] ? 'soft' : db > TARGET[1] ? 'loud' : 'good';

/**
 * Loudness as a ruler (dB relative to full scale — device-relative, not SPL).
 * The target band is hatched; the level fills in ink, and turns "correct" only inside the band.
 * A recent-history strip under it shows the last few seconds.
 */
export function LevelMeter({ db, peak, history }: { db: number | null; peak: number | null; history: number[] }) {
  const zone = zoneOf(db);
  const ticks = Array.from({ length: (DB_MAX - DB_MIN) / 3 + 1 }, (_, i) => DB_MIN + i * 3);
  return (
    <div className={css.meter} data-zone={zone}>
      <div className={css.targetLabel} aria-hidden>
        <span style={{ left: `${xOf(TARGET[0]) * 100}%`, width: `${(xOf(TARGET[1]) - xOf(TARGET[0])) * 100}%` }}>목표 크기</span>
      </div>
      <div className={css.meterTrack} role="meter" aria-valuemin={DB_MIN} aria-valuemax={DB_MAX} aria-valuenow={db === null ? DB_MIN : Math.round(db)} aria-label={`목소리 크기 ${db === null ? '들리지 않음' : `${Math.round(db)} dB`}, 목표 ${TARGET[0]}~${TARGET[1]} dB`}>
        <span className={css.target} style={{ left: `${xOf(TARGET[0]) * 100}%`, width: `${(xOf(TARGET[1]) - xOf(TARGET[0])) * 100}%` }} />
        <span className={css.fill} style={{ transform: `scaleX(${db === null ? 0 : xOf(db)})` }} />
        {peak !== null && <span className={css.peak} style={{ left: `${xOf(peak) * 100}%` }} />}
      </div>
      <div className={css.ruler} aria-hidden>
        {ticks.map((t) => (
          <i key={t} style={{ left: `${xOf(t) * 100}%` }} data-major={t % 12 === 0 || undefined}>
            {t % 12 === 0 && <span className="mono">{t}</span>}
          </i>
        ))}
        <span className={`${css.unit} mono`}>dBFS</span>
      </div>
      <div className={css.hist} aria-hidden>
        <span className={css.histBand} style={{ bottom: `${xOf(TARGET[0]) * 100}%`, height: `${(xOf(TARGET[1]) - xOf(TARGET[0])) * 100}%` }} />
        {history.map((v, i) => (
          <i key={i} style={{ height: `${xOf(v) * 100}%` }} data-zone={zoneOf(v)} />
        ))}
      </div>
    </div>
  );
}

export type Contour = { t: number; st: number }[];

/** Model intonation for 네? (rise) and 네. (fall), semitones relative to the first voiced moment. */
export const MODELS: Record<'q' | 's', { label: string; word: string; pts: Contour }> = {
  q: { label: '질문', word: '네?', pts: [{ t: 0, st: 0 }, { t: 0.12, st: -0.4 }, { t: 0.26, st: -0.6 }, { t: 0.38, st: 0.4 }, { t: 0.5, st: 2.4 }, { t: 0.62, st: 4.6 }, { t: 0.72, st: 6 }] },
  s: { label: '대답', word: '네.', pts: [{ t: 0, st: 0 }, { t: 0.1, st: 0.8 }, { t: 0.22, st: 1 }, { t: 0.36, st: 0.1 }, { t: 0.5, st: -1.6 }, { t: 0.62, st: -3.2 }, { t: 0.72, st: -4 }] },
};

const T_MAX = 1.2;
const ST_MIN = -8;
const ST_MAX = 10;

function smoothPath(pts: [number, number][]) {
  if (!pts.length) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * Pitch contour over a model contour. The model is a band (±1.5 semitones) with its centre line;
 * my voice is drawn as it happens. Time is aligned at the first voiced moment.
 */
export function PitchPlot({ model, mine, ghost, live }: { model: 'q' | 's'; mine: Contour; ghost?: 'q' | 's'; live: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>(480, 260);
  const h = w < 420 ? 210 : 250;
  const m = { l: 34, r: 14, t: 14, b: 30 };
  const x = (t: number) => m.l + (t / T_MAX) * (w - m.l - m.r);
  const y = (st: number) => m.t + (1 - (st - ST_MIN) / (ST_MAX - ST_MIN)) * (h - m.t - m.b);
  const mp = MODELS[model].pts;
  const upper = mp.map((p) => [x(p.t), y(p.st + 1.5)] as [number, number]);
  const lower = mp.map((p) => [x(p.t), y(p.st - 1.5)] as [number, number]).reverse();
  const band = `${smoothPath(upper)}L${lower[0][0]} ${lower[0][1]}${smoothPath(lower).slice(smoothPath(lower).indexOf('C'))}Z`;
  const center = smoothPath(mp.map((p) => [x(p.t), y(p.st)]));
  const ghostD = ghost ? smoothPath(MODELS[ghost].pts.map((p) => [x(p.t), y(p.st)])) : '';
  // break my line where voicing drops out
  const segs: Contour[] = [];
  mine.forEach((p, i) => {
    if (i === 0 || p.t - mine[i - 1].t > 0.06) segs.push([p]);
    else segs[segs.length - 1].push(p);
  });
  const last = mine[mine.length - 1];
  return (
    <div ref={ref} className={css.plot}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img"
        aria-label={`높낮이 그림. 본보기: ${MODELS[model].word} ${model === 'q' ? '끝이 올라감' : '끝이 내려감'}. ${mine.length ? `내 목소리 ${mine.length}개 지점` : '아직 말하지 않음'}`}>
        {Array.from({ length: (ST_MAX - ST_MIN) / 2 + 1 }, (_, i) => ST_MIN + i * 2).map((st) => (
          <g key={st}>
            <line x1={m.l} x2={w - m.r} y1={y(st)} y2={y(st)} className={st === 0 ? css.zero : css.grid} />
            {st % 4 === 0 && <text x={m.l - 6} y={y(st) + 3.5} textAnchor="end" className={css.axis}>{st > 0 ? `+${st}` : st}</text>}
          </g>
        ))}
        <text x={m.l - 6} y={m.t - 2} textAnchor="end" className={css.axisUnit}>반음</text>
        {Array.from({ length: 7 }, (_, i) => i * 0.2).map((t, i) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={h - m.b} y2={h - m.b + 5} className={css.tick} />
            <text x={x(t)} y={h - m.b + 18} textAnchor={i === 6 ? 'end' : 'middle'} dx={i === 6 ? 4 : 0} className={css.axis}>{t.toFixed(1)}{i === 6 ? '초' : ''}</text>
          </g>
        ))}
        {ghostD && <path d={ghostD} className={css.ghost} />}
        <path d={band} className={css.band} />
        <path d={center} className={css.model} />
        <text x={x(mp[mp.length - 1].t) + 6} y={y(mp[mp.length - 1].st) + 4} className={css.modelLabel}>{MODELS[model].word}</text>
        {segs.map((sg, i) => (
          <path key={i} d={smoothPath(sg.map((p) => [x(p.t), y(Math.max(ST_MIN, Math.min(ST_MAX, p.st)))]))} className={css.mine} />
        ))}
        {last && (
          <circle cx={x(last.t)} cy={y(Math.max(ST_MIN, Math.min(ST_MAX, last.st)))} r={live ? 5 : 4} className={css.mineHead} />
        )}
      </svg>
    </div>
  );
}

/** End movement in semitones: mean of the last 30% vs the first 40% of voiced points. */
export function endMovement(c: Contour): number | null {
  if (c.length < 6) return null;
  const a = c.slice(0, Math.max(2, Math.floor(c.length * 0.4)));
  const b = c.slice(Math.floor(c.length * 0.7));
  const mean = (xs: Contour) => xs.reduce((s, p) => s + p.st, 0) / xs.length;
  return mean(b) - mean(a);
}

/** One sentence take over time: pitch (semitones around the take's own middle) above, loudness bars below. */
export type TakePoint = { t: number; db: number; st: number | null };
const TAKE_ST = 8;

export function TakePlot({ points, seconds, live, span, empty }: {
  points: TakePoint[];
  seconds: number;
  live: boolean;
  /** crop to the speech (+0.25 s) once the take is analysed */
  span?: [number, number] | null;
  empty?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>(560, 260);
  const narrow = w < 460;
  const m = { l: 34, r: 12, t: 12, b: 26 };
  const levelH = narrow ? 38 : 46;
  const gap = 12;
  const h = (narrow ? 196 : 228);
  const pitchB = h - m.b - levelH - gap;
  const t0 = span && !live ? Math.max(0, span[0] - 0.25) : 0;
  const t1 = span && !live ? Math.min(seconds, span[1] + 0.25) : Math.max(4, seconds);
  const dur = Math.max(0.5, t1 - t0);
  const x = (t: number) => m.l + ((t - t0) / dur) * (w - m.l - m.r);
  const y = (st: number) => m.t + (1 - (Math.max(-TAKE_ST, Math.min(TAKE_ST, st)) + TAKE_ST) / (2 * TAKE_ST)) * (pitchB - m.t);
  const lv = (db: number) => (Math.max(DB_MIN, Math.min(DB_MAX, db)) - DB_MIN) / (DB_MAX - DB_MIN);
  const levelTop = pitchB + gap;
  const shown = points.filter((p) => p.t >= t0 && p.t <= t1);
  const segs: [number, number][][] = [];
  let prev: TakePoint | null = null;
  for (const p of shown) {
    if (p.st === null) { prev = null; continue; }
    if (!prev || p.t - prev.t > 0.07) segs.push([]);
    segs[segs.length - 1].push([x(p.t), y(p.st)]);
    prev = p;
  }
  const step = dur > 8 ? 2 : dur > 3.5 ? 1 : 0.5;
  const ticks = Array.from({ length: Math.floor(dur / step) + 1 }, (_, i) => i * step);
  const barW = Math.max(1, ((w - m.l - m.r) / dur) * 0.02 - 1);
  const voicedSt = shown.flatMap((p) => (p.st === null ? [] : [p.st]));
  const range = voicedSt.length ? Math.max(...voicedSt) - Math.min(...voicedSt) : 0;
  const label = points.length
    ? `내 문장 그래프. 길이 ${dur.toFixed(1)}초, 높낮이 폭 ${range.toFixed(1)}반음.`
    : '내 문장 그래프. 아직 녹음하지 않음.';
  const last = segs.length ? segs[segs.length - 1][segs[segs.length - 1].length - 1] : null;
  return (
    <div ref={ref} className={css.plot} data-live={live || undefined}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        {[-8, -4, 0, 4, 8].map((st) => (
          <g key={st}>
            <line x1={m.l} x2={w - m.r} y1={y(st)} y2={y(st)} className={st === 0 ? css.zero : css.grid} />
            {Math.abs(st) < TAKE_ST && <text x={m.l - 6} y={y(st) + 3.5} textAnchor="end" className={css.axis}>{st > 0 ? `+${st}` : st}</text>}
          </g>
        ))}
        <text x={m.l - 6} y={m.t + 3.5} textAnchor="end" className={css.axisUnit}>반음</text>
        <rect x={m.l} y={levelTop + levelH * (1 - lv(TARGET[1]))} width={w - m.l - m.r} height={levelH * (lv(TARGET[1]) - lv(TARGET[0]))} className={css.takeTarget} />
        <line x1={m.l} x2={w - m.r} y1={levelTop + levelH} y2={levelTop + levelH} className={css.tick} />
        <text x={m.l - 6} y={levelTop + levelH / 2 + 3.5} textAnchor="end" className={css.axisUnit}>크기</text>
        {shown.map((p) => {
          const v = lv(p.db);
          return v > 0.02 ? (
            <rect key={p.t} x={x(p.t) - barW / 2} y={levelTop + levelH * (1 - v)} width={barW} height={levelH * v} rx={0.5}
              className={css.takeBar} data-zone={zoneOf(p.db)} />
          ) : null;
        })}
        {ticks.map((t, i) => (
          <g key={t}>
            <line x1={x(t0 + t)} x2={x(t0 + t)} y1={h - m.b} y2={h - m.b + 4} className={css.tick} />
            <text x={x(t0 + t)} y={h - m.b + 16} textAnchor={i === 0 ? 'start' : 'middle'} className={css.axis}>{t.toFixed(step < 1 ? 1 : 0)}{i === ticks.length - 1 ? '초' : ''}</text>
          </g>
        ))}
        {segs.map((sg, i) => <path key={i} d={smoothPath(sg)} className={css.mine} />)}
        {live && last && <circle cx={last[0]} cy={last[1]} r={5} className={css.mineHead} />}
        {!points.length && empty && (
          <text x={(m.l + w - m.r) / 2} y={(m.t + pitchB) / 2 + 4} textAnchor="middle" className={css.emptyText}>{empty}</text>
        )}
      </svg>
    </div>
  );
}
