import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Info } from '@phosphor-icons/react';
import { useTogether } from '../../components/cards/useTogether';
import { PHONEMES } from '../../data/phonemes';
import { josa, ro } from '../../lib/josa';
import type { Plan } from '../../session/plan';
import { useAuth } from '../../state/auth';
import { homeworkFor, refreshHomework, showOnHome, useHomework } from '../../state/homework';
import { listeningOnly, phonemeMastery, usePractice, type SessionLog, type WeekDay } from '../../state/practice';
import { hearingLine, useProfile } from '../../state/profile';
import { SITUATIONS, dueInfo, lastFor, suggestedSituation, useRealLife } from '../../state/reallife';
import type { NextReview } from './data';
import css from './parts.module.css';

/**
 * 오늘 화면의 무대 밖 조각(예전 오늘 화면에서 옮김): 추천이 무엇에 맞췄는지, 이번 주, 선생님 숙제, 실생활 체크, 보는 도구.
 * 무대(Today.tsx)가 할 일 하나를 크게 보이고, 이 조각들은 그 아래(휴대폰)·옆(PC)에 조용히 선다.
 */

const WEEKLY_GOAL = 3; // 02-learning-design §5: three short days a week is enough
const HomeHomework = lazy(async () => ({ default: (await import('../HomeHomework')).HomeHomework }));

const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/** 첫 연습 뒤의 인사: 지금 어디쯤인지 사실만, 재촉 없이 */
export function hello(sessions: SessionLog[], first: boolean, met = false): string {
  if (first) return '처음 오셨네요';
  // 오늘 목표를 채운 날은 매듭부터(학습과학 3차 채점: '목표 채움' 옆에 '한 번 더 해요'는 끝없는 재촉으로 읽힌다)
  if (met) return '오늘 목표를 채웠어요';
  const heard = listeningOnly(sessions);
  if (!heard.length) return '오늘도 반가워요';
  const last = Math.max(...heard.map((s) => s.startedAt));
  const gap = Math.round((startOfDay(Date.now()) - startOfDay(last)) / 86_400_000);
  if (gap <= 0) return '오늘 한 번 더 해요';
  if (gap === 1) return '어제에 이어서 해요';
  return `${gap}일 만에 다시 이어서 해요`;
}

/* ── 이렇게 맞췄어요 ─────────────────────────────────── */

/** 청력도 한 줄(좋은 귀)을 타일 폭 그대로: 가로는 음높이(로그), 아래로 갈수록 안 들림. 강조한 음역은 보라 띠와 이름표.
 *  폭에 맞춰 늘어나도 선 굵기와 점 모양은 그대로(non-scaling-stroke, 길이 0 선 + 둥근 끝 = 점). */
function WideAudiogram({ line, band }: { line: { hz: number; db: number }[]; band: 'high' | 'low' | 'mid' }) {
  const x = (hz: number) => 4 + (Math.log2(hz / 250) / 5) * 92; // 250 Hz … 8 kHz → 4 … 96 (%)
  const y = (db: number) => 10 + (db / 80) * 80;
  const [a, b] = band === 'high' ? [2000, 8000] : band === 'low' ? [250, 750] : [750, 2000];
  const d = line.map((p, i) => `${i ? 'L' : 'M'}${x(p.hz).toFixed(1)} ${y(p.db).toFixed(1)}`).join('');
  return (
    <span className={css.audio} aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <rect x={x(a) - 3} y="0" width={x(b) - x(a) + 6} height="100" rx="0" className={css.audioBand} />
        <path d="M2 10H98" className={css.audioRef} />
        <path d={d} className={css.audioLine} />
        {line.map((p) => <path key={p.hz} d={`M${x(p.hz).toFixed(1)} ${y(p.db).toFixed(1)}h0`} className={css.audioDot} />)}
      </svg>
      <b className={css.audioTag} style={{ left: `${x(a) - 3}%` }}>{band === 'high' ? '높은 소리' : band === 'low' ? '낮은 소리' : '중간 소리'}</b>
    </span>
  );
}

