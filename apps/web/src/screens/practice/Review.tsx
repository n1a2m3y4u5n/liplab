import { useMemo } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretDown, Play } from '@phosphor-icons/react';
import { State, retrievability, type Card } from '@liplab/engine';
import { enter, useCalm } from '../../components/ui/useCalm';
import { IntervalTrack, TRACK_FROM, TRACK_TO } from '../../components/charts/Review';
import { BAND_VAR, EASE, useWidth } from '../../components/charts/useWidth';
import { PairPlay } from '../../components/practice/PairPlay';
import { SubHead } from '../../components/practice/SubHead';
import { Row, Rows } from '../../components/ui/Row';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { addDays, aheadLabel, daysBetween, fmtDot, fmtWd, startOfDay } from '../../lib/dates';
import { josa, ro } from '../../lib/josa';
import { todayPlan } from '../../session/plan';
import { reviewCards, type PairCard } from '../../session/review';
import { contrastPoint, usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { jamoId } from '../../state/records';
import sub from '../../components/practice/sub.module.css';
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

/**
 * 앞으로 14일, 날마다 다시 나올 짝의 수를 막대 하나씩(0 = 바닥 점). 무대가 키를 채우고, 막대 위에 그날의 수를 적는다.
 * 읽기 도구에는 목록 이름으로 날짜별 수를 한 번에 읽어 준다.
 */
function Days({ counts, today }: { counts: number[]; today: Date }) {
  const reduce = useCalm();
  const scale = Math.max(4, ...counts);
  const said = counts.map((n, i) => (n ? `${i === 0 ? '오늘' : i === 1 ? '내일' : `${i}일 뒤`} ${n}개` : null)).filter(Boolean);
  return (
    <ol className={css.days} aria-label={`앞으로 ${counts.length}일 다시 나올 짝: ${said.length ? said.join(', ') : '없음'}`}>
      {counts.map((n, i) => {
        const day = addDays(today, i);
        // 맨 위 22%는 수 자리로 비워 둔다
        const h = n ? Math.max(8, (n / scale) * 78) : 0;
        return (
          <li key={i} data-today={i === 0 || undefined} data-empty={n === 0 || undefined} data-week={i === 7 || undefined} aria-hidden>
            <span className={css.dayCol} style={{ ['--h' as string]: `${h}%` }}>
              {n > 0 && <em className="num">{n}</em>}
              <motion.i
                initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }}
                transition={{ delay: 0.06 + i * 0.025, duration: 0.42, ease: EASE }}
              />
            </span>
            <span className={css.dayName}>{i === 0 ? '오늘' : fmtWd(day)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** "오늘 8개, 내일 4개, 일주일 안에 3개 다시 나와요": the forecast as one sentence (결정 0017 §5) */
function dueSentence(counts: number[], next: number | null, now: number): string {
  const week = counts.slice(2, 8).reduce((a, n) => a + n, 0);
  const parts = [counts[0] ? `오늘 ${counts[0]}개` : '', counts[1] ? `내일 ${counts[1]}개` : '', week ? `일주일 안에 ${week}개` : ''].filter(Boolean);
  if (parts.length) return `${parts.join(', ')} 다시 나와요`;
  return next ? `다음 복습은 ${aheadLabel(next, now)}예요` : '2주 안에 다시 나올 짝은 없어요';
}

/** 무대: 앞으로 2주 막대. 머리에 '앞으로 2주'와 모두 몇 개 */
function Stage({ counts, today, total }: { counts: number[]; today: Date; total: number }) {
  return (
    <div className={`${sub.stage} ${css.stage}`}>
      <p className={sub.stageHead}>
        <b>앞으로 2주</b>
        <span>{total ? <>모두 <b className="num">{total}</b>개</> : '아직 없어요'}</span>
      </p>
      <Days counts={counts} today={today} />
    </div>
  );
}

/** the one way on: today's practice (the review is mixed into it), or the starting point first */
function Start({ onboarded, label }: { onboarded: boolean; label: string }) {
  return onboarded
    ? <Link to="/session/today" className={sub.go} viewTransition><Play size={18} weight="fill" aria-hidden />{label}</Link>
    : <Link to="/welcome" className={sub.go}>내 시작점 3분 만들기</Link>;
}

/** what was heard as what, with the right particles: "12.02에 ‘콩’을 ‘공’으로 들었어요" */
const missLine = (c: PairCard) => {
  const { answer, picked, at } = c.lastMiss;
  return `${fmtDot(new Date(at))}에 ‘${answer}’${josa(answer, '을', '를')} ‘${picked}’${ro(picked)} 들었어요`;
};

/** 오늘 다시 볼 짝 하나: 색 면에 짝을 크게, 그 아래 한 줄(언제 무엇으로 들었는지), 모서리에 짝 듣기 */
function PairTile({ c }: { c: PairCard }) {
  const [a, b] = c.pair;
  return (
    <li className={css.tile} style={{ ['--c' as string]: pairColor(c.pair) }}>
      <span className={css.tileBig}>
        <span aria-hidden>{a}<i>⇄</i>{b}</span>
        <span className="visually-hidden">{a} / {b}</span>
      </span>
      <span className={css.tileFoot}>
        <span className={css.tileLine}>{missLine(c)}<span className="visually-hidden">{`, 첫 시도에서 ${c.lapses}번 바꿔 들었어요`}</span></span>
        <PairPlay sounds={[a, b]} round />
      </span>
    </li>
  );
}

/** 일주일 안, 그 뒤: 한 줄씩(짝 + 같은 크기 설명, 오른쪽에 다시 나오는 날) */
function PairRow({ c }: { c: PairCard }) {
  return (
    <Row
      title={<span className={css.rowPair} style={{ ['--c' as string]: pairColor(c.pair) }}>{c.pair[0]} / {c.pair[1]}</span>}
      description={<>{missLine(c)}<span className="visually-hidden">{`, 첫 시도에서 ${c.lapses}번 바꿔 들었어요`}</span></>}
      value={<span className="num">{fmtDot(new Date(c.card.due))}</span>}
      inline
    />
  );
}

/** Inside 자세히 보기: the engine's view of one pair (interval track, stability, recall now). */
function DetailRow({ c, now }: { c: PairCard; now: number }) {
  const learning = c.card.state !== State.Review;
  const R = Math.round(retrievability(c.card, now) * 100);
  const stab = learning || c.card.stability === null ? '익히는 중' : c.card.stability < 1 ? '1일 미만' : `${Math.round(c.card.stability)}일`;
  return (
    <li className={css.detailRow}>
      <b className={css.detailPair}>{c.pair[0]} / {c.pair[1]}</b>
      <IntervalTrack lastReview={c.card.lastReview} lastMiss={c.lastMiss.at} due={c.card.due} now={now} color={pairColor(c.pair)} />
      <small className={css.detailNums}>안정도 {stab}, 지금 기억 {R}%</small>
    </li>
  );
}

/** 날짜를 고르는 까닭: 한 줄과 기억 곡선. 짝이 없을 때는 오른쪽 칸에 펼쳐 두고, 있을 때는 '자세히 보기' 안에 접는다. */
function Why({ meanR }: { meanR: number | null }) {
  return (
    <div className={css.why}>
      <p className={css.whyLine}>기억이 <b>90%</b>까지 내려오는 날 다시 들려줘요. 맞힐수록 간격이 길어져요.{meanR !== null && <> 지금 짝들의 평균 기억은 <b>{meanR}%</b>예요.</>}</p>
      <RecallCurves />
    </div>
  );
}

/** 자세히 보기: why these dates. The curve, stability and recall now stay folded (결정 0017 §5). */
function Details({ cards, now, meanR }: { cards: PairCard[]; now: number; meanR: number | null }) {
  const span = TRACK_TO - TRACK_FROM;
  return (
    <details className={css.details}>
      <summary className={css.summary}>
        <span>왜 이 날짜인지 자세히 보기</span>
        <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
      </summary>
      <div className={css.detailBody}>
        <Why meanR={meanR} />
        {cards.length > 0 && (
          <div className={css.tracks}>
            <div className={css.trackHead} aria-hidden>
              <span className={css.legend}>
                <span><i data-k="again" />바꿔 들음</span><span><i data-k="rev" />마지막 복습</span><span><i data-k="due" />다음 복습</span>
              </span>
              <span className={css.trackScale}>
                <span style={{ left: '0%' }}>4주 전</span>
                <span style={{ left: `${(-TRACK_FROM / span) * 100}%` }} data-today>오늘</span>
                <span style={{ left: '100%' }}>4주 뒤</span>
              </span>
            </div>
            <ol className={css.detailRows}>{cards.map((c) => <DetailRow key={c.key} c={c} now={now} />)}</ol>
          </div>
        )}
      </div>
    </details>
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
    const first = todayPlan(profile, [], now);
    const recalled = cards.filter((c) => c.card.stability !== null);
    const meanR = recalled.length ? Math.round((recalled.reduce((a, c) => a + retrievability(c.card, now), 0) / recalled.length) * 100) : null;
    const later = cards.filter((c) => c.card.due > now);
    const groups = [
      { id: 'today', title: '오늘', cards: cards.filter((c) => c.card.due < tomorrow) },
      { id: 'week', title: '일주일 안', cards: cards.filter((c) => { const n = daysBetween(today, new Date(c.card.due)); return n > 0 && n <= 7; }) },
      { id: 'later', title: '그 뒤', cards: cards.filter((c) => daysBetween(today, new Date(c.card.due)) > 7) },
    ].filter((g) => g.cards.length);
    return { now, today, cards, counts, due, plan, first, meanR, next: later.length ? later[0]!.card.due : null, groups };
  }, [sessions, profile]);

  const empty = d.cards.length === 0;
  const todayCards = d.groups.find((g) => g.id === 'today')?.cards ?? [];
  const laterGroups = d.groups.filter((g) => g.id !== 'today');

  return (
    <div className={sub.page}>
      <div className={sub.wide}>
        <SubHead back={{ to: '/practice', label: '학습' }} title="복습" lead="헷갈린 짝을 잊어 갈 때쯤 다시 들려줘요." />
        <div className={sub.split}>
          {/* 왼쪽: 앞으로 2주 무대 → 결과 한 문장 → 오늘 연습에 섞이는 만큼 → 시작 단추 하나 */}
          <motion.section className={sub.leadCol} aria-labelledby="due-h" {...enter(1, reduce)}>
            <Stage counts={d.counts} today={d.today} total={d.cards.length} />
            {empty ? (
              <>
                <h2 id="due-h" className={sub.big}>아직 복습할 짝이 없어요</h2>
                <p className={sub.say}>‘사’를 ‘자’로 바꿔 들으면 그 짝이 복습 카드가 되고, 잊어 갈 때쯤 오늘 연습에 섞여 나와요.</p>
                <Start onboarded={profile.onboarded} label={d.first.listening ? `첫 연습 ${d.first.minutes}분 시작` : `듣기 연습 ${d.first.minutes}분 해 보기`} />
              </>
            ) : (
              <>
                <h2 id="due-h" className={sub.big}>{dueSentence(d.counts, d.next, d.now)}</h2>
                <p className={sub.say}>
                  {d.due.length
                    ? <>오늘 연습 <b className="num">{d.plan.items}</b>문항 중 <b className="num">{d.plan.counts.review}</b>문항으로 섞여 나와요. 남은 짝은 다음 연습으로 넘어가요.</>
                    : <>오늘 복습할 짝은 없어요. 오늘 연습은 새 소리로 채워요.</>}
                </p>
                <Start onboarded={profile.onboarded} label={`오늘 연습 ${d.plan.minutes}분 시작`} />
              </>
            )}
          </motion.section>

          {/* 오른쪽: 오늘 다시 볼 짝(크게) → 일주일 안, 그 뒤(한 줄씩) → 왜 이 날짜인지 */}
          <div className={sub.sideCol}>
            {empty ? (
              <motion.section aria-labelledby="how-h" {...enter(2, reduce)}>
                <div className={sub.sideHead}><h2 id="how-h">잊어 갈 때쯤 다시</h2></div>
                <Why meanR={null} />
              </motion.section>
            ) : (
              <>
                {todayCards.length > 0 && (
                  <motion.section aria-labelledby="today-h" {...enter(2, reduce)}>
                    <div className={sub.sideHead}>
                      <h2 id="today-h">오늘 다시 볼 짝</h2>
                      <span><span className="num">{todayCards.length}</span>개</span>
                    </div>
                    <ul className={css.tiles}>{todayCards.map((c) => <PairTile key={c.key} c={c} />)}</ul>
                  </motion.section>
                )}
                {laterGroups.length > 0 && (
                  <motion.section aria-labelledby="list-h" {...enter(3, reduce)}>
                    <div className={sub.sideHead}>
                      <h2 id="list-h">{todayCards.length ? '다음에 다시 들을 짝' : '다시 들을 짝'}</h2>
                      <span><span className="num">{laterGroups.reduce((n, g) => n + g.cards.length, 0)}</span>개</span>
                    </div>
                    {laterGroups.map((g) => (
                      <div key={g.id} className={css.group}>
                        <h3 className={css.groupH}>{g.title} <span className="num">{g.cards.length}개</span></h3>
                        <Rows framed={false} label={`${g.title} 다시 나올 짝`}>{g.cards.map((c) => <PairRow key={c.key} c={c} />)}</Rows>
                      </div>
                    ))}
                  </motion.section>
                )}
                <Details cards={d.cards} now={d.now} meanR={d.meanR} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
