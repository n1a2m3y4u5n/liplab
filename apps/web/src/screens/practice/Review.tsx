import { useMemo } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretDown } from '@phosphor-icons/react';
import { State, retrievability, type Card } from '@liplab/engine';
import { enter, useCalm } from '../../components/ui/useCalm';
import { IntervalTrack, TRACK_FROM, TRACK_TO } from '../../components/charts/Review';
import { BAND_VAR, EASE, useWidth } from '../../components/charts/useWidth';
import { PairPlay } from '../../components/practice/PairPlay';
import { SubHead } from '../../components/practice/SubHead';
import { Row, Rows } from '../../components/ui/Row';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { addDays, aheadLabel, daysBetween, fmtDay, fmtWd, startOfDay } from '../../lib/dates';
import { josa, ro } from '../../lib/josa';
import { todayPlan } from '../../session/plan';
import { reviewCards, type PairCard } from '../../session/review';
import { dueLips, lipForecast, lipShown, useLipReview, type LipReviewFrom, type LipReviewItem } from '../../state/lipsReview';
import { contrastPoint, usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { jamoId } from '../../state/records';
import sub from '../../components/practice/sub.module.css';
import css from './Review.module.css';

const DAY = 86_400_000;
/** 예보 막대는 7일(14칸 중 11칸이 바닥 점이었다, 디자이너 채점 2026-12-09): 칸이 넓어지고 듣기·입을 함께 센다 */
const FORECAST = 7;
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
 * 앞으로 7일, 날마다 다시 나올 것의 수를 막대 하나씩(0 = 바닥 점). 막대는 들을 짝(보라) 위에 입으로 볼 것(복숭아)을
 * 쌓는다. 무대가 키를 채우고, 막대 위에 그날의 수를 적는다. 읽기 도구에는 목록 이름으로 날짜별 수를 한 번에 읽어 준다.
 */
function Days({ counts, lips, today }: { counts: number[]; lips: number[]; today: Date }) {
  const reduce = useCalm();
  const total = counts.map((n, i) => n + (lips[i] ?? 0));
  const scale = Math.max(4, ...total);
  const said = total.map((n, i) => (n ? `${i === 0 ? '오늘' : i === 1 ? '내일' : `${i}일 뒤`} ${n}개${lips[i] ? `(입으로 볼 것 ${lips[i]}개)` : ''}` : null)).filter(Boolean);
  return (
    <ol className={css.days} aria-label={`앞으로 ${counts.length}일 다시 나올 것: ${said.length ? said.join(', ') : '없음'}`}>
      {total.map((n, i) => {
        const day = addDays(today, i);
        // 맨 위 22%는 수 자리로 비워 둔다. 입으로 볼 것은 막대 위쪽 몫
        const h = n ? Math.max(8, (n / scale) * 78) : 0;
        const lip = n ? Math.round(((lips[i] ?? 0) / n) * 100) : 0;
        return (
          <li key={i} data-today={i === 0 || undefined} data-empty={n === 0 || undefined} aria-hidden>
            <span className={css.dayCol} style={{ ['--h' as string]: `${h}%`, ['--lip' as string]: `${lip}%` }}>
              {n > 0 && <em className="num">{n}</em>}
              <motion.i
                initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }}
                transition={{ delay: 0.06 + i * 0.03, duration: 0.42, ease: EASE }}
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
  const week = counts.slice(2, 7).reduce((a, n) => a + n, 0);
  const parts = [counts[0] ? `오늘 ${counts[0]}개` : '', counts[1] ? `내일 ${counts[1]}개` : '', week ? `일주일 안에 ${week}개` : ''].filter(Boolean);
  if (parts.length) return `${parts.join(', ')} 다시 나와요`;
  return next ? `다음 복습은 ${aheadLabel(next, now)}예요` : '일주일 안에 다시 나올 것은 없어요';
}

/** 무대: 앞으로 7일 막대. 머리에 '앞으로 7일'과 모두 몇 개, 입으로 볼 것이 있으면 두 색의 이름 */
function Stage({ counts, lips, today, total }: { counts: number[]; lips: number[]; today: Date; total: number }) {
  const anyLips = lips.some(Boolean);
  return (
    <div className={`${sub.stage} ${css.stage}`} data-key={anyLips || undefined}>
      <p className={sub.stageHead}>
        <b>앞으로 7일</b>
        <span>{total ? <>모두 <b className="num">{total}</b>개</> : '아직 없어요'}</span>
      </p>
      <Days counts={counts} lips={lips} today={today} />
      {anyLips && (
        <p className={css.stageKey} aria-hidden>
          <span><i data-k="listen" />들을 짝</span>
          <span><i data-k="lips" />입으로 볼 것</span>
        </p>
      )}
    </div>
  );
}

/** the one way on: today's practice (the review is mixed into it), or the starting point first. '〈수업 이름〉 시작 →'(오늘·학습과 같은 꼴) */
function Start({ onboarded, label }: { onboarded: boolean; label: string }) {
  return onboarded
    ? <Link to="/session/today" className={sub.go} viewTransition>{label}<ArrowRight size={20} weight="bold" aria-hidden /></Link>
    : <Link to="/welcome" className={sub.go}>내 시작점 3분 만들기<ArrowRight size={20} weight="bold" aria-hidden /></Link>;
}

/** 언제 헷갈렸는지 한 마디: '오늘 헷갈림', '어제 헷갈림', '3일 전 헷갈림'(날짜만 남아 뜻을 몰랐다, UX 리서처 채점 2026-12-09) */
function missedAgo(at: number, now: number, word = '헷갈림'): string {
  const n = daysBetween(startOfDay(at), startOfDay(now));
  return n <= 0 ? `오늘 ${word}` : n === 1 ? `어제 ${word}` : n < 14 ? `${n}일 전 ${word}` : `${fmtDay(new Date(at))}에 ${word}`;
}

/** what was heard as what, with the right particles: "12월 2일에 ‘콩’을 ‘공’으로 들었어요" (읽기 프로그램용. 눈에는 큰 짝과 날짜 칩) */
const missLine = (c: PairCard) => {
  const { answer, picked, at } = c.lastMiss;
  return `${fmtDay(new Date(at))}에 ‘${answer}’${josa(answer, '을', '를')} ‘${picked}’${ro(picked)} 들었어요, 처음 들었을 때 ${c.lapses}번 바꿔 들었어요`;
};

/**
 * 오늘 다시 볼 짝 하나: 색 면에 짝을 크게(밑줄 = 짝을 가르는 소리의 높낮이 색), 아래에 날짜 칩과 짝 듣기.
 * 무엇을 무엇으로 들었는지는 큰 짝이 말하므로 회색 설명 줄은 두지 않는다(전문가 2차 채점 2026-12-09).
 */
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

/** 일주일 안, 그 뒤: 한 줄씩(짝 이름 + 오른쪽에 다시 나오는 날) */
function PairRow({ c }: { c: PairCard }) {
  return (
    <Row
      title={<><span className={css.rowPair} style={{ ['--c' as string]: pairColor(c.pair) }}>{c.pair[0]} / {c.pair[1]}</span><span className="visually-hidden">, {missLine(c)}</span></>}
      value={`${fmtDay(new Date(c.card.due))}에 다시`}
      inline
    />
  );
}

/** 입으로 볼 것의 나중 줄: '입' 꼬리표 + 말(또는 짝) + 다시 나오는 날 */
function LipRow({ x }: { x: LipReviewItem }) {
  return (
    <Row
      title={<><span className={css.lipTag}>입</span><span className={css.rowLip}>{x.vs ? `${x.say} / ${x.vs}` : lipShown(x)}</span><span className="visually-hidden">, 입으로 볼 것, {FROM[x.from]}</span></>}
      value={`${fmtDay(new Date(x.due))}에 다시`}
      inline
    />
  );
}

type LaterGroup = { id: string; title: string; cards: PairCard[]; lips: LipReviewItem[] };

/** 다시 나올 것(일주일 안, 그 뒤): 왼쪽 시작 단추 아래에서 두 칸의 끝선을 맞춘다 */
function Later({ groups, titled, lead }: { groups: LaterGroup[]; titled: string; lead: boolean }) {
  if (!groups.length) return null;
  // 넓이에 따라 칸을 옮겨 다시 붙으므로 따로 등장 움직임을 두지 않는다(옮길 때 깜박이지 않게)
  return (
    <section className={css.later} data-lead={lead || undefined} aria-labelledby="list-h">
      <div className={sub.sideHead}>
        <h2 id="list-h">{titled}</h2>
        <span><span className="num">{groups.reduce((n, g) => n + g.cards.length + g.lips.length, 0)}</span>개</span>
      </div>
      {groups.map((g) => (
        <div key={g.id} className={css.group}>
          <h3 className={css.groupH}>{g.title} <span className="num">{g.cards.length + g.lips.length}개</span></h3>
          <Rows framed={false} label={`${g.title} 다시 나올 것`}>
            {/* 들을 짝과 입으로 볼 것을 다시 나오는 날 차례로 섞는다 */}
            {[
              ...g.cards.map((c) => ({ at: c.card.due, el: <PairRow key={c.key} c={c} /> })),
              ...g.lips.map((x) => ({ at: x.due, el: <LipRow key={x.id} x={x} /> })),
            ].sort((p, q) => p.at - q.at).map((r) => r.el)}
          </Rows>
        </div>
      ))}
    </section>
  );
}

/* ── 입으로 볼 것(독화 짝, 병원·은행에서 놓친 말, 맞혀 보기에서 놓친 말): 1·3·7일 ─────── */

const FROM: Record<LipReviewFrom, string> = { lips: '독화', hospital: '병원', bank: '은행', meeting: '회의', phone: '전화', say: '맞혀 보기' };

/** 맞혀 보기로 여는 주소: 짝이면 그 둘 중에서 고른다 */
const guessHref = (x: LipReviewItem) => `/practice/lips/say?${new URLSearchParams(x.vs ? { guess: x.say, or: x.vs } : { guess: x.say })}`;

/**
 * 오늘 입으로 볼 것(학습과학 검토 2026-12-09, learning 2): 색 면 줄에 말(짝은 ⇄)을 크게, 아래에 어디서 언제 놓쳤는지 칩.
 * 줄을 누르면 글자를 가린 채 얼굴이 말하고 보기 중에서 고른다(아무 말 입모양의 맞혀 보기). 입만 보고 맞히면 3일, 7일 뒤로 간다.
 */
function LipsDue({ items, now }: { items: LipReviewItem[]; now: number }) {
  return (
    <section aria-labelledby="lips-h">
      <div className={sub.sideHead}>
        <h2 id="lips-h">입으로 볼 것</h2>
        <span><span className="num">{items.length}</span>개</span>
      </div>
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
                  <span className={css.lipGo}>맞혀 보기<ArrowRight size={18} weight="bold" aria-hidden /></span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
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
function Details({ cards, now, meanR, lips }: { cards: PairCard[]; now: number; meanR: number | null; lips: boolean }) {
  const span = TRACK_TO - TRACK_FROM;
  return (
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
  );
}

export function Review() {
  const reduce = useCalm();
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
  // 두 칸(넓은 틀 860 이상)일 때만 다시 들을 짝을 왼쪽 시작 단추 아래로. 한 칸이면 오늘 짝 다음(읽는 차례 그대로)
  const [wideRef, wideW] = useWidth<HTMLDivElement>(0, 0);
  const two = wideW >= 860;
  const anyLipsLater = laterGroups.some((g) => g.lips.length);
  const nowAny = todayCards.length + d.lipsDue.length > 0;
  const later = <Later groups={laterGroups} lead={two} titled={anyLipsLater ? (nowAny ? '다음에 다시 나올 것' : '다시 나올 것') : todayCards.length ? '다음에 다시 들을 짝' : '다시 들을 짝'} />;

  return (
    <div className={sub.page}>
      <div ref={wideRef} className={sub.wide}>
        <SubHead back={{ to: '/practice', label: '학습' }} title="복습" lead="헷갈린 짝과 놓친 입모양을 잊어 갈 때쯤 다시 꺼내요." />
        <div className={sub.split}>
          {/* 왼쪽: 앞으로 7일 무대 → 결과 한 문장 → 오늘 연습에 섞이는 만큼 → 시작 단추 하나 */}
          <motion.section className={sub.leadCol} aria-labelledby="due-h" {...enter(1, reduce)}>
            <Stage counts={d.counts} lips={d.lips} today={d.today} total={d.cards.length + d.lipsTotal} />
            {empty ? (
              <>
                <h2 id="due-h" className={sub.big}>아직 복습할 짝이 없어요</h2>
                <p className={sub.say}>바꿔 들은 짝과 놓친 입모양이 여기에 모여요</p>
                <Start onboarded={profile.onboarded} label={`${d.first.step.title} 시작`} />
              </>
            ) : (
              <>
                <h2 id="due-h" className={sub.big}>{dueSentence(d.sum, d.next, d.now)}</h2>
                <p className={sub.say}>
                  {d.due.length
                    ? <>오늘 연습 <b className="num">{d.plan.items}</b>문제 중 <b className="num">{d.plan.counts.review}</b>문제로 섞여요</>
                    : d.lipsDue.length ? <>입으로 볼 것은 눌러서 바로 맞혀 봐요</> : <>오늘은 새 소리로 연습해요</>}
                </p>
                <Start onboarded={profile.onboarded} label={`${d.plan.step.title} 시작`} />
              </>
            )}
            {/* PC: 다시 들을 짝을 시작 단추 아래에(빈자리 없이, 두 칸 끝선을 맞춘다). 휴대폰은 오른쪽 칸 차례(오늘 짝 다음) */}
            {!empty && two && later}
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
                      <h2 id="today-h">오늘 다시 들을 짝</h2>
                      <span><span className="num">{todayCards.length}</span>개</span>
                    </div>
                    <ul className={css.tiles}>{todayCards.map((c) => <PairTile key={c.key} c={c} now={d.now} />)}</ul>
                  </motion.section>
                )}
                {d.lipsDue.length > 0 && (
                  <motion.div {...enter(3, reduce)}>
                    <LipsDue items={d.lipsDue} now={d.now} />
                  </motion.div>
                )}
                {!two && later}
                <Details cards={d.cards} now={d.now} meanR={d.meanR} lips={d.lipsTotal > 0} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
