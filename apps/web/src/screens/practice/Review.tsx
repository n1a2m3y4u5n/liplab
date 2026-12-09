import { useMemo } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretDown } from '@phosphor-icons/react';
import { State, retrievability, type Card } from '@liplab/engine';
import { IntervalTrack, TRACK_FROM, TRACK_TO } from '../../components/charts/Review';
import { BAND_VAR, EASE, useWidth } from '../../components/charts/useWidth';
import { PairPlay } from '../../components/practice/PairPlay';
import { Badge } from '../../components/ui/Badge';
import { ButtonLink } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
import { Row, Rows } from '../../components/ui/Row';
import { SheetHead } from '../../components/ui/SheetHead';
import { useCalm } from '../../components/ui/useCalm';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { addDays, aheadLabel, daysBetween, fmtDay, fmtWd, startOfDay } from '../../lib/dates';
import { josa, ro } from '../../lib/josa';
import { todayPlan } from '../../session/plan';
import { reviewCards, type PairCard } from '../../session/review';
import { dueLips, lipForecast, lipShown, useLipReview, type LipReviewFrom, type LipReviewItem } from '../../state/lipsReview';
import { contrastPoint, usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { jamoId } from '../../state/records';
import css from './Review.module.css';

const DAY = 86_400_000;
const FORECAST = 7;
const HZ = new Map(PHONEMES.map((p) => [p.id, p.hz]));
const STABILITIES = [2, 7, 21];

function pairColor([a, b]: [string, string]): string {
  const cp = contrastPoint(a, [a, b]);
  const id = cp && cp.pos !== '음절 수' ? jamoId(cp.jamo) : null;
  const hz = id ? HZ.get(id) : undefined;
  return hz ? BAND_VAR[bandOf(hz)] : 'var(--ink-2)';
}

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
            <motion.path
              d={path(s)}
              className={css.curve}
              data-i={i}
              initial={reduce ? false : { pathLength: 0 }}
              whileInView={{ pathLength: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: i * 0.1, ease: EASE }}
            />
            <circle cx={x(s)} cy={y(0.9)} r="3.5" className={css.hit} data-i={i} />
            <text x={x(s)} y={y(0.9) + 16} textAnchor="middle" className={css.curveLabel}>{s}일</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function Days({ counts, lips, today }: { counts: number[]; lips: number[]; today: Date }) {
  const reduce = useCalm();
  const total = counts.map((n, i) => n + (lips[i] ?? 0));
  const scale = Math.max(4, ...total);
  const said = total.map((n, i) => (n ? `${i === 0 ? '오늘' : i === 1 ? '내일' : `${i}일 뒤`} ${n}개${lips[i] ? `(입으로 볼 것 ${lips[i]}개)` : ''}` : null)).filter(Boolean);
  return (
    <ol className={css.days} aria-label={`앞으로 ${counts.length}일 다시 나올 것: ${said.length ? said.join(', ') : '없음'}`}>
      {total.map((n, i) => {
        const day = addDays(today, i);
        const h = n ? Math.max(10, (n / scale) * 76) : 0;
        const lip = n ? Math.round(((lips[i] ?? 0) / n) * 100) : 0;
        return (
          <li key={i} data-today={i === 0 || undefined} data-empty={n === 0 || undefined} aria-hidden>
            <span className={css.dayCol} style={{ ['--h' as string]: `${h}%`, ['--lip' as string]: `${lip}%` }}>
              {n > 0 && <em className="num">{n}</em>}
              <motion.i
                initial={reduce ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ delay: 0.04 + i * 0.03, duration: 0.36, ease: EASE }}
              />
            </span>
            <span className={css.dayName}>{i === 0 ? '오늘' : fmtWd(day)}</span>
          </li>
        );
      })}
    </ol>
  );
}

function dueSentence(counts: number[], next: number | null, now: number): string {
  const week = counts.slice(2, 7).reduce((a, n) => a + n, 0);
  const parts = [counts[0] ? `오늘 ${counts[0]}개` : '', counts[1] ? `내일 ${counts[1]}개` : '', week ? `일주일 안에 ${week}개` : ''].filter(Boolean);
  if (parts.length) return `${parts.join(', ')} 다시 나와요`;
  return next ? `다음 복습은 ${aheadLabel(next, now)}예요` : '일주일 안에 다시 나올 것은 없어요';
}

