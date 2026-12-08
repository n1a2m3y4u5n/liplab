import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { CHANNEL_INFO, evaluate, lipGap, segmentTargets, type MouthChannel, type Params, type Track } from '@liplab/avatar-motion';
import type { Player } from './player';
import css from './Curves.module.css';

type RowKey = MouthChannel | 'gap';
const ROWS: { key: RowKey; ko: string; max: number }[] = [
  { key: 'jaw', ko: '턱', max: CHANNEL_INFO.jaw.max },
  { key: 'gap', ko: '입술 틈', max: 0.6 },
  { key: 'width', ko: '입술 폭', max: CHANNEL_INFO.width.max },
  { key: 'round', ko: '둥글림', max: CHANNEL_INFO.round.max },
  { key: 'protrude', ko: '돌출', max: CHANNEL_INFO.protrude.max },
  { key: 'closure', ko: '닫힘', max: 1 },
  { key: 'tongueTip', ko: '혀끝', max: CHANNEL_INFO.tongueTip.max },
  { key: 'tongueBody', ko: '혀 몸통', max: CHANNEL_INFO.tongueBody.max },
];
const VB_W = 1000;
const ROW_H = 100;
const PAD = 0.12;
const N = 700;

const value = (p: Params, k: RowKey) => (k === 'gap' ? lipGap(p) : p[k]);
const yOf = (row: number, v: number, max: number) => row * ROW_H + ROW_H * (PAD + (1 - PAD * 2) * (1 - Math.min(1, Math.max(0, v / max))));

/** Small multiples of the mouth parameters over the whole track: what the engine did, next to what the table asked for. */
/** Time window the panel shows: from just before the in-breath to just after speech (the rest poses are flat). */
export function viewOf(track: Track): [number, number] {
  const a = Math.max(0, track.inhale[0] - 0.1);
  const b = Math.min(track.duration, track.speech[1] + 0.3);
  return b - a > 0.3 ? [a, b] : [0, track.duration];
}

