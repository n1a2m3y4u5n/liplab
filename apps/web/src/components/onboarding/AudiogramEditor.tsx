import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import css from './AudiogramEditor.module.css';

export type AudioPoint = { hz: number; left?: number; right?: number };
type Ear = 'right' | 'left';

export const AG_FREQS = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
const DB_MIN = -10;
const DB_MAX = 120;
const X_MIN = 250 / 1.3;
const X_MAX = 8000 * 1.3;
const snap = (db: number) => Math.max(DB_MIN, Math.min(DB_MAX, Math.round(db / 5) * 5));
const hzLabel = (hz: number) => (hz >= 1000 ? `${hz / 1000}k` : String(hz));
const EAR_NAME: Record<Ear, string> = { right: '오른쪽', left: '왼쪽' };

type Props = { value: AudioPoint[] | null; onChange: (v: AudioPoint[] | null) => void };

/**
 * Audiogram entry as on the paper result: frequency across the top, dB HL growing downward,
 * ○ right ear, ✕ left ear (shape, not colour, carries the ear). Tap a column to place a point,
 * drag across columns to paint the line. Keyboard: each column is a slider (↑↓ 5 dB, ←→ column, Delete).
 */
export function AudiogramEditor({ value, onChange }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(560);
  const [ear, setEar] = useState<Ear>('right');
  const [drag, setDrag] = useState<{ col: number; db: number } | null>(null);
  const colRefs = useRef<(SVGRectElement | null)[]>([]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const h = Math.round(Math.min(380, Math.max(260, w * 0.68)));
  const m = { l: 52, r: 16, t: 34, b: 10 };
  const x = (hz: number) => m.l + ((Math.log(hz) - Math.log(X_MIN)) / (Math.log(X_MAX) - Math.log(X_MIN))) * (w - m.l - m.r);
  const y = (db: number) => m.t + ((db - DB_MIN) / (DB_MAX - DB_MIN)) * (h - m.t - m.b);
  const dbAt = (py: number) => snap(DB_MIN + ((py - m.t) / (h - m.t - m.b)) * (DB_MAX - DB_MIN));
  const colAt = (px: number) => {
    let best = 0;
    AG_FREQS.forEach((hz, i) => { if (Math.abs(x(hz) - px) < Math.abs(x(AG_FREQS[best]) - px)) best = i; });
    return best;
  };

  const get = (hz: number, e: Ear) => value?.find((p) => p.hz === hz)?.[e];
  const set = (hz: number, e: Ear, db: number | undefined) => {
    const map = new Map<number, AudioPoint>((value ?? []).map((p) => [p.hz, { ...p }]));
    const p = map.get(hz) ?? { hz };
    if (db === undefined) delete p[e];
    else p[e] = db;
    map.set(hz, p);
    const next = AG_FREQS.map((f) => map.get(f)).filter((q): q is AudioPoint => !!q && (q.left !== undefined || q.right !== undefined));
    onChange(next.length ? next : null);
  };
  const clearEar = () => {
    const next = (value ?? []).map((p) => { const q = { ...p }; delete q[ear]; return q; }).filter((q) => q.left !== undefined || q.right !== undefined);
    onChange(next.length ? next : null);
  };

  const local = (ev: PointerEvent<SVGElement>) => {
    const r = (ev.currentTarget.ownerSVGElement ?? (ev.currentTarget as SVGSVGElement)).getBoundingClientRect();
    return { px: ev.clientX - r.left, py: ev.clientY - r.top };
  };
  const onDown = (ev: PointerEvent<SVGRectElement>) => {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const { px, py } = local(ev);
    const col = colAt(px);
    const db = dbAt(py);
    set(AG_FREQS[col], ear, db);
    setDrag({ col, db });
  };
  const onMove = (ev: PointerEvent<SVGRectElement>) => {
    if (!drag) return;
    const { px, py } = local(ev);
    const col = colAt(px);
    const db = dbAt(py);
    if (col !== drag.col || db !== drag.db) {
      set(AG_FREQS[col], ear, db);
      setDrag({ col, db });
    }
  };
  const onUp = () => setDrag(null);

  const onKey = (i: number) => (e: KeyboardEvent) => {
    const hz = AG_FREQS[i];
    const cur = get(hz, ear);
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      set(hz, ear, snap((cur ?? 35) + (e.key === 'ArrowDown' ? 5 : -5)));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      colRefs.current[Math.max(0, Math.min(AG_FREQS.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]?.focus();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      set(hz, ear, undefined);
    }
  };

  const line = (e: Ear) => {
    const pts = AG_FREQS.map((hz) => [hz, get(hz, e)] as const).filter((p): p is readonly [number, number] => p[1] !== undefined);
    return pts.length > 1 ? `M${pts.map(([hz, db]) => `${x(hz).toFixed(1)} ${y(db).toFixed(1)}`).join('L')}` : null;
  };
  const marks = (e: Ear) =>
    AG_FREQS.map((hz) => {
      const db = get(hz, e);
      if (db === undefined) return null;
      const cx = x(hz);
      const cy = y(db);
      return e === 'right'
        ? <circle key={hz} cx={cx} cy={cy} r="7" />
        : <path key={hz} d={`M${cx - 6} ${cy - 6}L${cx + 6} ${cy + 6}M${cx + 6} ${cy - 6}L${cx - 6} ${cy + 6}`} />;
    });

  const other: Ear = ear === 'right' ? 'left' : 'right';
  const filled = (e: Ear) => AG_FREQS.filter((hz) => get(hz, e) !== undefined).length;

  return (
    <div className={css.editor}>
      <div className={css.bar}>
        <div className={css.ears} role="radiogroup" aria-label="입력할 귀">
          {(['right', 'left'] as const).map((e) => (
            <button key={e} type="button" role="radio" aria-checked={ear === e} onClick={() => setEar(e)} className={css.ear}>
              <svg viewBox="0 0 16 16" aria-hidden className={css.earMark}>
                {e === 'right' ? <circle cx="8" cy="8" r="5.5" /> : <path d="M3 3L13 13M13 3L3 13" />}
              </svg>
              {EAR_NAME[e]} 귀
              <span className="mono">{filled(e)}/{AG_FREQS.length}</span>
            </button>
          ))}
        </div>
        <button type="button" className={css.clear} onClick={clearEar} disabled={!filled(ear)}>
          {EAR_NAME[ear]} 지우기
        </button>
      </div>

      <div ref={wrap} className={css.wrap}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={css.svg} data-dragging={drag ? '' : undefined}>
          <g className={css.grid}>
            {Array.from({ length: (DB_MAX - DB_MIN) / 10 + 1 }, (_, i) => DB_MIN + i * 10).map((db) => (
              <line key={db} x1={m.l} x2={w - m.r} y1={y(db)} y2={y(db)} data-major={db % 20 === 0 || undefined} />
            ))}
            {AG_FREQS.map((hz) => (
              <line key={hz} x1={x(hz)} x2={x(hz)} y1={m.t} y2={h - m.b} data-half={hz === 3000 || hz === 6000 || undefined} />
            ))}
          </g>
          <g className={css.axis}>
            {AG_FREQS.map((hz) => (
              <g key={hz}>
                <line x1={x(hz)} x2={x(hz)} y1={m.t - 6} y2={m.t} />
                <text x={x(hz)} y={m.t - 12} textAnchor="middle">{hzLabel(hz)}</text>
              </g>
            ))}
            <text x={m.l - 10} y={m.t - 12} textAnchor="end" className={css.unit}>Hz</text>
            {[0, 20, 40, 60, 80, 100, 120].map((db) => (
              <text key={db} x={m.l - 10} y={y(db) + 5} textAnchor="end">{db}</text>
            ))}
            <text x={m.l - 10} y={y(-10) + 5} textAnchor="end" className={css.unit}>dB</text>
          </g>

          {drag && (
            <g className={css.guide}>
              <line x1={m.l} x2={w - m.r} y1={y(drag.db)} y2={y(drag.db)} />
              <text x={w - m.r - 4} y={y(drag.db) - 6} textAnchor="end">{drag.db} dB</text>
            </g>
          )}

          <g className={css.other} data-ear={other}>
            {line(other) && <path d={line(other)!} className={css.line} />}
            {marks(other)}
          </g>
          <g className={css.active} data-ear={ear}>
            {line(ear) && <path d={line(ear)!} className={css.line} />}
            {marks(ear)}
          </g>

          {/* hit area for pointer; columns as keyboard sliders */}
          <rect
            x={m.l} y={m.t} width={w - m.l - m.r} height={h - m.t - m.b} fill="transparent" className={css.hit}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          />
          {AG_FREQS.map((hz, i) => {
            const db = get(hz, ear);
            const half = i === 0 ? x(AG_FREQS[1]) - x(hz) : x(hz) - x(AG_FREQS[i - 1]);
            return (
              <rect
                key={hz}
                ref={(el) => { colRefs.current[i] = el; }}
                x={x(hz) - half / 2} y={m.t} width={half} height={h - m.t - m.b}
                className={css.col}
                tabIndex={i === 0 ? 0 : -1}
                role="slider"
                aria-label={`${hzLabel(hz)}Hz ${EAR_NAME[ear]} 귀`}
                aria-orientation="vertical"
                aria-valuemin={DB_MIN}
                aria-valuemax={DB_MAX}
                aria-valuenow={db ?? undefined}
                aria-valuetext={db === undefined ? '비어 있음' : `${db} dB`}
                onKeyDown={onKey(i)}
                onFocus={() => colRefs.current.forEach((r, k) => r?.setAttribute('tabindex', k === i ? '0' : '-1'))}
                pointerEvents="none"
              />
            );
          })}
        </svg>
      </div>

      <table className={css.values}>
        <caption className="visually-hidden">입력한 값 (dB HL)</caption>
        <thead>
          <tr>
            <th scope="col"><span className="visually-hidden">귀</span></th>
            {AG_FREQS.map((hz) => <th key={hz} scope="col" className="mono">{hzLabel(hz)}</th>)}
          </tr>
        </thead>
        <tbody>
          {(['right', 'left'] as const).map((e) => (
            <tr key={e} data-on={ear === e || undefined}>
              <th scope="row">
                <svg viewBox="0 0 16 16" aria-hidden className={css.earMark}>
                  {e === 'right' ? <circle cx="8" cy="8" r="5.5" /> : <path d="M3 3L13 13M13 3L3 13" />}
                </svg>
                <span className="visually-hidden">{EAR_NAME[e]} 귀</span>
              </th>
              {AG_FREQS.map((hz) => {
                const v = get(hz, e);
                return <td key={hz} className="mono">{v ?? <span aria-label="비어 있음">·</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Better ear per frequency, clamped to the sound map's 0–80 dB frame. */
export function betterEar(points: AudioPoint[] | null): { hz: number; db: number }[] | undefined {
  if (!points) return undefined;
  const out = points
    .map((p) => {
      const vals = [p.left, p.right].filter((v): v is number => v !== undefined);
      return vals.length ? { hz: p.hz, db: Math.max(0, Math.min(80, Math.min(...vals))) } : null;
    })
    .filter((p): p is { hz: number; db: number } => !!p);
  return out.length >= 2 ? out : undefined;
}
