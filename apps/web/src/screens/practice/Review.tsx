import { useMemo } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { Play } from '@phosphor-icons/react';
import { DAILY_CAP, DUE_TODAY, REVIEW, TODAY, daysBetween, fmtDot, recall, type ReviewCard } from '../../data/history';
import { DueForecast, IntervalTrack } from '../../components/charts/Review';
import { BAND_VAR, EASE, useWidth } from '../../components/charts/useWidth';
import { PageHead } from '../../components/ui/PageHead';
import page from '../../components/practice/page.module.css';
import css from './Review.module.css';

/** Forgetting curves for three stabilities: the same 90% line is reached later as stability grows. */
function RecallCurves() {
  const [ref, w] = useWidth<HTMLDivElement>(320, 220);
  const reduce = useCalm();
  const h = 150;
  const m = { l: 34, r: 12, t: 10, b: 26 };
  const D = 30;
  const x = (d: number) => m.l + (d / D) * (w - m.l - m.r);
  const y = (r: number) => m.t + (1 - (r - 0.5) / 0.5) * (h - m.t - m.b);
  const S = [2, 7, 21];
  const path = (s: number) => Array.from({ length: 61 }, (_, i) => i / 2).map((d, i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)} ${y(recall(d, s)).toFixed(1)}`).join('');
  return (
    <div ref={ref} className={css.curves}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="기억 곡선: 안정도 2일, 7일, 21일 카드가 각각 2일, 7일, 21일 뒤에 기억 90%에 닿아요">
        {[0.5, 0.7, 0.9, 1].map((r) => (
          <g key={r}>
            <line x1={m.l} x2={w - m.r} y1={y(r)} y2={y(r)} className={r === 0.9 ? css.gate : css.grid} />
            <text x={m.l - 6} y={y(r) + 3.5} textAnchor="end" className={css.axis}>{Math.round(r * 100)}</text>
          </g>
        ))}
        {[0, 7, 14, 21, 28].map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={h - m.b} y2={h - m.b + 4} className={css.tick} />
            <text x={x(d)} y={h - m.b + 16} textAnchor="middle" className={css.axis}>{d === 28 ? '28일' : d}</text>
          </g>
        ))}
        {S.map((s, i) => (
          <g key={s}>
            <motion.path d={path(s)} className={css.curve} data-i={i}
              initial={reduce ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 0.8, delay: i * 0.12, ease: EASE }} />
            <circle cx={x(s)} cy={y(0.9)} r="3.5" className={css.hit} data-i={i} />
            <text x={x(s)} y={y(0.9) + 16} textAnchor="middle" className={css.curveLabel}>{s}일</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function Row({ c }: { c: ReviewCard }) {
  const d = daysBetween(TODAY, c.due);
  const R = Math.round(c.retrievability * 100);
  const lapses = c.reviews.filter((r) => r.again).length;
  return (
    <li className={css.row}>
      <span className={css.label}>
        {c.band && <i style={{ background: BAND_VAR[c.band] }} aria-hidden />}
        <b>{c.label}</b>
        <small>{c.kind}</small>
      </span>
      <IntervalTrack card={c} today={TODAY} />
      <span className={css.nums}>
        <span><small>안정도</small><b className="mono">{Math.round(c.stability)}일</b></span>
        <span><small>지금 기억</small><b className="mono">{R}%</b></span>
        <span className={css.dueCell}><small>{d <= 0 ? '복습' : '다음'}</small><b className="mono">{d <= 0 ? '오늘' : fmtDot(c.due)}</b></span>
      </span>
      <span className="visually-hidden">{`복습 ${c.reviews.length}번, 그중 다시 ${lapses}번`}</span>
    </li>
  );
}

export function Review() {
  const reduce = useCalm();
  const groups = useMemo(() => {
    const sorted = [...REVIEW].sort((a, b) => a.due.getTime() - b.due.getTime());
    return [
      { id: 'today', title: '오늘', note: '기억이 90% 아래로 내려왔거나 곧 내려올 카드', cards: sorted.filter((c) => daysBetween(TODAY, c.due) <= 0) },
      { id: 'week', title: '이번 주 안', note: '', cards: sorted.filter((c) => { const d = daysBetween(TODAY, c.due); return d > 0 && d <= 7; }) },
      { id: 'later', title: '그 뒤', note: '', cards: sorted.filter((c) => daysBetween(TODAY, c.due) > 7) },
    ].filter((g) => g.cards.length);
  }, []);
  const n = DUE_TODAY.length;
  const minutes = Math.max(1, Math.round((n * 18) / 60));
  const meanR = Math.round((REVIEW.reduce((a, c) => a + c.retrievability, 0) / REVIEW.length) * 100);

  return (
    <div className={page.page}>
      <PageHead back={{ to: '/practice', label: '연습' }} title="복습" lead="잊어 갈 때쯤 다시 만나요. 잘 기억하는 카드는 간격이 점점 길어져요." />
      <div className={css.top}>
        <motion.section className={`${page.card} ${css.today} sq`} aria-labelledby="today-h" {...enter(1, reduce)}>
          <h2 id="today-h" className="visually-hidden">오늘 복습</h2>
          <div className={css.big}>
            <span className="mono">{n}</span><small>장</small>
          </div>
          <p className={css.bigSub}>오늘 복습할 카드 · 약 {minutes}분</p>
          <div className={css.capBar} role="img" aria-label={`하루 상한 ${DAILY_CAP}장 중 ${n}장`}>
            {Array.from({ length: DAILY_CAP }, (_, i) => <i key={i} data-on={i < n || undefined} />)}
            <span className="mono">상한 {DAILY_CAP}</span>
          </div>
          <Link to="/session/demo" className={page.primary} viewTransition><Play size={18} weight="fill" aria-hidden />복습 시작</Link>
          <dl className={css.facts}>
            <div><dt>모든 카드</dt><dd className="mono">{REVIEW.length}장</dd></div>
            <div><dt>평균 지금 기억</dt><dd className="mono">{meanR}%</dd></div>
          </dl>
        </motion.section>
        <motion.section className={`${page.card} ${css.forecastCard} sq`} aria-labelledby="fc-h" {...enter(2, reduce)}>
          <div className={page.blockHead}>
            <h2 id="fc-h">앞으로 2주</h2>
            <span className={page.meta}>하루 {DAILY_CAP}장을 넘으면 다음 날로 나눠요</span>
          </div>
          <DueForecast cards={REVIEW} today={TODAY} cap={DAILY_CAP} />
          <p className={page.note}>밀린 복습은 조용히 다음 날로 넘어가요. 빨간 숫자나 연속 기록 압박은 없어요.</p>
        </motion.section>
        <motion.section className={`${page.card} ${css.curveCard} sq`} aria-labelledby="cv-h" {...enter(3, reduce)}>
          <div className={page.blockHead}>
            <h2 id="cv-h">왜 이 날짜일까요</h2>
          </div>
          <RecallCurves />
          <p className={page.note}>카드마다 기억이 <b>90%</b>까지 내려오는 날을 계산해 그날 다시 보여 줘요. 맞힐수록 곡선이 완만해져서(안정도 ↑) 간격이 길어져요.</p>
        </motion.section>
      </div>

      <section className={css.list} aria-labelledby="list-h">
        <div className={css.listHead}>
          <h2 id="list-h">카드별 간격</h2>
          <div className={css.trackScale} aria-hidden>
            <span style={{ left: '0%' }}>6주 전</span>
            <span style={{ left: `${(42 / 77) * 100}%` }} data-today>오늘</span>
            <span style={{ left: '100%' }}>5주 뒤</span>
          </div>
          <span className={css.legend} aria-hidden>
            <span><i data-k="rev" />복습</span><span><i data-k="again" />다시</span><span><i data-k="due" />다음 날</span>
          </span>
        </div>
        {groups.map((g) => (
          <div key={g.id} className={css.group}>
            <h3 className={css.groupH}>{g.title} <span className="mono">{g.cards.length}</span></h3>
            <ol className={css.rows}>{g.cards.map((c) => <Row key={c.id} c={c} />)}</ol>
          </div>
        ))}
      </section>
    </div>
  );
}
