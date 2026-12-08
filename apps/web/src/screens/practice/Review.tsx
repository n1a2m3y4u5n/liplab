import { useMemo } from 'react';
import { m as motion } from 'motion/react';
import { Play } from '@phosphor-icons/react';
import { State, retrievability, type Card } from '@liplab/engine';
import { enter, useCalm } from '../../components/ui/useCalm';
import { Doka } from '../../components/Doka';
import { DueForecast, IntervalTrack, TRACK_FROM, TRACK_TO } from '../../components/charts/Review';
import { BAND_VAR, EASE, useWidth } from '../../components/charts/useWidth';
import { ButtonLink } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { addDays, aheadLabel, daysBetween, fmtDot, startOfDay } from '../../lib/dates';
import { todayPlan } from '../../session/plan';
import { reviewCards, type PairCard } from '../../session/review';
import { contrastPoint, usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { jamoId } from '../../state/records';
import page from '../../components/practice/page.module.css';
import css from './Review.module.css';

const DAY = 86_400_000;
const FORECAST = 14;
const HZ = new Map(PHONEMES.map((p) => [p.id, p.hz]));
const STABILITIES = [2, 7, 21];

/** Band colour of the sound that tells the pair apart (사·자 → ㅅ/ㅈ → high). */
function pairColor([a, b]: [string, string]): string {
  const cp = contrastPoint(a, [a, b]);
  const id = cp && cp.pos !== '음절 수' ? jamoId(cp.jamo) : null;
  const hz = id ? HZ.get(id) : undefined;
  return hz ? BAND_VAR[bandOf(hz)] : 'var(--ink-2)';
}

/** Recall over days for three stabilities, from the engine's own FSRS-6 curve: each meets 90% on its own day. */
function RecallCurves() {
  const [ref, w] = useWidth<HTMLDivElement>(320, 220);
  const reduce = useCalm();
  const h = 150;
  const m = { l: 34, r: 12, t: 10, b: 26 };
  const D = 30;
  const x = (d: number) => m.l + (d / D) * (w - m.l - m.r);
  const y = (r: number) => m.t + (1 - (r - 0.5) / 0.5) * (h - m.t - m.b);
  const card = (s: number): Card => ({ state: State.Review, step: null, stability: s, difficulty: 5, due: 0, lastReview: 0 });
  const path = (s: number) => Array.from({ length: D + 1 }, (_, d) => `${d ? 'L' : 'M'}${x(d).toFixed(1)} ${y(retrievability(card(s), d * DAY)).toFixed(1)}`).join('');
  return (
    <div ref={ref} className={css.curves}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="기억 곡선: 안정도 2일, 7일, 21일인 짝은 각각 2일, 7일, 21일 뒤에 기억이 90%로 내려와요">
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
        {STABILITIES.map((s, i) => (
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

function Row({ c, now }: { c: PairCard; now: number }) {
  const due = c.card.due <= now;
  const learning = c.card.state !== State.Review;
  const R = Math.round(retrievability(c.card, now) * 100);
  const { answer, picked } = c.lastMiss;
  return (
    <li className={css.row}>
      <span className={css.label}>
        <i style={{ background: pairColor(c.pair) }} aria-hidden />
        <b>{c.pair[0]} · {c.pair[1]}</b>
        <small>‘{answer}’를 ‘{picked}’로 · {fmtDot(new Date(c.lastMiss.at))}</small>
      </span>
      <IntervalTrack lastReview={c.card.lastReview} lastMiss={c.lastMiss.at} due={c.card.due} now={now} color={pairColor(c.pair)} />
      <span className={css.nums}>
        <span><small>안정도</small><b className="mono">{learning || c.card.stability === null ? '익히는 중' : c.card.stability < 1 ? '1일 미만' : `${Math.round(c.card.stability)}일`}</b></span>
        <span><small>지금 기억</small><b className="mono">{R}%</b></span>
        <span className={css.dueCell}><small>{due ? '복습' : '다음'}</small><b className="mono">{due ? '오늘' : fmtDot(new Date(c.card.due))}</b></span>
      </span>
      <span className="visually-hidden">{`첫 시도에서 ${c.lapses}번 바꿔 들었어요`}</span>
    </li>
  );
}

function Empty({ reduce }: { reduce: boolean }) {
  const profile = useProfile((p) => p);
  const plan = todayPlan(profile, []);
  return (
    <motion.section className={`${page.card} ${css.empty} sq`} aria-labelledby="rv-empty-h" {...enter(1, reduce)}>
      <Doka state="watching" size={64} band={plan.step.freq} />
      <div className={css.emptyText}>
        <h2 id="rv-empty-h">아직 복습할 짝이 없어요</h2>
        <p>듣기 연습에서 첫 시도에 두 소리를 바꿔 들으면(예: ‘사’를 ‘자’로) 그 짝이 복습 카드가 돼요. 카드는 따로 풀지 않고, 잊어 갈 때쯤 오늘 연습 안에 섞여 나와요.</p>
      </div>
      <div className={css.emptyPreview} aria-hidden>
        <span>앞으로 2주 동안 다시 들을 짝이 여기에 날짜별로 쌓여요</span>
        <DueForecast counts={Array.from({ length: FORECAST }, () => 0)} today={startOfDay(Date.now())} />
      </div>
      {profile.onboarded
        ? <ButtonLink to="/session/today" variant="primary" icon={<Play size={18} weight="fill" aria-hidden />} viewTransition>{plan.listening ? `첫 연습 ${plan.minutes}분 시작` : `듣기 연습 ${plan.minutes}분 해 보기`}</ButtonLink>
        : <ButtonLink to="/welcome" variant="primary">내 시작점 3분 만들기</ButtonLink>}
    </motion.section>
  );
}

export function Review() {
  const reduce = useCalm();
  const sessions = usePractice((s) => s.sessions);
  const profile = useProfile((p) => p);
  const d = useMemo(() => {
    const now = Date.now();
    const cards = reviewCards(sessions).sort((a, b) => a.card.due - b.card.due);
    const today = startOfDay(now);
    const tomorrow = addDays(today, 1).getTime();
    const counts = Array.from({ length: FORECAST }, (_, i) =>
      cards.filter((c) => (i === 0 ? c.card.due < tomorrow : daysBetween(today, new Date(c.card.due)) === i)).length);
    const due = cards.filter((c) => c.card.due <= now);
    const plan = todayPlan(profile, sessions, now);
    const recalled = cards.filter((c) => c.card.stability !== null);
    const meanR = recalled.length ? Math.round((recalled.reduce((a, c) => a + retrievability(c.card, now), 0) / recalled.length) * 100) : null;
    const later = cards.filter((c) => c.card.due > now);
    const groups = [
      { id: 'today', title: '오늘', cards: cards.filter((c) => c.card.due < tomorrow) },
      { id: 'week', title: '이번 주 안', cards: cards.filter((c) => { const n = daysBetween(today, new Date(c.card.due)); return n > 0 && n <= 7; }) },
      { id: 'later', title: '그 뒤', cards: cards.filter((c) => daysBetween(today, new Date(c.card.due)) > 7) },
    ].filter((g) => g.cards.length);
    return { now, today, cards, counts, due, plan, meanR, next: later.length ? later[0]!.card.due : null, groups };
  }, [sessions, profile]);

  const empty = d.cards.length === 0;
  const span = TRACK_TO - TRACK_FROM;

  return (
    <div className={page.page}>
      <PageHead back={{ to: '/practice', label: '연습' }} title="복습" lead="헷갈린 소리 짝을 잊어 갈 때쯤 다시 들려줘요. 잘 기억할수록 간격이 길어져요." />
      {empty ? (
        <div className={css.top} data-empty>
          <Empty reduce={reduce} />
          <motion.section className={`${page.card} ${css.curveCard} sq`} aria-labelledby="cv-h" {...enter(2, reduce)}>
            <div className={page.blockHead}><h2 id="cv-h">언제 다시 나올까요</h2></div>
            <RecallCurves />
            <p className={page.note}>짝마다 기억이 <b>90%</b>까지 내려오는 날을 계산해 그날 다시 들려줘요. 맞힐수록 곡선이 완만해져서(안정도 ↑) 간격이 길어져요.</p>
          </motion.section>
        </div>
      ) : (
        <>
          <div className={css.top}>
            <motion.section className={`${page.card} ${css.today} sq`} aria-labelledby="today-h" {...enter(1, reduce)}>
              <h2 id="today-h" className="visually-hidden">오늘 복습</h2>
              <div className={css.big}><span className="mono">{d.due.length}</span><small>개</small></div>
              <p className={css.bigSub}>
                {d.due.length
                  ? <>오늘 복습할 짝 · 오늘 연습 <b className="mono">{d.plan.items}</b>문항 중 <b className="mono">{d.plan.counts.review}</b>문항이 복습이에요</>
                  : <>오늘 복습할 짝은 없어요{d.next ? ` · 다음 복습은 ${aheadLabel(d.next, d.now)}` : ''}</>}
              </p>
              {profile.onboarded
                ? <ButtonLink to="/session/today" variant="primary" icon={<Play size={18} weight="fill" aria-hidden />} viewTransition>오늘 연습 {d.plan.minutes}분 시작</ButtonLink>
                : <ButtonLink to="/welcome" variant="primary">내 시작점 3분 만들기</ButtonLink>}
              <dl className={css.facts}>
                <div><dt>모든 짝</dt><dd className="mono">{d.cards.length}개</dd></div>
                <div><dt>평균 지금 기억</dt><dd className="mono">{d.meanR === null ? '—' : `${d.meanR}%`}</dd></div>
              </dl>
            </motion.section>
            <motion.section className={`${page.card} ${css.forecastCard} sq`} aria-labelledby="fc-h" {...enter(2, reduce)}>
              <div className={page.blockHead}>
                <h2 id="fc-h">앞으로 2주</h2>
                <span className={page.meta}>날마다 다시 들을 짝</span>
              </div>
              <DueForecast counts={d.counts} today={d.today} />
              <p className={page.note}>한 번 연습에 복습은 문항의 5분의 1쯤만 섞여요. 남은 짝은 다음 연습으로 조용히 넘어가요. 빨간 숫자나 연속 기록 압박은 없어요.</p>
            </motion.section>
            <motion.section className={`${page.card} ${css.curveCard} sq`} aria-labelledby="cv-h" {...enter(3, reduce)}>
              <div className={page.blockHead}><h2 id="cv-h">왜 이 날짜일까요</h2></div>
              <RecallCurves />
              <p className={page.note}>짝마다 기억이 <b>90%</b>까지 내려오는 날을 계산해 그날 다시 들려줘요. 맞힐수록 곡선이 완만해져서(안정도 ↑) 간격이 길어져요.</p>
            </motion.section>
          </div>

          <section className={css.list} aria-labelledby="list-h">
            <div className={css.listHead}>
              <h2 id="list-h">짝별 간격</h2>
              <div className={css.trackScale} aria-hidden>
                <span style={{ left: '0%' }}>4주 전</span>
                <span style={{ left: `${(-TRACK_FROM / span) * 100}%` }} data-today>오늘</span>
                <span style={{ left: '100%' }}>4주 뒤</span>
              </div>
              <span className={css.legend} aria-hidden>
                <span><i data-k="again" />바꿔 들음</span><span><i data-k="rev" />마지막 복습</span><span><i data-k="due" />다음 복습</span>
              </span>
            </div>
            {d.groups.map((g) => (
              <div key={g.id} className={css.group}>
                <h3 className={css.groupH}>{g.title} <span className="mono">{g.cards.length}</span></h3>
                <ol className={css.rows}>{g.cards.map((c) => <Row key={c.key} c={c} now={d.now} />)}</ol>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
