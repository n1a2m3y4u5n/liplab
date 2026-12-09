import { useId } from 'react';
import css from './MiniAudiogram.module.css';

type Pt = { hz: number; db: number };
const X_MIN = 250 / 1.25;
const X_MAX = 8000 * 1.25;
const DB_MAX = 80;

/**
 * 작은 청력도: 두 귀 중 더 잘 들리는 쪽의 선 하나. 숫자 축(Hz, dB) 없이 말로만 읽는다(결정 0017 §5).
 * 위가 작은 소리, 아래가 큰 소리. 선 위의 빗금은 '들리기 어려울 수 있는 곳'으로 소리 지도와 같은 무늬다.
 * 결정 0020: 축 글자는 그림 밖 HTML(15px 고정)이라 그림이 커지거나 작아져도 글자 크기가 그대로다.
 */
export function MiniAudiogram({ line, label }: { line: Pt[]; label: string }) {
  const uid = useId().replace(/:/g, '');
  const w = 320;
  const h = 150;
  const m = { l: 2, r: 2, t: 2, b: 2 };
  const x = (hz: number) => m.l + ((Math.log(hz) - Math.log(X_MIN)) / (Math.log(X_MAX) - Math.log(X_MIN))) * (w - m.l - m.r);
  const y = (db: number) => m.t + (Math.max(0, Math.min(DB_MAX, db)) / DB_MAX) * (h - m.t - m.b);
  const pts = [...line].sort((a, b) => a.hz - b.hz);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.hz).toFixed(1)},${y(p.db).toFixed(1)}`).join(' ');
  const area = `${d} L${x(pts[pts.length - 1]!.hz).toFixed(1)},${m.t} L${x(pts[0]!.hz).toFixed(1)},${m.t} Z`;
  return (
    <figure className={css.wrap}>
      <div className={css.plot}>
        <svg className={css.svg} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
          <defs>
            <pattern id={`h${uid}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" className={css.hatchLine} />
            </pattern>
          </defs>
          <rect x={m.l} y={m.t} width={w - m.l - m.r} height={h - m.t - m.b} className={css.frame} rx="10" vectorEffect="non-scaling-stroke" />
          <path d={area} fill={`url(#h${uid})`} />
          <path d={d} className={css.line} vectorEffect="non-scaling-stroke" />
        </svg>
        {/* 점은 늘어나지 않게 HTML로 */}
        {pts.map((p) => <i key={p.hz} className={css.dot} style={{ left: `${(x(p.hz) / w) * 100}%`, top: `${(y(p.db) / h) * 100}%` }} aria-hidden />)}
        <span className={css.wordTop} aria-hidden>작은 소리</span>
        <span className={css.wordBottom} aria-hidden>큰 소리</span>
      </div>
      <figcaption className={css.axis} aria-hidden><span>← 낮은 소리</span><span>높은 소리 →</span></figcaption>
    </figure>
  );
}

/** 결과 한 줄: 낮은 소리(1000 이하)와 높은 소리(2000 이상) 쪽 평균을 견준다. 진단이 아니라 모양만 말한다. */
export function audiogramSentence(line: Pt[]): string {
  const avg = (xs: Pt[]) => (xs.length ? xs.reduce((a, p) => a + p.db, 0) / xs.length : null);
  const low = avg(line.filter((p) => p.hz <= 1000));
  const high = avg(line.filter((p) => p.hz >= 2000));
  if (low === null || high === null) return '넣은 점으로 선을 그렸어요.';
  if (high - low >= 15) return '높은 소리 쪽이 더 약해요.';
  if (low - high >= 15) return '낮은 소리 쪽이 더 약해요.';
  return '높낮이에 따라 비슷해요.';
}
