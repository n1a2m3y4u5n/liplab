import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useCalm } from './ui/useCalm';
import { PHONEMES, bandOf, BAND_LABEL, type Phoneme } from '../data/phonemes';
import type { PhonemeMastery } from '../state/practice';
import css from './SoundMap.module.css';

type Mastery = PhonemeMastery['state'];

type Props = {
  mastery: Record<string, { state: Mastery; acc: number; trials: number }>;
  audiogram?: { hz: number; db: number }[];
  focus?: string[]; // labels highlighted for today
  /** light dots up in frequency order (session complete moment) */
  reveal?: boolean;
  compact?: boolean;
  caption?: boolean;
  /** controlled selection (optional). Leave undefined to let the map manage its own. */
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** phoneme ids drawn faded (filters) */
  dimmed?: string[];
  /** 'large' lets the map grow taller on wide screens (records map) */
  size?: 'normal' | 'large';
};

const HZ_MIN = 180;
const HZ_MAX = 9000;
const DB_MIN = 0;
const DB_MAX = 80;
const MAJOR = [250, 500, 1000, 2000, 4000, 8000];
const MINOR = [315, 400, 630, 800, 1250, 1600, 2500, 3150, 5000, 6300];
const BANANA_SOFT = [[200, 34], [500, 30], [1000, 31], [2000, 29], [4000, 25], [6500, 23], [8600, 27]] as const;
const BANANA_LOUD = [[8600, 38], [6000, 40], [4000, 45], [2000, 51], [1000, 55], [500, 59], [200, 58]] as const;
const BAND_COLOR = { low: 'var(--coral)', mid: 'var(--saffron)', high: 'var(--iris)' } as const;
const BAND_INK = { low: 'var(--coral-ink)', mid: 'var(--saffron-ink)', high: 'var(--iris-ink)' } as const;
const STATE_LABEL: Record<Mastery, string> = { familiar: '익숙해요', practicing: '연습 중', new: '아직 안 했어요' };