export function Curves({ track, player }: { track: Track; player: Player }) {
  const [v0, v1] = viewOf(track);
  const span = v1 - v0;
  const x = (t: number) => ((t - v0) / span) * VB_W;
  const pct = (t: number) => (100 * (t - v0)) / span;
  const viewRef = useRef<[number, number]>([v0, v1]);
  viewRef.current = [v0, v1];
  const { paths, targets } = useMemo(() => {
    const out = {} as Params;
    const pts: string[][] = ROWS.map(() => []);
    const X = (t: number) => ((t - v0) / span) * VB_W;
    for (let i = 0; i <= N; i++) {
      const t = v0 + (i / N) * span;
      evaluate(track, t, out);
      ROWS.forEach((r, k) => pts[k]!.push(`${X(t).toFixed(1)},${yOf(k, value(out, r.key), r.max).toFixed(1)}`));
    }
    const segs = segmentTargets(track);
    const targets: { x1: number; x2: number; y: number }[] = [];
    segs.forEach((s, i) => {
      const seg = track.segments[i]!;
      if (seg.syl < 0 && seg.cls !== 'pause') return;
      ROWS.forEach((r, k) => {
        if (r.key === 'gap') return;
        if (r.key === 'closure' && seg.cls !== 'bilabial') return;
        targets.push({ x1: X(s.holdStart), x2: X(Math.max(s.holdEnd, s.holdStart + 0.012)), y: yOf(k, s.target[r.key], r.max) });
      });
    });
    return { paths: pts.map((p) => `M${p.join('L')}`), targets };
  }, [track, v0, span]);

  // live playhead, dots and values: DOM writes per frame, no React render
  const headRef = useRef<HTMLDivElement>(null);
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const valRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const nowRef = useRef<HTMLSpanElement>(null);
  useEffect(
    () =>
      player.subscribe(({ t, p }) => {
        const [a, b] = viewRef.current;
        const pc = (100 * (t - a)) / (b - a);
        const out = pc < 0 || pc > 100 ? '1' : '';
        const left = `${Math.min(100, Math.max(0, pc))}%`;
        if (headRef.current) {
          headRef.current.style.left = left;
          headRef.current.dataset.out = out;
        }
        ROWS.forEach((r, k) => {
          const v = value(p, r.key);
          const dot = dotRefs.current[k];
          if (dot) {
            dot.style.left = left;
            dot.style.top = `${(yOf(k, v, r.max) / (ROWS.length * ROW_H)) * 100}%`;
            dot.dataset.out = out;
          }
          const el = valRefs.current[k];
          if (el) el.textContent = v.toFixed(2);
        });
        const seg = player.track.segments.find((s) => t >= s.start && t < s.end) ?? player.track.segments.at(-1);
        if (nowRef.current && seg) nowRef.current.textContent = segLabel(seg.sym, seg.cls);
      }),
    [player],
  );

  const plotRef = useRef<HTMLDivElement>(null);
  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const r = plotRef.current!.getBoundingClientRect();
    player.pause();
    const [a, b] = viewRef.current;
    player.seek(a + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (b - a));
  };

  const [w, setW] = useState(600);
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pxPerS = w / span;
  const ticks: number[] = [];
  for (let i = Math.ceil(v0 * 10 - 1e-6); i <= Math.floor(v1 * 10 + 1e-6); i++) ticks.push(i / 10);
  const major = (t: number) => Math.abs(t * 2 - Math.round(t * 2)) < 1e-6;
  const speech = track.segments.filter((s) => (s.syl >= 0 || s.role === 'pause') && s.end > v0 && s.start < v1);

  return (
    <figure className={css.wrap} aria-labelledby="curves-title">
      <figcaption className={css.head}>
        <h2 id="curves-title" className={css.title}>입모양 곡선</h2>
        <p className={css.now}>
          지금 <span ref={nowRef} className={css.nowSeg} />
        </p>
        <ul className={css.legend}>
          <li><i className={css.kLine} aria-hidden />엔진 값</li>
          <li><i className={css.kTarget} aria-hidden />표의 목표</li>
          <li><i className={css.kClosure} aria-hidden />양순 닫힘 구간</li>
        </ul>
      </figcaption>
      <div className={css.board}>
        <div className={css.labels} aria-hidden>
          <span className={css.axisPad} />
          {ROWS.map((r, k) => (
            <span key={r.key} className={css.label}>
              <b>{r.ko}</b>
              <span className="mono" ref={(el) => { valRefs.current[k] = el; }}>0.00</span>
            </span>
          ))}
          <span className={css.axisUnit}>시간(초)</span>
        </div>
        <div className={css.plotCol}>
          <div className={css.sylStrip} aria-hidden>
            {track.syllables.map((s, i) => (
              <span key={i} style={{ left: `${pct((s.start + s.end) / 2)}%` }}>{s.text}</span>
            ))}
            {speech.map((s, i) =>
              (s.end - s.start) * pxPerS >= 14 ? (
                <i key={i} style={{ left: `${pct((s.start + s.end) / 2)}%` }}>{s.sym === '_' ? '·' : s.sym}</i>
              ) : null,
            )}
          </div>
          <div
            ref={plotRef}
            className={css.plot}
            style={{ ['--rows' as string]: ROWS.length }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              scrub(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e);
            }}
            role="img"
            aria-label={`${track.text} 입모양 곡선: ${ROWS.map((r) => r.ko).join(', ')}. 눌러서 그 시각으로 이동해요.`}
          >
            <svg viewBox={`0 0 ${VB_W} ${ROWS.length * ROW_H}`} preserveAspectRatio="none" className={css.svg} aria-hidden>
              <defs>
                <clipPath id="curves-clip">
                  <rect x={0} y={0} width={VB_W} height={ROWS.length * ROW_H} />
                </clipPath>
              </defs>
              <g clipPath="url(#curves-clip)">
              {track.closures.map(([a, b], i) => (
                <rect key={i} className={css.closure} x={x(a)} y={0} width={Math.max(1, x(b) - x(a))} height={ROWS.length * ROW_H} />
              ))}
              {ROWS.map((r, k) => (
                <line key={r.key} className={css.base} x1={0} x2={VB_W} y1={(k + 1) * ROW_H - ROW_H * PAD} y2={(k + 1) * ROW_H - ROW_H * PAD} />
              ))}
              {ROWS.slice(1).map((r, k) => (
                <line key={r.key} className={css.sep} x1={0} x2={VB_W} y1={(k + 1) * ROW_H} y2={(k + 1) * ROW_H} />
              ))}
              {track.syllables.map((s, i) => (
                <line key={i} className={css.syl} x1={x(s.start)} x2={x(s.start)} y1={0} y2={ROWS.length * ROW_H} />
              ))}
              <line className={css.speechEdge} x1={x(track.speech[0])} x2={x(track.speech[0])} y1={0} y2={ROWS.length * ROW_H} />
              <line className={css.speechEdge} x1={x(track.speech[1])} x2={x(track.speech[1])} y1={0} y2={ROWS.length * ROW_H} />
              {targets.map((g, i) => (
                <line key={i} className={css.target} x1={g.x1} x2={g.x2} y1={g.y} y2={g.y} />
              ))}
              {paths.map((d, k) => (
                <path key={k} className={css.curve} d={d} />
              ))}
              </g>
            </svg>
            <div ref={headRef} className={css.head2} aria-hidden />
            {ROWS.map((r, k) => (
              <span key={r.key} ref={(el) => { dotRefs.current[k] = el; }} className={css.dot} aria-hidden />
            ))}
          </div>
          <div className={css.timeAxis} aria-hidden>
            {ticks.map((t) => (
              <span key={t} className={css.tick} data-major={major(t) || undefined} style={{ left: `${pct(t)}%` }}>
                {major(t) && <b className="mono">{t.toFixed(1)}</b>}
              </span>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}

/** "ㅍ 양순 닫힘", "들숨", "중립 자세": pose/pause symbols (#, +, _) read as their class name only. */
export function segLabel(sym: string, cls: string): string {
  const ko = CLASS_KO[cls] ?? '';
  return /^[#+_]$/.test(sym) || !sym ? ko : `${sym} ${ko}`;
}

export const CLASS_KO: Record<string, string> = {
  vowel: '모음',
  glide: '활음',
  bilabial: '양순 닫힘',
  alveolar: '치조',
  sibilant: '마찰',
  affricate: '파찰',
  liquid: '유음',
  velar: '연구개',
  glottal: '성문',
  aspiration: '기식(개방)',
  pause: '쉼',
  longpause: '쉼',
  rest: '중립 자세',
  inhale: '들숨',
};