/** 말소리와 잡음을 가로 막대 둘로: 말소리 보라, 잡음 회색(지금 크기), 점선은 맞히면 커지는 쪽. 오늘 화면에는 dB를 쓰지 않는다. */
function SnrBars({ db }: { db: number }) {
  const noise = Math.max(0.18, Math.min(0.9, 10 ** (-db / 40)));
  return (
    <span className={css.snr} aria-hidden>
      <span className={css.snrRow}><b>말소리</b><span className={css.track}><i style={{ width: '100%' }} /></span></span>
      <span className={css.snrRow}>
        <b>잡음</b>
        <span className={css.track}>
          <i data-n style={{ width: `${noise * 100}%` }} />
          <i data-grow style={{ left: `calc(${noise * 100}% + 4px)`, width: `calc(${(1 - noise) * 100}% - 4px)` }} />
        </span>
      </span>
    </span>
  );
}

/** 몇 번 바꿔 들었는지를 점으로(여덟 개까지) */
function Times({ n }: { n: number }) {
  return <span className={css.times} aria-hidden>{Array.from({ length: Math.min(8, n) }, (_, i) => <i key={i} />)}</span>;
}

/** 이름(타일 위 이름표), 그림 재료, 결정 한 줄(25자 안팎, ink). 굵은 이름 + 회색 문단은 쓰지 않는다(결정 0020 4번 덧붙임). */
type Reason = { key: string; tone: string; name: string; fig: ReactNode; line: ReactNode };

/** 청력도 짐작 문장(hearing/audibility hearingNote)에서 소리 글자와 음역 이름만: '입력한 청력도로 보면 ㅅ·ㅈ처럼 높은 소리가…' */
function hearingLineText(note: string): string {
  const m = /보면 (.+?)처럼 (?:(높은|낮은|중간) )?소리가/.exec(note);
  if (!m) return '들리기 어려운 소리를 먼저 넣었어요';
  return `${m[1]}처럼 ${m[2] ? `${m[2]} ` : ''}소리를 먼저 넣었어요`;
}

/**
 * 추천이 무엇에 맞췄는지(사장님 2026-12-09 "너무 뒤에서 알아서 돌아가면 너무 단순해보이는"): 계획이 뒤에서 내린 판단을
 * 실제 값의 그림 하나와 한 줄로. 지난 연습에서 찾은 것(또는 시작), 청력도 맞춤, 잡음 크기, 섞인 복습.
 * 계획의 이유 한 줄은 제목 아래에 이미 있으니, 여기서는 그림이 말을 더하는 것만(헷갈린 짝의 횟수, 청력도, 잡음, 복습).
 */
function listenReasons(plan: Plan, line: ReturnType<typeof hearingLine>, tomorrow: NextReview | null): Reason[] {
  const rows: Reason[] = [];
  const c = plan.confusion;
  // 제목 아래 이유 한 줄이 이미 그 짝을 말하면 겹쳐 쓰지 않는다(페르소나 점검 2026-12-09)
  if (c && !(plan.why.includes(c.answer) && plan.why.includes(c.picked)))
    rows.push({
      key: 'why', tone: 'peach', name: '지난 연습',
      fig: <span className={css.pairFig} aria-hidden><span className={css.pair}><b>{c.answer}</b><i>⇄</i><b>{c.picked}</b></span><Times n={c.n} /></span>,
      line: <>‘{c.answer}’{josa(c.answer, '을', '를')} ‘{c.picked}’{ro(c.picked)} <span className="num">{c.n}</span>번 들어서 섞었어요</>,
    });
  if (plan.hearing) {
    const n = plan.hearing.note;
    const band = n.includes('높은') ? 'high' : n.includes('낮은') ? 'low' : 'mid';
    rows.push({
      key: 'hearing', tone: 'sky', name: '내 청력도에 맞춤',
      fig: line ? <WideAudiogram line={line} band={band} /> : <span className={css.figBig} aria-hidden>{band === 'high' ? '높은 소리' : band === 'low' ? '낮은 소리' : '중간 소리'}</span>,
      line: hearingLineText(n),
    });
  }
  if (plan.noise) {
    rows.push({
      key: 'noise', tone: 'mint', name: '잡음 속에서 듣기',
      fig: <SnrBars db={Math.round(plan.noise.start)} />,
      line: '처음엔 또렷하게, 맞히면 잡음을 키워요',
    });
  }
  if (plan.counts.review > 0) {
    const n = plan.reviewPairs.length || plan.counts.review;
    // 짝 이름은 앱 전체에서 '다시 들을 짝' 하나(리서처 3차 채점). 날짜에는 뜻을 붙인다: '내일 3짝 다시 나와요'(학습과학 3차 채점)
    const next = tomorrow && tomorrow.gap >= 1 ? tomorrow : null;
    rows.push({
      key: 'review', tone: 'lilac', name: '다시 들을 짝',
      fig: (
        <span className={css.reviewFig} aria-hidden>
          <span className={css.figBig}><span className="num">{n}</span><small>짝</small></span>
          <span className={css.pairChips}>{plan.reviewPairs.slice(0, 3).map((p) => <span key={p.join('/')}>{p.join('/')}</span>)}</span>
        </span>
      ),
      line: next
        ? <>오늘 <span className="num">{plan.counts.review}</span>문제 섞고, {next.when} <span className="num">{next.n}</span>짝 다시 나와요</>
        : <>오늘 <span className="num">{plan.counts.review}</span>문제 섞어요</>,
    });
  }
  return rows;
}