function smooth(points: [number, number][]): string {
  // Catmull-Rom → cubic Bézier
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

export function SoundMap({ mastery, audiogram, focus = [], reveal = false, compact: compactProp = false, caption = true, selected: selectedId, onSelect, dimmed, size = 'normal' }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [selInner, setSelInner] = useState<string | null>(null);
  const sel = selectedId !== undefined ? selectedId : selInner;
  const setSel = (id: string | null) => {
    if (selectedId === undefined) setSelInner(id);
    onSelect?.(id);
  };
  const reduce = useCalm();

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const compact = compactProp || w < 480;
  const h = compact
    ? Math.round(Math.min(260, w * 0.62))
    : size === 'large' ? Math.round(Math.min(600, Math.max(320, w * 0.56))) : Math.round(Math.min(440, Math.max(300, w * 0.6)));
  const m = { l: compact ? 30 : 40, r: 14, t: compact ? 22 : 28, b: compact ? 30 : 38 };
  const r = Math.max(10, Math.min(17, w / 38));
  const x = (hz: number) => m.l + ((Math.log10(hz) - Math.log10(HZ_MIN)) / (Math.log10(HZ_MAX) - Math.log10(HZ_MIN))) * (w - m.l - m.r);
  const y = (db: number) => m.t + ((db - DB_MIN) / (DB_MAX - DB_MIN)) * (h - m.t - m.b);

  // place dots, then relax overlaps (keeps true position via leader line)
  const dots = useMemo(() => {
    const pts = PHONEMES.map((p) => ({ p, ax: x(p.hz), ay: y(p.db), x: x(p.hz), y: y(p.db) }));
    const minD = r * 2 + 3;
    for (let it = 0; it < 40; it++) {
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i];
          const b = pts[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.01;
          if (d < minD) {
            const push = (minD - d) / 2;
            a.x -= (dx / d) * push; a.y -= (dy / d) * push;
            b.x += (dx / d) * push; b.y += (dy / d) * push;
          }
        }
      }
      for (const q of pts) { q.x += (q.ax - q.x) * 0.08; q.y += (q.ay - q.y) * 0.08; }
    }
    // never let the relaxation push a dot off the plot (it would sit outside the card)
    for (const q of pts) {
      q.x = Math.max(m.l + r, Math.min(w - m.r - r, q.x));
      q.y = Math.max(m.t + r, Math.min(h - m.b - r, q.y));
    }
    return pts.sort((a, b) => a.p.hz - b.p.hz);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, r]);

  const banana = useMemo(() => {
    const soft = BANANA_SOFT.map(([hz, db]) => [x(hz), y(db)] as [number, number]);
    const loud = BANANA_LOUD.map(([hz, db]) => [x(hz), y(db)] as [number, number]);
    return `${smooth(soft)}L${loud[0][0]} ${loud[0][1]}${smooth(loud).slice(smooth(loud).indexOf('C'))}Z`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h]);

  const thr = audiogram?.map((a) => [x(a.hz), y(a.db)] as [number, number]);
  const thrPath = thr ? smooth(thr) : null;
  const hiddenArea = thr ? `${smooth(thr)}L${thr[thr.length - 1][0]} ${m.t}L${thr[0][0]} ${m.t}Z` : null;
  const lowStop = ((x(900) - m.l) / (w - m.l - m.r)) * 100;
  const highStop = ((x(3500) - m.l) / (w - m.l - m.r)) * 100;

  const selected = sel ? PHONEMES.find((p) => p.id === sel) : null;
  const selM = sel ? mastery[sel] : null;
  const familiar = Object.values(mastery).filter((v) => v.state === 'familiar').length;

  return (
    <figure className={css.figure} data-compact={compact || undefined}>
      <div ref={wrap} className={css.wrap}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={css.svg} role="group" aria-label="내 소리 지도: 말소리의 높낮이와 크기 위에 내 연습 기록을 표시한 그림">
          <defs>
            <linearGradient id="bananaFill" x1="0" x2="1" y1="0" y2="0" gradientUnits="objectBoundingBox">
              <stop offset="0%" stopColor="var(--coral)" />
              <stop offset={`${lowStop}%`} stopColor="var(--coral)" />
              <stop offset={`${(lowStop + highStop) / 2}%`} stopColor="var(--saffron)" />
              <stop offset={`${highStop}%`} stopColor="var(--iris)" />
              <stop offset="100%" stopColor="var(--iris)" />
            </linearGradient>
            <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" stroke="var(--tick)" strokeWidth="1.2" />
            </pattern>
          </defs>

          {/* grid */}
          <g className={css.grid}>
            {Array.from({ length: (DB_MAX - DB_MIN) / 10 + 1 }, (_, i) => DB_MIN + i * 10).map((db) => (
              <line key={db} x1={m.l} x2={w - m.r} y1={y(db)} y2={y(db)} data-major={db % 20 === 0 || undefined} />
            ))}
            {MAJOR.map((hz) => (
              <line key={hz} x1={x(hz)} x2={x(hz)} y1={m.t} y2={h - m.b} data-major />
            ))}
          </g>
          {/* top axis: Hz with minor ticks */}
          <g className={css.axis}>
            {MINOR.map((hz) => <line key={hz} x1={x(hz)} x2={x(hz)} y1={m.t - 5} y2={m.t} />)}
            {MAJOR.map((hz) => (
              <g key={hz}>
                <line x1={x(hz)} x2={x(hz)} y1={m.t - 8} y2={m.t} data-major />
                <text x={x(hz)} y={m.t - 12} textAnchor="middle">{hz >= 1000 ? `${hz / 1000}k` : hz}</text>
              </g>
            ))}
            <text x={m.l - 8} y={m.t - 12} textAnchor="end" className={css.unit}>Hz</text>
            {[20, 40, 60, 80].map((db) => (
              <text key={db} x={m.l - 8} y={y(db) + 4} textAnchor="end">{db}</text>
            ))}
            <text x={m.l - 8} y={y(0) + 4} textAnchor="end" className={css.unit}>dB</text>
          </g>

          {/* audibility: area softer than my threshold */}
          {hiddenArea && <path d={hiddenArea} fill="url(#hatch)" opacity="0.55" />}
          <path d={banana} fill="url(#bananaFill)" opacity="0.16" />
          {thrPath && (
            <g>
              <path d={thrPath} fill="none" stroke="var(--ink-2)" strokeWidth="2" strokeDasharray="1 0" />
              {thr!.map(([cx, cy], i) => (
                <circle key={i} cx={cx} cy={cy} r="3.5" fill="var(--surface)" stroke="var(--ink-2)" strokeWidth="1.6" />
              ))}
              {!compact && (
                <text x={thr![thr!.length - 1][0] - 6} y={thr![thr!.length - 1][1] + 18} textAnchor="end" className={css.note}>
                  내가 듣는 가장 작은 소리
                </text>
              )}
            </g>
          )}

          {/* band legend strip */}
          <g>
            <rect x={m.l} y={h - m.b + 8} width={x(900) - m.l} height="4" rx="2" fill="var(--coral)" />
            <rect x={x(900) + 2} y={h - m.b + 8} width={x(3500) - x(900) - 4} height="4" rx="2" fill="var(--saffron)" />
            <rect x={x(3500)} y={h - m.b + 8} width={w - m.r - x(3500)} height="4" rx="2" fill="var(--iris)" />
            {!compact && (
              <g className={css.bandText}>
                <text x={(m.l + x(900)) / 2} y={h - m.b + 28} textAnchor="middle">낮은 소리</text>
                <text x={(x(900) + x(3500)) / 2} y={h - m.b + 28} textAnchor="middle">중간 소리</text>
                <text x={(x(3500) + w - m.r) / 2} y={h - m.b + 28} textAnchor="middle">높은 소리</text>
              </g>
            )}
          </g>

          {/* phoneme dots */}
          {dots.map((d, i) => {
            const st = mastery[d.p.id] ?? { state: 'new' as Mastery, acc: 0, trials: 0 };
            const band = bandOf(d.p.hz);
            const isFocus = focus.includes(d.p.label);
            const moved = Math.hypot(d.x - d.ax, d.y - d.ay) > 4;
            const arcLen = 2 * Math.PI * (r + 4);
            return (
              <motion.g
                key={d.p.id}
                className={css.dot}
                data-state={st.state}
                data-active={sel === d.p.id || undefined}
                data-dim={dimmed?.includes(d.p.id) || undefined}
                tabIndex={0}
                role="button"
                aria-label={`${d.p.label}, ${BAND_LABEL[band]}, ${STATE_LABEL[st.state]}${st.trials ? `, 첫 시도 정답 ${Math.round(st.acc * 100)}퍼센트` : ''}`}
                onClick={() => setSel(sel === d.p.id ? null : d.p.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(sel === d.p.id ? null : d.p.id); } }}
                initial={reveal && !reduce ? { opacity: 0, scale: 0.6 } : false}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: reveal ? 0.15 + i * 0.035 : 0, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                style={{ originX: `${d.x}px`, originY: `${d.y}px` }}
              >
                <g className={css.dotInner}>
                {moved && <line x1={d.ax} y1={d.ay} x2={d.x} y2={d.y} stroke="var(--tick)" strokeWidth="1" />}
                {isFocus && <circle cx={d.x} cy={d.y} r={r + 7} fill="none" stroke="var(--ink)" strokeWidth="1.5" />}
                {st.state === 'practicing' && !compact && (
                  <circle
                    cx={d.x} cy={d.y} r={r + 3.5} fill="none" stroke={BAND_COLOR[band]} strokeWidth="2" strokeLinecap="round"
                    strokeDasharray={`${arcLen * st.acc} ${arcLen}`} transform={`rotate(-90 ${d.x} ${d.y})`} opacity="0.9"
                  />
                )}
                <circle
                  cx={d.x} cy={d.y} r={r}
                  fill={st.state === 'familiar' ? BAND_COLOR[band] : st.state === 'practicing' ? 'var(--surface)' : 'var(--paper-2)'}
                  stroke={st.state === 'new' ? 'var(--ink-3)' : st.state === 'practicing' ? BAND_COLOR[band] : 'none'}
                  strokeWidth={st.state === 'new' ? 1.5 : 2}
                />
                <text
                  x={d.x} y={d.y + r * 0.36} textAnchor="middle" className={css.glyph}
                  style={{ fontSize: r * 1.05 }}
                  fill={st.state === 'familiar' ? (band === 'high' ? 'var(--on-action)' : 'var(--ink)') : st.state === 'new' ? 'var(--ink-3)' : BAND_INK[band]}
                >
                  {d.p.label}
                </text>
                </g>
              </motion.g>
            );
          })}
        </svg>
      </div>
      {caption && (
        <figcaption className={css.caption} aria-live="polite">
          {selected && selM ? (
            <>
              <strong>{selected.label}</strong>
              <span>{BAND_LABEL[bandOf(selected.hz)]} · {STATE_LABEL[selM.state]}</span>
              {selM.trials > 0 && <span className="mono">첫 시도 {Math.round(selM.acc * 100)}% · {selM.trials}회</span>}
            </>
          ) : (
            <>
              <span className={css.legend}><i data-k="familiar" />익숙해요</span>
              <span className={css.legend}><i data-k="practicing" />연습 중</span>
              <span className={css.legend}><i data-k="new" />아직</span>
              {thrPath && <span className={css.legend}><i data-k="line" />내가 듣는 가장 작은 소리</span>}
              {audiogram && <span className={css.legend}><i data-k="hatch" />들리기 어려울 수 있는 영역</span>}
              <span className={css.count}>익숙한 소리 <b className="mono">{familiar}/{PHONEMES.length}</b></span>
            </>
          )}
        </figcaption>
      )}
    </figure>
  );
}

export type { Phoneme };
