import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { fmtDot } from '../../lib/dates';
import type { SessionRow, SnrPoint, Week } from '../../state/records';
import { EASE, useWidth } from '../charts/useWidth';
import css from './Trend.module.css';

/**
 * 흐름 자세히의 그래프 둘(결정 0017 §5): 축은 숫자 대신 글(위·아래 끝에 한 마디), 아래는 주 시작 날짜만.
 * 단위(dB)와 엔진 값은 그리지 않는다. 화면 낭독기에는 같은 내용을 문장으로 준다.
 */
type Marker = { idx: number; label: string };
const weekX = (weeks: Week[], x: (idx: number) => number) => weeks.map((wk) => ({ w: wk.w, x: x(wk.w * 7) - (x(1) - x(0)) / 2, text: fmtDot(wk.start) }));

function Frame({ w, h, m, top, bottom, weeks, x, yTop, yBottom }: { w: number; h: number; m: { l: number; r: number; t: number; b: number }; top: string; bottom: string; weeks: Week[]; x: (idx: number) => number; yTop: number; yBottom: number }) {
  const every = weeks.length > 4 ? 2 : 1;
  return (
    <g aria-hidden>
      <line className={css.grid} x1={m.l} x2={w - m.r} y1={yTop} y2={yTop} />
      <line className={css.grid} x1={m.l} x2={w - m.r} y1={(yTop + yBottom) / 2} y2={(yTop + yBottom) / 2} />
      <line className={css.grid} x1={m.l} x2={w - m.r} y1={yBottom} y2={yBottom} />
      <line className={css.base} x1={m.l} x2={w - m.r} y1={h - m.b} y2={h - m.b} />
      {/* 축 이름 대신 위·아래 끝의 뜻을 오른쪽에 한 마디 */}
      <text className={css.word} x={w} y={yTop + 4} textAnchor="end">{top}</text>
      <text className={css.word} x={w} y={yBottom + 4} textAnchor="end">{bottom}</text>
      {weekX(weeks, x).map((t) => (
        <g key={t.w}>
          <line className={css.tick} x1={t.x} x2={t.x} y1={h - m.b} y2={h - m.b + 4} />
          {t.w % every === 0 && <text className={css.date} x={t.x} y={h - 6}>{t.text}</text>}
        </g>
      ))}
    </g>
  );
}

/** room for the right-hand word: 15px Korean glyphs(결정 0020: 15px 아래 글자 없음) + a gap */
const wordRoom = (...words: string[]) => Math.max(...words.map((s) => s.length)) * 15 + 12;

/** 힘듦 1–5: 고른 날마다 점, 최근 세 번의 평균을 선으로. 위가 '힘들었어요', 아래가 '쉬웠어요'. */
export function EffortLine({ rows, weeks, markers = [] }: { rows: (Pick<SessionRow, 'id' | 'effort'> & { idx: number })[]; weeks: Week[]; markers?: Marker[] }) {
  const [ref, w] = useWidth<HTMLDivElement>(360, 240);
  const reduce = useCalm();
  const h = 196;
  const m = { l: 4, r: wordRoom('힘들었어요', '쉬웠어요'), t: 14, b: 26 };
  const days = weeks.length * 7;
  const x = (idx: number) => m.l + ((idx + 0.5) / days) * (w - m.l - m.r);
  const y = (e: number) => m.t + ((5 - e) / 4) * (h - m.t - m.b - 14);
  const rated = rows.filter((r): r is typeof r & { effort: NonNullable<typeof r.effort> } => r.effort !== null);
  const mean = rated.map((r, i) => {
    const win = rated.slice(Math.max(0, i - 2), i + 1);
    return { idx: r.idx, v: win.reduce((a, b) => a + b.effort, 0) / win.length };
  });
  const d = mean.map((p, i) => `${i ? 'L' : 'M'}${x(p.idx).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
  return (
    <div ref={ref} className={css.chart}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img"
        aria-label={rated.length ? `연습을 마치고 고른 힘듦 ${rated.length}번. 위로 갈수록 힘들었던 날이에요.` : '아직 고른 힘듦이 없어요.'}>
        <Frame w={w} h={h} m={m} top="힘들었어요" bottom="쉬웠어요" weeks={weeks} x={x} yTop={y(5)} yBottom={y(1)} />
        {markers.map((mk) => (
          <g key={`${mk.idx}${mk.label}`} className={css.marker} aria-hidden>
            <line x1={x(mk.idx)} x2={x(mk.idx)} y1={m.t - 6} y2={h - m.b} />
            <text x={x(mk.idx) + 4} y={h - m.b - 6}>{mk.label}</text>
          </g>
        ))}
        {mean.length > 1 && (
          <motion.path d={d} fill="none" className={css.line} initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: EASE }} />
        )}
        {rated.map((r) => <circle key={r.id} cx={x(r.idx)} cy={y(r.effort)} r={r.effort >= 4 ? 5 : 4} className={r.effort >= 4 ? css.dotStrong : css.dot} />)}
      </svg>
    </div>
  );
}

/**
 * 잡음 속 듣기: 연습마다 시작한 시끄러움(빈 점)에서 끝난 시끄러움(채운 점)까지 짧은 선. 위가 조용함, 아래가 시끄러움.
 * 맞히면 잡음이 커져서 점이 아래로 내려간다.
 */
export function NoiseLine({ points, weeks }: { points: (SnrPoint & { idx: number })[]; weeks: Week[] }) {
  const [ref, w] = useWidth<HTMLDivElement>(360, 240);
  const reduce = useCalm();
  const h = 196;
  const m = { l: 4, r: wordRoom('조용함', '시끄러움'), t: 14, b: 26 };
  const days = weeks.length * 7;
  const all = points.flatMap((p) => [p.from, p.to]);
  const hi = Math.max(...all, 10) + 2;
  const lo = Math.min(...all, 0) - 2;
  const x = (idx: number) => m.l + ((idx + 0.5) / days) * (w - m.l - m.r);
  const y = (db: number) => m.t + ((hi - db) / (hi - lo)) * (h - m.t - m.b - 14);
  return (
    <div ref={ref} className={css.chart}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img"
        aria-label={`잡음 속 연습 ${points.length}번. 아래로 갈수록 더 시끄러운 데서 들었어요.`}>
        <Frame w={w} h={h} m={m} top="조용함" bottom="시끄러움" weeks={weeks} x={x} yTop={y(hi)} yBottom={y(lo)} />
        {points.map((p, i) => (
          <motion.g key={p.id} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 + i * 0.05, duration: 0.3, ease: EASE }}>
            <line className={css.stroke} x1={x(p.idx)} x2={x(p.idx)} y1={y(p.from)} y2={y(p.to)} />
            <circle className={css.dot} cx={x(p.idx)} cy={y(p.from)} r="3.5" />
            <circle className={css.dotStrong} cx={x(p.idx)} cy={y(p.to)} r="4.5" />
          </motion.g>
        ))}
      </svg>
    </div>
  );
}