function missedAgo(at: number, now: number, word = '헷갈림'): string {
  const n = daysBetween(startOfDay(at), startOfDay(now));
  return n <= 0 ? `오늘 ${word}` : n === 1 ? `어제 ${word}` : n < 14 ? `${n}일 전 ${word}` : `${fmtDay(new Date(at))}에 ${word}`;
}

const missLine = (c: PairCard) => {
  const { answer, picked, at } = c.lastMiss;
  return `${fmtDay(new Date(at))}에 ‘${answer}’${josa(answer, '을', '를')} ‘${picked}’${ro(picked)} 들었어요, 처음 들었을 때 ${c.lapses}번 바꿔 들었어요`;
};

function PairTile({ c, now }: { c: PairCard; now: number }) {
  const [a, b] = c.pair;
  return (
    <li className={css.tile} style={{ ['--c' as string]: pairColor(c.pair) }}>
      <span className={css.tileBig}>
        <span aria-hidden>{a}<i>⇄</i>{b}</span>
        <span className="visually-hidden">{a} / {b}, {missLine(c)}</span>
      </span>
      <span className={css.tileFoot}>
        <span className={css.tileDate} aria-hidden>{missedAgo(c.lastMiss.at, now)}</span>
        <PairPlay sounds={[a, b]} round />
      </span>
    </li>
  );
}

function PairRow({ c }: { c: PairCard }) {
  return (
    <Row
      title={<><span className={css.rowPair} style={{ ['--c' as string]: pairColor(c.pair) }}>{c.pair[0]} / {c.pair[1]}</span><span className="visually-hidden">, {missLine(c)}</span></>}
      value={`${fmtDay(new Date(c.card.due))}에 다시`}
      inline
    />
  );
}

const FROM: Record<LipReviewFrom, string> = { lips: '독화', hospital: '병원', bank: '은행', meeting: '회의', phone: '전화', say: '맞혀 보기' };
const guessHref = (x: LipReviewItem) => `/practice/lips/say?${new URLSearchParams(x.vs ? { guess: x.say, or: x.vs } : { guess: x.say })}`;

function LipRow({ x }: { x: LipReviewItem }) {
  return (
    <Row
      title={<><Badge tone="accent" className={css.lipTag}>입</Badge><span className={css.rowLip}>{x.vs ? `${x.say} / ${x.vs}` : lipShown(x)}</span><span className="visually-hidden">, 입으로 볼 것, {FROM[x.from]}</span></>}
      value={`${fmtDay(new Date(x.due))}에 다시`}
      inline
    />
  );
}

type LaterGroup = { id: string; title: string; cards: PairCard[]; lips: LipReviewItem[] };