/**
 * 듣기 추천의 근거(결정 0020 4번 덧붙임, 전문가 2차 채점 2026-12-09): 색 면 타일마다 위에 이름표, 가운데 실제 그림
 * (헷갈린 짝·내 청력도·잡음 막대·복습 짝), 아래 결정 한 줄. PC는 두 칸 아래 전체 폭에 가로로 나란히, 휴대폰은 한 줄씩.
 * 청력도 맞춤이 있으면 '청력검사가 아니에요' 고지를 타일 아래 한 줄로 둔다.
 */
export function Reasons({ plan, tomorrow = null }: { plan: Plan; tomorrow?: NextReview | null }) {
  const audiogram = useProfile((p) => p.audiogram);
  const rows = listenReasons(plan, hearingLine(audiogram), tomorrow);
  if (!rows.length) return null;
  const aided = plan.hearing?.note.includes('보청기') ?? false;
  return (
    <section className={css.why} aria-labelledby="why-title">
      <h2 id="why-title" className={css.whyTitle}>이렇게 맞췄어요</h2>
      <ul className={css.reasons} style={{ ['--n' as string]: rows.length }}>
        {rows.map((r) => (
          <li key={r.key} className={css.reason} data-tone={r.tone}>
            <h3 className={css.reasonName}>{r.name}</h3>
            <div className={css.fig}>{r.fig}</div>
            <p className={css.reasonLine}>{r.line}</p>
          </li>
        ))}
      </ul>
      {plan.hearing && (
        <p className={css.whyNote}>
          <Info size={20} weight="bold" aria-hidden />
          <span>청력도 맞춤은 앱의 예상이고, 청력검사가 아니에요.{aided && ' 보청기를 끼면 다를 수 있어요.'}</span>
        </p>
      )}
    </section>
  );
}

/* ── 이번 주 ───────────────────────────────────────────── */

