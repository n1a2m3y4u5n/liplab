import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { m as motion } from 'motion/react';
import { useCalm } from './ui/useCalm';
import { PHONEMES, bandOf, BAND_LABEL, type Phoneme } from '../data/phonemes';
import type { PhonemeMastery } from '../state/practice';
import css from './SoundMap.module.css';

type Mastery = PhonemeMastery['state'];
type Dot = { state: Mastery; acc: number; trials: number; shaky?: boolean };
/** What one session did to a sound: first-try accuracy before (null = first time) and after, and whether it just became familiar. */
export type MapChange = { from: number | null; to: number; familiar?: boolean };

type Props = {
  mastery: Record<string, Dot>;
  audiogram?: { hz: number; db: number }[];
  focus?: string[]; // labels highlighted for today
  /** light every dot up in frequency order (onboarding: the map appears) */
  reveal?: boolean;
  /**
   * Session-complete moment (critique r2 P1-5): only these sounds light up, low to high, over --dur-moment; each arc grows
   * from the old accuracy to the new one, with the change written beside it. Other dots are there from the start.
   */
  changes?: Record<string, MapChange>;
  compact?: boolean;
  caption?: boolean;
  /** controlled selection (optional). Leave undefined to let the map manage its own. */
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** phoneme ids drawn faded (filters) */
  dimmed?: string[];
  /** 'large' lets the map grow taller on wide screens (records map) */
  size?: 'normal' | 'large';
  /** false: a picture, not buttons. 'wide': buttons only when not compact (a phone home sends people to 자세히 instead) */
  interactive?: boolean | 'wide';
  /**
   * 'words' (결정 0017 §5, 기본): Hz·dB 숫자 없이 축의 뜻을 말로(작은 소리 / 큰 소리, 낮은 소리 ← → 높은 소리).
   * 2026-12-09: 사용자에게 보이는 'Hz·dB·1k'를 걷어 내며 기본을 'words'로 바꿨다. 'numbers'는 개발용 보드에만.
   */
  axis?: 'numbers' | 'words';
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
const EASE = [0.22, 1, 0.36, 1] as const;
const NEW: Dot = { state: 'new', acc: 0, trials: 0 };
/** a familiar sound that wobbled stays familiar but is drawn hatched (critique r2 P1-4) */
const stateLabel = (st: Dot) => (st.state === 'familiar' && st.shaky ? '다시 다지는 중' : STATE_LABEL[st.state]);
const pctDelta = (c: MapChange) => {
  if (c.from === null) return '처음';
  const d = Math.round((c.to - c.from) * 100);
  return d === 0 ? '±0%p' : `${d > 0 ? '+' : '−'}${Math.abs(d)}%p`;
};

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

export function SoundMap({
  mastery, audiogram, focus = [], reveal = false, changes, compact: compactProp = false, caption = true,
  selected: selectedId, onSelect, dimmed, size = 'normal', interactive = true, axis = 'words',
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [selInner, setSelInner] = useState<string | null>(null);
  const sel = selectedId !== undefined ? selectedId : selInner;
  const setSel = (id: string | null) => {
    if (selectedId === undefined) setSelInner(id);
    onSelect?.(id);
  };
  const reduce = useCalm();
  // ids are per map: two maps on one page must not share a pattern (the second would paint with the first's)
  const uid = useId().replace(/[^\w-]/g, '');
  const ids = { banana: `${uid}-banana`, hatch: `${uid}-hatch`, shaky: `${uid}-shaky` };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const compact = compactProp || w < 480;
  const canTap = interactive === true || (interactive === 'wide' && !compact);
  const h = compact
    ? Math.round(Math.min(260, w * 0.62))
    : size === 'large' ? Math.round(Math.min(600, Math.max(320, w * 0.56))) : Math.round(Math.min(440, Math.max(300, w * 0.6)));
  const words = axis === 'words';
  const m = words
    ? { l: 10, r: 14, t: 12, b: compact ? 36 : 38 }
    : { l: compact ? 30 : 40, r: 14, t: compact ? 22 : 28, b: compact ? 30 : 38 };
  const r = Math.max(10, Math.min(17, w / 38));
  const x = (hz: number) => m.l + ((Math.log10(hz) - Math.log10(HZ_MIN)) / (Math.log10(HZ_MAX) - Math.log10(HZ_MIN))) * (w - m.l - m.r);
  const y = (db: number) => m.t + ((db - DB_MIN) / (DB_MAX - DB_MIN)) * (h - m.t - m.b);

  // place dots, then relax overlaps (keeps true position via leader line). Each dot claims its focus ring, or at least
  // a 24px target, so rings never cross (ㅅ·ㅈ·ㅊ near 4k) and touch targets keep their spacing (WCAG 2.5.8, P1-10).
  const focusKey = focus.join('');
  const dots = useMemo(() => {
    const pts = PHONEMES.map((p) => ({ p, ax: x(p.hz), ay: y(p.db), x: x(p.hz), y: y(p.db), rad: focus.includes(p.label) ? r + 7 : Math.max(r, 12) }));
    const push = () => {
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i];
          const b = pts[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.01;
          const minD = a.rad + b.rad + 3;
          if (d < minD) {
            const k = (minD - d) / 2;
            a.x -= (dx / d) * k; a.y -= (dy / d) * k;
            b.x += (dx / d) * k; b.y += (dy / d) * k;
          }
        }
      }
    };
    for (let it = 0; it < 40; it++) {
      push();
      for (const q of pts) { q.x += (q.ax - q.x) * 0.08; q.y += (q.ay - q.y) * 0.08; }
    }
    for (let it = 0; it < 6; it++) push(); // end on separation, not on the pull back
    // never let the relaxation push a dot off the plot (it would sit outside the card)
    for (const q of pts) {
      q.x = Math.max(m.l + r, Math.min(w - m.r - r, q.x));
      q.y = Math.max(m.t + r, Math.min(h - m.b - r, q.y));
    }
    return pts.sort((a, b) => a.p.hz - b.p.hz);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, r, focusKey]);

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
  const all = Object.values(mastery);
  const familiar = all.filter((v) => v.state === 'familiar').length;
  const anyShaky = all.some((v) => v.state === 'familiar' && v.shaky);

  // the session moment: changed dots in Hz order, the whole sweep inside --dur-moment (0.9 s)
  const revealAll = reveal && !changes;
  const changed = changes ? dots.filter((d) => changes[d.p.id]).map((d) => d.p.id) : [];
  const step = changed.length > 1 ? 0.5 / (changed.length - 1) : 0;
  const play = !!changes && !reduce;
  const arcR = r + 3.5;

  // place each change label where it covers the fewest dots and earlier labels (right, left, above, below)
  const labels = useMemo(() => {
    if (!changes || compact) return [];
    type Box = { x0: number; y0: number; x1: number; y1: number };
    const placed: Box[] = [];
    const out: { id: string; x: number; y: number; anchor: 'start' | 'end' | 'middle'; text: string; down: boolean }[] = [];
    const hit = (b: Box, cx: number, cy: number, rad: number) => {
      const dx = cx - Math.max(b.x0, Math.min(cx, b.x1));
      const dy = cy - Math.max(b.y0, Math.min(cy, b.y1));
      return Math.max(0, rad - Math.hypot(dx, dy));
    };
    const cross = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    for (const d of dots) {
      const ch = changes[d.p.id];
      if (!ch) continue;
      const text = pctDelta(ch);
      const tw = [...text].reduce((a, c) => a + (c.charCodeAt(0) > 0x3000 ? 12.5 : 7.6), 0);
      const R = (focus.includes(d.p.label) ? r + 7 : arcR + 1.5) + 4;
      const cands = [
        { x: d.x + R, y: d.y - r * 0.2, anchor: 'start' as const },
        { x: d.x - R, y: d.y - r * 0.2, anchor: 'end' as const },
        { x: d.x, y: d.y - R - 3, anchor: 'middle' as const },
        { x: d.x, y: d.y + R + 12, anchor: 'middle' as const },
        { x: d.x + R * 0.75, y: d.y - R * 0.75 - 2, anchor: 'start' as const },
        { x: d.x - R * 0.75, y: d.y - R * 0.75 - 2, anchor: 'end' as const },
      ];
      let best = cands[0];
      let bestBox: Box | null = null;
      let bestCost = Infinity;
      cands.forEach((c, k) => {
        const x0 = c.anchor === 'start' ? c.x : c.anchor === 'end' ? c.x - tw : c.x - tw / 2;
        const box = { x0: x0 - 2, y0: c.y - 12, x1: x0 + tw + 2, y1: c.y + 3 };
        let cost = k * 0.5; // prefer the earlier spots when free
        for (const q of dots) cost += hit(box, q.x, q.y, q.p.id === d.p.id ? 0 : q.rad) * 4;
        for (const b of placed) cost += cross(box, b);
        if (box.x0 < m.l || box.x1 > w - 2 || box.y0 < m.t || box.y1 > h - m.b) cost += 500;
        if (cost < bestCost) { bestCost = cost; best = c; bestBox = box; }
      });
      placed.push(bestBox!);
      out.push({ id: d.p.id, x: best.x, y: best.y, anchor: best.anchor, text, down: ch.from !== null && ch.to < ch.from });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dots, changes, compact]);

  return (
    <figure className={css.figure} data-compact={compact || undefined}>
      <div ref={wrap} className={css.wrap}>
        <svg
          width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={css.svg}
          role={canTap ? 'group' : 'img'}
          aria-label={canTap
            ? '내 소리 지도: 말소리의 높낮이와 크기 위에 내 연습 기록을 표시한 그림'
            : all.length === 0 && audiogram
              // 연습 기록 없이 청력도만 그린 그림은 '내 청력과 말소리'('내 소리 지도'는 연습 기록 하나만 가리킨다)
              ? '내 청력과 말소리: 말소리의 높낮이와 크기 위에 내 청력도 선을 그린 그림'
              : `내 소리 지도: 말소리 ${PHONEMES.length}개 중 익숙한 소리 ${familiar}개${changed.length ? `, 오늘 연습한 소리 ${changed.length}개` : ''}`}
        >
          <defs>
            <linearGradient id={ids.banana} x1="0" x2="1" y1="0" y2="0" gradientUnits="objectBoundingBox">
              <stop offset="0%" stopColor="var(--coral)" />
              <stop offset={`${lowStop}%`} stopColor="var(--coral)" />
              <stop offset={`${(lowStop + highStop) / 2}%`} stopColor="var(--saffron)" />
              <stop offset={`${highStop}%`} stopColor="var(--iris)" />
              <stop offset="100%" stopColor="var(--iris)" />
            </linearGradient>
            <pattern id={ids.hatch} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" stroke="var(--tick)" strokeWidth="1.2" />
            </pattern>
            <pattern id={ids.shaky} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--surface)" strokeWidth="1.6" strokeOpacity="0.55" />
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
          {words ? (
            // 축 이름 대신 뜻: 위는 작은 소리, 아래는 큰 소리 (점과 겹치지 않는 왼쪽 위·아래 구석)
            <g className={css.bandText} aria-hidden>
              <text x={m.l + 4} y={m.t + 14} fontWeight={700} stroke="var(--surface)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">작은 소리</text>
              <text x={m.l + 4} y={h - m.b - 6} fontWeight={700} stroke="var(--surface)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">큰 소리</text>
            </g>
          ) : (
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
          )}

          {/* audibility: area softer than my threshold */}
          {hiddenArea && <path d={hiddenArea} fill={`url(#${ids.hatch})`} opacity="0.55" />}
          <path d={banana} fill={`url(#${ids.banana})`} opacity="0.16" />
          {thrPath && (
            <g>
              <path d={thrPath} fill="none" stroke="var(--ink-3)" strokeWidth="1.5" strokeDasharray="1 0" />
              {thr!.map(([cx, cy], i) => (
                <circle key={i} cx={cx} cy={cy} r="3.5" fill="var(--surface)" stroke="var(--ink-3)" strokeWidth="1.5" />
              ))}
              {!compact && (
                // under the line's last point, or above it when that would run into the band names below the chart
                <text x={thr![thr!.length - 1][0] - 6} y={thr![thr!.length - 1][1] + 18 > h - m.b - 2 ? thr![thr!.length - 1][1] - 12 : thr![thr!.length - 1][1] + 18} textAnchor="end" className={css.note}>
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
            {compact && words && (
              <g className={css.bandText}>
                <text x={m.l} y={h - m.b + 28} textAnchor="start">← 낮은 소리</text>
                <text x={w - m.r} y={h - m.b + 28} textAnchor="end">높은 소리 →</text>
              </g>
            )}
          </g>

          {/* phoneme dots */}
          {dots.map((d, i) => {
            const st = mastery[d.p.id] ?? NEW;
            const band = bandOf(d.p.hz);
            const isFocus = focus.includes(d.p.label);
            const moved = Math.hypot(d.x - d.ax, d.y - d.ay) > 4;
            const arcLen = 2 * Math.PI * arcR;
            const ch = changes?.[d.p.id];
            const t0 = ch ? 0.25 + changed.indexOf(d.p.id) * step : 0;
            const shaky = st.state === 'familiar' && !!st.shaky;
            const toggle = () => setSel(sel === d.p.id ? null : d.p.id);
            const tap = canTap
              ? {
                  tabIndex: 0,
                  role: 'button',
                  'aria-label': `${d.p.label}, ${BAND_LABEL[band]}, ${stateLabel(st)}${st.trials ? `, 첫 시도 정답 ${Math.round(st.acc * 100)}퍼센트` : ''}${ch ? `, 오늘 ${pctDelta(ch).replace('%p', '퍼센트포인트')}` : ''}`,
                  onClick: toggle,
                  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } },
                }
              : {};
            // the 'was here' tick on the track: where the old accuracy ended
            const fromA = ch?.from != null ? -Math.PI / 2 + ch.from * 2 * Math.PI : null;
            return (
              <motion.g
                key={d.p.id}
                className={css.dot}
                data-state={st.state}
                data-static={!canTap || undefined}
                data-active={sel === d.p.id || undefined}
                data-dim={dimmed?.includes(d.p.id) || undefined}
                {...tap}
                initial={revealAll && !reduce ? { opacity: 0, scale: 0.6 } : ch && play ? { opacity: 0.3, scale: 0.85 } : false}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: revealAll ? 0.15 + i * 0.035 : t0, duration: ch ? 0.3 : 0.42, ease: EASE }}
                style={{ originX: `${d.x}px`, originY: `${d.y}px` }}
              >
                {canTap && <circle className={css.hit} cx={d.x} cy={d.y} r={Math.max(r, 14)} />}
                <g className={css.dotInner}>
                  {moved && <line x1={d.ax} y1={d.ay} x2={d.x} y2={d.y} stroke="var(--tick)" strokeWidth="1" />}
                  {isFocus && <circle cx={d.x} cy={d.y} r={r + 7} fill="var(--action-tint)" stroke="var(--data)" strokeWidth="2.5" />}
                  {ch && !compact && (
                    <>
                      <circle cx={d.x} cy={d.y} r={arcR} fill="none" stroke="var(--tick)" strokeWidth="1.5" strokeDasharray="1.5 3" />
                      {fromA !== null && (
                        <line
                          x1={d.x + Math.cos(fromA) * (arcR - 3)} y1={d.y + Math.sin(fromA) * (arcR - 3)}
                          x2={d.x + Math.cos(fromA) * (arcR + 3)} y2={d.y + Math.sin(fromA) * (arcR + 3)}
                          stroke="var(--ink-3)" strokeWidth="1.5" strokeLinecap="round"
                        />
                      )}
                      <g transform={`rotate(-90 ${d.x} ${d.y})`}>
                        <motion.circle
                          cx={d.x} cy={d.y} r={arcR} fill="none" stroke={BAND_COLOR[band]} strokeWidth="2.5" strokeLinecap="round"
                          initial={play ? { pathLength: Math.max(0.001, ch.from ?? 0) } : false}
                          animate={{ pathLength: Math.max(0.001, ch.to) }}
                          transition={{ delay: t0 + 0.1, duration: 0.4, ease: EASE }}
                        />
                      </g>
                    </>
                  )}
                  {!ch && st.state === 'practicing' && !compact && (
                    <circle
                      cx={d.x} cy={d.y} r={arcR} fill="none" stroke={BAND_COLOR[band]} strokeWidth="2" strokeLinecap="round"
                      strokeDasharray={`${arcLen * st.acc} ${arcLen}`} transform={`rotate(-90 ${d.x} ${d.y})`} opacity="0.9"
                    />
                  )}
                  <circle
                    className={css.disc}
                    cx={d.x} cy={d.y} r={r}
                    fill={st.state === 'familiar' ? BAND_COLOR[band] : st.state === 'practicing' ? 'var(--surface)' : 'var(--paper-2)'}
                    stroke={st.state === 'new' ? 'var(--ink-3)' : st.state === 'practicing' ? BAND_COLOR[band] : 'none'}
                    strokeWidth={st.state === 'new' ? 1.5 : 2}
                  />
                  {shaky && <circle cx={d.x} cy={d.y} r={r} fill={`url(#${ids.shaky})`} pointerEvents="none" />}
                  <text
                    x={d.x} y={d.y + r * 0.36} textAnchor="middle" className={css.glyph}
                    // hatched disc: a halo in the band colour keeps the stripes from cutting through the glyph
                    {...(shaky ? { stroke: BAND_COLOR[band], strokeWidth: 3, paintOrder: 'stroke', strokeLinejoin: 'round' as const } : {})}
                    style={{ fontSize: r * 1.05 }}
                    fill={st.state === 'familiar' ? (band === 'high' ? 'var(--on-action)' : 'var(--ink)') : st.state === 'new' ? 'var(--ink-3)' : BAND_INK[band]}
                  >
                    {d.p.label}
                  </text>
                  {ch?.familiar && play && (
                    // just became familiar: three short arcs in the three band colours spread once
                    <g transform={`rotate(-60 ${d.x} ${d.y})`} pointerEvents="none">
                      {(['var(--coral)', 'var(--saffron)', 'var(--iris)'] as const).map((c, k) => (
                        <g key={c} transform={`rotate(${k * 120} ${d.x} ${d.y})`}>
                          <motion.circle
                            cx={d.x} cy={d.y} fill="none" stroke={c} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${r * 0.9} 999`}
                            initial={{ r: r + 6, opacity: 0 }}
                            animate={{ r: r + 17, opacity: [0, 1, 0] }}
                            transition={{ delay: t0 + 0.45, duration: 0.6, ease: EASE }}
                          />
                        </g>
                      ))}
                    </g>
                  )}
                </g>
              </motion.g>
            );
          })}
          {/* today's change beside each lit dot, on top of every dot */}
          {labels.map((l) => (
            <motion.text
              key={l.id} x={l.x} y={l.y} textAnchor={l.anchor} className={css.delta} data-down={l.down || undefined}
              initial={play ? { opacity: 0 } : false} animate={{ opacity: 1 }}
              transition={{ delay: 0.25 + changed.indexOf(l.id) * step + 0.35, duration: 0.25 }}
            >
              {l.text}
            </motion.text>
          ))}
        </svg>
      </div>
      {caption && (
        <figcaption className={css.caption} aria-live="polite">
          {selected && selM ? (
            <>
              <strong>{selected.label}</strong>
              <span>{BAND_LABEL[bandOf(selected.hz)]} · {stateLabel(selM)}</span>
              {selM.trials > 0 && <span className="mono">첫 시도 {Math.round(selM.acc * 100)}% · {selM.trials}회</span>}
            </>
          ) : (
            <>
              {changes && compact && changed.length > 0 && (
                // on a phone the map has no room for labels: today's changes as one row, low to high
                <span className={css.changes}>
                  {changed.map((id) => {
                    const p = dots.find((d) => d.p.id === id)!.p;
                    return <span key={id} data-band={bandOf(p.hz)}><b>{p.label}</b><span className="mono">{pctDelta(changes[id])}</span></span>;
                  })}
                </span>
              )}
              <span className={css.legend}><i data-k="familiar" />익숙해요</span>
              {anyShaky && <span className={css.legend}><i data-k="shaky" />다시 다지는 중</span>}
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