function Later({ groups, titled }: { groups: LaterGroup[]; titled: string }) {
  if (!groups.length) return null;
  const totalCount = groups.reduce((n, g) => n + g.cards.length + g.lips.length, 0);
  return (
    <Panel title={titled} titleId="list-h" meta={<><span className="num">{totalCount}</span>개</>} flush>
      <div className={css.laterBody}>
        {groups.map((g) => (
          <div key={g.id} className={css.group}>
            <h3 className={css.groupH}>{g.title} <span className="num">{g.cards.length + g.lips.length}개</span></h3>
            <div className={css.groupRows}>
              <Rows framed={false} label={`${g.title} 다시 나올 것`}>
                {[
                  ...g.cards.map((c) => ({ at: c.card.due, el: <PairRow key={c.key} c={c} /> })),
                  ...g.lips.map((x) => ({ at: x.due, el: <LipRow key={x.id} x={x} /> })),
                ].sort((p, q) => p.at - q.at).map((r) => r.el)}
              </Rows>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function LipsDue({ items, now }: { items: LipReviewItem[]; now: number }) {
  return (
    <Panel title="입으로 볼 것" titleId="lips-h" meta={<><span className="num">{items.length}</span>개</>}>
      <ul className={css.lips}>
        {items.map((x) => {
          const text = x.vs ? `${x.say}${x.vs}` : lipShown(x);
          return (
            <li key={x.id}>
              <Link to={guessHref(x)} className={css.lip} viewTransition>
                <span className={css.lipBig} data-long={text.length > 6 || undefined}>
                  {x.vs ? <>{x.say}<i aria-hidden>⇄</i><span className="visually-hidden"> / </span>{x.vs}</> : lipShown(x)}
                </span>
                <span className={css.lipFoot}>
                  <span className={css.tileDate}>{FROM[x.from]} · {missedAgo(x.lastMiss, now, '놓침')}</span>
                  <span className={css.lipGo}>맞혀 보기<ArrowRight size={16} weight="bold" aria-hidden /></span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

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

function Why({ meanR }: { meanR: number | null }) {
  return (
    <div className={css.why}>
      <p className={css.whyLine}>기억이 <b>90%</b>까지 내려오는 날 다시 들려줘요. 맞힐수록 간격이 길어져요.{meanR !== null && <> 지금 짝들의 평균 기억은 <b>{meanR}%</b>예요.</>}</p>
      <RecallCurves />
    </div>
  );
}

function Details({ cards, now, meanR, lips }: { cards: PairCard[]; now: number; meanR: number | null; lips: boolean }) {
  const span = TRACK_TO - TRACK_FROM;
  return (
    <Panel flush>
      <details className={css.details}>
        <summary className={css.summary}>
          <span>왜 이 날짜인지 자세히 보기</span>
          <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
        </summary>
        <div className={css.detailBody}>
          <Why meanR={meanR} />
          {lips && <p className={css.whyLine}>입으로 볼 것은 <b>1일, 3일, 7일</b> 뒤에 다시 나와요. 소리 없이 입만 보고 맞혀야 다음 날짜로 가고, 놓치면 1일부터 다시 시작해요.</p>}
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
    </Panel>
  );
}

export function Review() {
  const sessions = usePractice((s) => s.sessions);
  const profile = useProfile((p) => p);
  const lipItems = useLipReview();
  const d = useMemo(() => {
    const now = Date.now();
    const cards = reviewCards(sessions).sort((a, b) => a.card.due - b.card.due);
    const today = startOfDay(now);
    const tomorrow = addDays(today, 1).getTime();
    const counts = Array.from({ length: FORECAST }, (_, i) =>
      cards.filter((c) => (i === 0 ? c.card.due < tomorrow : daysBetween(today, new Date(c.card.due)) === i)).length);
    const lips = lipForecast(lipItems, now, FORECAST);
    const lipsDue = dueLips(lipItems, now);
    const lipsLater = lipItems.filter((x) => x.due > now).sort((a, b) => a.due - b.due);
    const due = cards.filter((c) => c.card.due <= now);
    const plan = todayPlan(profile, sessions, now);
    const first = todayPlan(profile, [], now);
    const recalled = cards.filter((c) => c.card.stability !== null);
    const meanR = recalled.length ? Math.round((recalled.reduce((a, c) => a + retrievability(c.card, now), 0) / recalled.length) * 100) : null;
    const later = cards.filter((c) => c.card.due > now);
    const inWeek = (t: number) => { const n = daysBetween(today, new Date(t)); return n > 0 && n <= 7; };
    const groups: LaterGroup[] = [
      { id: 'today', title: '오늘', cards: cards.filter((c) => c.card.due < tomorrow), lips: [] as LipReviewItem[] },
      { id: 'week', title: '일주일 안', cards: cards.filter((c) => inWeek(c.card.due)), lips: lipsLater.filter((x) => inWeek(x.due)) },
      { id: 'later', title: '그 뒤', cards: cards.filter((c) => daysBetween(today, new Date(c.card.due)) > 7), lips: lipsLater.filter((x) => daysBetween(today, new Date(x.due)) > 7) },
    ].filter((g) => g.cards.length + g.lips.length);
    const nextAll = [later[0]?.card.due, lipsLater[0]?.due].filter((x): x is number => x !== undefined);
    const sum = counts.map((n, i) => n + lips[i]!);
    return { now, today, cards, counts, lips, sum, lipsDue, lipsTotal: lipItems.length, due, plan, first, meanR, next: nextAll.length ? Math.min(...nextAll) : null, groups };
  }, [sessions, profile, lipItems]);

  const empty = d.cards.length === 0 && d.lipsTotal === 0;
  const todayCards = d.groups.find((g) => g.id === 'today')?.cards ?? [];
  const laterGroups = d.groups.filter((g) => g.id !== 'today');
  const [wideRef, wideW] = useWidth<HTMLDivElement>(0, 0);
  const two = wideW >= 960;
  const anyLipsLater = laterGroups.some((g) => g.lips.length);
  const nowAny = todayCards.length + d.lipsDue.length > 0;
  const later = (
    <Later
      groups={laterGroups}
      titled={anyLipsLater ? (nowAny ? '다음에 다시 나올 것' : '다시 나올 것') : todayCards.length ? '다음에 다시 들을 짝' : '다시 들을 짝'}
    />
  );

  const anyLips = d.lips.some(Boolean);
  const totalCount = d.cards.length + d.lipsTotal;
  const ctaLabel = empty ? `${d.first.step.title} 시작` : `${d.plan.step.title} 시작`;

  return (
    <div ref={wideRef} className={css.page}>
      <SheetHead
        back={{ to: '/practice', label: '훈련' }}
        title="복습"
        summary="헷갈린 짝과 놓친 입모양을 잊어 갈 때쯤 다시 꺼내요."
        actions={
          <ButtonLink
            to={profile.onboarded ? '/session/today' : '/welcome'}
            variant="primary"
            size="lg"
            iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
            viewTransition
          >
            {profile.onboarded ? ctaLabel : '내 시작점 3분 만들기'}
          </ButtonLink>
        }
      />

      <div className={css.split}>
        <div className={css.leadCol}>
          <Panel
            tone="raised"
            title="앞으로 7일"
            titleId="due-h"
            meta={totalCount ? <>모두 <span className="num">{totalCount}</span>개</> : '아직 없어요'}
          >
            <div className={css.stageBody}>
              <div className={css.chartBox}>
                <Days counts={d.counts} lips={d.lips} today={d.today} />
                {anyLips && (
                  <p className={css.stageKey} aria-hidden>
                    <span><i data-k="listen" />들을 짝</span>
                    <span><i data-k="lips" />입으로 볼 것</span>
                  </p>
                )}
              </div>

              <div className={css.dueText}>
                {empty ? (
                  <>
                    <h2 className={css.dueHeadline}>아직 복습할 짝이 없어요</h2>
                    <p className={css.dueSub}>바꿔 들은 짝과 놓친 입모양이 여기에 모여요</p>
                  </>
                ) : (
                  <>
                    <h2 className={css.dueHeadline}>{dueSentence(d.sum, d.next, d.now)}</h2>
                    <p className={css.dueSub}>
                      {d.due.length
                        ? <>오늘 연습 <b className="num">{d.plan.items}</b>문제 중 <b className="num">{d.plan.counts.review}</b>문제로 섞여요</>
                        : d.lipsDue.length ? <>입으로 볼 것은 눌러서 바로 맞혀 봐요</> : <>오늘은 새 소리로 연습해요</>}
                    </p>
                  </>
                )}
              </div>
            </div>
          </Panel>

          {!empty && two && later}
        </div>

        <div className={css.sideCol}>
          {empty ? (
            <Panel title="잊어 갈 때쯤 다시" titleId="how-h">
              <Why meanR={null} />
            </Panel>
          ) : (
            <>
              {todayCards.length > 0 && (
                <Panel title="오늘 다시 들을 짝" titleId="today-h" meta={<><span className="num">{todayCards.length}</span>개</>}>
                  <ul className={css.tiles}>{todayCards.map((c) => <PairTile key={c.key} c={c} now={d.now} />)}</ul>
                </Panel>
              )}
              {d.lipsDue.length > 0 && <LipsDue items={d.lipsDue} now={d.now} />}
              {!two && later}
              <Details cards={d.cards} now={d.now} meanR={d.meanR} lips={d.lipsTotal > 0} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