/** 이번 주 일곱 날: 한 날은 보라 동그라미, 오늘은 고리. 아래에 익숙해진 소리 막대 */
export function WeekCard({ days, showSounds }: { days: WeekDay[]; showSounds: boolean }) {
  const sessions = usePractice((s) => s.sessions);
  const done = days.filter((d) => (d.minutes ?? 0) > 0).length;
  const m = phonemeMastery(sessions);
  const total = PHONEMES.length;
  const fam = PHONEMES.filter((p) => m[p.id]?.state === 'familiar').length;
  const prac = PHONEMES.filter((p) => m[p.id]?.state === 'practicing').length;
  return (
    <section className={css.week} aria-labelledby="week-title">
      <div className={css.weekHead}>
        <h2 id="week-title" className={css.cardTitle}>이번 주</h2>
        <span className={css.goal}>목표 주 {WEEKLY_GOAL}일 중 <b className="num">{done}일</b></span>
      </div>
      <ol className={css.dots}>
        {days.map((d) => {
          const state = d.minutes === null ? 'future' : d.minutes > 0 ? 'done' : 'rest';
          return (
            <li key={d.label} data-state={state} data-today={d.today || undefined}>
              <span aria-hidden>{d.label}</span>
              <span className="visually-hidden">{d.label}요일{d.minutes ? ` ${d.minutes}분 연습` : d.minutes === 0 && !d.today ? ' 쉼' : d.before ? ' 시작 전' : ' 아직'}{d.today ? ', 오늘' : ''}</span>
            </li>
          );
        })}
      </ol>
      {showSounds && (
        <Link to="/me" className={css.sounds}>
          <span className={css.soundsHead}>
            <span>익숙해진 소리</span>
            <b className="num">{fam}<small> / {total}</small></b>
          </span>
          <span className={css.meter} aria-hidden>
            <i style={{ width: `${(fam / total) * 100}%` }} />
          </span>
          <span className="visually-hidden">, 연습 중 {prac}개. 나 화면에서 자세히 보기</span>
        </Link>
      )}
    </section>
  );
}

/* ── 그 밖에 ───────────────────────────────────────────── */

/** Open homework from a linked teacher or guardian (signed in only); the last known list shows while offline. */
export function HomeworkSlot() {
  const { signedIn, learnerId } = useAuth();
  const cache = useHomework((s) => s);
  useEffect(() => {
    if (signedIn) void refreshHomework(learnerId);
  }, [signedIn, learnerId]);
  const open = signedIn ? homeworkFor(learnerId, cache).filter(showOnHome) : [];
  if (!open.length) return null;
  return (
    <Suspense fallback={null}>
      <HomeHomework items={open} motionProps={{}} />
    </Suspense>
  );
}

export function RealLifeRow() {
  const entries = useRealLife((s) => s.entries);
  const goals = useProfile((p) => p.goals);
  const { due } = dueInfo(entries);
  if (!due) return null;
  const s = lastFor(entries)?.situation ?? suggestedSituation(goals);
  // 색 면 타일(결정 0020): 실제로 고르는 어려움 다섯 칸을 그리고 이름은 한 줄. 까닭은 읽는 사람에게만
  return (
    <ul className={css.tools}>
      <li>
        <Link to="/reallife" className={css.tool} data-tone="peach" viewTransition>
          <span className={css.toolName}>실생활 체크 1분</span>
          <span className="visually-hidden">: {entries.length ? `${SITUATIONS[s].where} 요즘 어땠는지 적어 두기` : '앱 밖에서 어떤지 처음 한 번 적어 두기'}</span>
          <span className={css.scale} aria-hidden>
            {[1, 2, 3, 4, 5].map((k) => <i key={k} data-k={k}>{k}</i>)}
          </span>
        </Link>
      </li>
    </ul>
  );
}

/** 보는 도구(시작점 0 '눈으로 먼저'): 함께 카드와 대화 준비 */
export function EyesTools() {
  const t = useTogether();
  const lines = t.lines.filter((l) => l.on).slice(0, 2);
  // 색 면 타일 둘(결정 0020): 함께 카드의 실제 부탁 두 줄, 대화 탭의 실제 보여 줄 말. 이름은 한 줄
  return (
    <ul className={css.tools} aria-label="오늘 쓸 도구">
      <li>
        <Link to="/cards/together" className={css.tool} data-tone="lilac" viewTransition>
          <span className={css.toolName}>함께, 대화하는 법 보내기</span>
          <span className={css.toolLines} aria-hidden>
            {lines.map((l) => <span key={l.id}>{l.text}</span>)}
          </span>
        </Link>
      </li>
      <li>
        <Link to="/cards" className={css.tool} data-tone="sky" viewTransition>
          <span className={css.toolName}>대화, 크게 보여 줄 말</span>
          <span className={css.toolQuote} aria-hidden>“천천히 말씀해 주세요”</span>
        </Link>
      </li>
    </ul>
  );
}
