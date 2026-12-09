import { useId, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { CaretDown, CaretRight } from '@phosphor-icons/react';
import { m as motion } from 'motion/react';
import { useCalm } from '../components/ui/useCalm';
import { josa, ro } from '../lib/josa';
import { PHONEMES } from '../data/phonemes';
import { profileStore, useProfile } from '../state/profile';
import { focusIds, phonemeMastery, practiceActions, usePractice, type Effort, type SessionLog } from '../state/practice';
import { hasClip } from '../audio/clips';
import { NOT_CARE } from '../listen/notice';
import { unsureOf } from '../session/unsure';
import { reviewCards } from '../session/review';
import { LADDER, goalLine, masteryIn, nextGoal, stepMastery, summarizeStep } from '../session/plan';
import { EffortScale } from '../components/ui/EffortScale';
import { ListenLive, syllableFor } from './today/live';
import css from './Done.module.css';

const LABEL = new Map(PHONEMES.map((p) => [p.id, p.label]));
/** 'ㅅ, ㅈ' or 'ㅅ, ㅈ 외 2개' — a short list for a sentence (no middle dots, decision 0015) */
const list = (ids: string[]) => {
  const ls = ids.map((id) => LABEL.get(id) ?? '').filter(Boolean);
  return ls.length > 3 ? `${ls.slice(0, 3).join(', ')} 외 ${ls.length - 3}개` : ls.join(', ');
};
/** A log title without its letter group: '첫소리 ㅅ · ㅈ · ㅊ 구별' (older logs) reads '첫소리 구별'; the letters are drawn big above. */
const plainTitle = (t: string) =>
  t.replace(/\s*[ㄱ-ㅣ](?:\s*·\s*[ㄱ-ㅣ])+/g, '').replace(/\s*,\s*/g, ' ').replace(/\s+·\s+/g, ', ').replace(/\s{2,}/g, ' ').trim();
/**
 * 수업 이름은 지금 사다리 이름으로(같이 쓰는 이름 표): 예전 기록의 '첫소리 ㅅ · ㅈ · ㅊ 구별'도 학습 탭과 같은 '높은 소리 구별'로
 * 읽힌다. 잡음 속 연습은 '잡음 속 '을 앞에 둔다. 사다리 밖 기록은 예전처럼 글자 묶음만 걷어 낸다.
 */
const stepTitle = (log: Pick<SessionLog, 'unit' | 'title'>) => {
  const st = LADDER.find((x) => x.id === log.unit);
  return st ? `${log.title.startsWith('잡음 속 ') ? '잡음 속 ' : ''}${st.title}` : plainTitle(log.title);
};

/** SNR on a fixed ruler, hard on the left: start = hollow dot, end = filled dot, the stretch between in ink. */
const RULER = { lo: -10, hi: 25 } as const; // the engine's SNR range, so a dot is never clamped
function SnrRuler({ from, to, label }: { from: number; to: number; label: string }) {
  const x = (v: number) => `${((Math.min(RULER.hi, Math.max(RULER.lo, v)) - RULER.lo) / (RULER.hi - RULER.lo)) * 100}%`;
  const ticks = [-10, -5, 0, 5, 10, 15, 20, 25];
  const [a, b] = from <= to ? [from, to] : [to, from];
  return (
    <div className={css.ruler} role="img" aria-label={label}>
      <div className={css.rulerTrack}>
        {ticks.map((t) => <i key={t} style={{ left: x(t) }} data-zero={t === 0 || undefined} />)}
        <span className={css.rulerSpan} style={{ left: x(a), width: `calc(${x(b)} - ${x(a)})` }} />
        <b className={css.rulerFrom} style={{ left: x(from) }} />
        <b className={css.rulerTo} style={{ left: x(to) }} />
      </div>
      <div className={css.rulerEnds} aria-hidden><span>시끄러움</span><span>조용함</span></div>
    </div>
  );
}

/**
 * 연습 끝(결정 0015·0017·0020): 왼쪽 하늘색 무대에 오늘의 글자(새로 익숙해진 소리, 없으면 오늘 들은 글자)를 크게, 그 아래
 * 결과 한 문장. 오른쪽에 숫자 셋, 헷갈린 짝, 다음 목표, 힘듦 다섯 칸, 확인(꽉 찬 보라 하나)과 소리 지도. PC는 두 칸으로 빈자리 없이.
 * 잡음 크기와 소리 지도는 한 줄로만 드러내고 자세한 값은 접기·소리 지도 화면에 둔다.
 */
export function Done() {
  const loc = useLocation() as { state?: { logId?: string } };
  const sessions = usePractice((s) => s.sessions);
  const calm = useCalm();
  const minutesNow = useProfile((p) => p.minutes);
  const [shortened, setShortened] = useState(false);
  const effortId = useId();

  const log: SessionLog | undefined = sessions.find((s) => s.id === loc.state?.logId) ?? [...sessions].sort((a, b) => b.endedAt - a.endedAt)[0];
  if (!log) return <Navigate to="/" replace />;

  // 본 연습 = 이 수업의 보기 묶음(session/plan summarizeStep). '모르겠어요'(session/unsure)도 고르지 못한 답이라 'N번 중'과
  // 전체 문항에 이미 들어 있다(state/practice summarizeBy)
  const sum = summarizeStep(log);
  const ids = focusIds(log.focus);
  const unsure = unsureOf(log);
  const items = sum.items;
  const focusItems = sum.focusItems;
  const pct = items ? Math.round((sum.correctFirst / items) * 100) : 0;
  // 제목은 본 연습만 센다: 가볍게 시작·마무리 문항은 'N번 중'에 넣지 않는다
  const focusPct = focusItems ? Math.round((sum.focusCorrect / focusItems) * 100) : pct;
  const focusFirstOrder = (a: string, b: string) => Number(ids.has(b)) - Number(ids.has(a));
  const minutes = Math.max(1, Math.round((log.endedAt - log.startedAt) / 60_000));
  // the map before and after this session: what actually changed. 사다리 수업이면 그 수업의 소리만(소리 + 수업 단위,
  // 언어재활사 3차 채점 3번): 다른 수업에서 어려운 ㅅ가 이 수업의 ㅅ를 '돌아갔어요'로 만들지 않게
  const ladder = LADDER.some((x) => x.id === log.unit);
  const masteryOf = (xs: SessionLog[]) => (ladder ? masteryIn(log.unit, stepMastery(xs)) : phonemeMastery(xs));
  const before = masteryOf(sessions.filter((s) => s.id !== log.id && s.endedAt <= log.endedAt));
  const after = masteryOf(sessions.filter((s) => s.endedAt <= log.endedAt));
  const goal = nextGoal(sessions, log);
  const onFocus = (xs: string[]) => (ids.size ? xs.filter((id) => ids.has(id)) : xs);
  const nowFamiliar = onFocus(sum.phonemes.filter((id) => after[id]?.state === 'familiar' && before[id]?.state !== 'familiar').sort(focusFirstOrder));
  // the letters of the day: the step's own sounds (not the warm-up's), at most four
  const heard = (ids.size ? [...ids].filter((id) => sum.phonemes.includes(id)) : sum.phonemes).slice(0, 4);
  const hero = (nowFamiliar.length ? nowFamiliar.slice(0, 3) : heard).map((id) => LABEL.get(id)).filter((x): x is string => !!x);
  // 무대 아래 오늘 소리의 실제 모양(오늘 화면과 같은 부품, 첫소리 꺾쇠까지): 글자마다 음절 하나(ㅅ → 사). 글자가 하나면
  // 이 연습에서 그 음절과 함께 나온 보기를 곁에 둬서 대비로 보인다(ㅂ → 바·파, 언어재활사 2차 채점: 자모 하나가 아니라 짝)
  const heroSylls = hero.map(syllableFor).filter((x): x is string => !!x);
  const partners = (syl: string): string[] => {
    const n = new Map<string, number>();
    for (const t of log.trials) {
      if (t.retest || !t.options.includes(syl)) continue;
      const k = [...t.options].sort().join('|');
      n.set(k, (n.get(k) ?? 0) + 1);
    }
    const top = [...n].sort((a, b) => b[1] - a[1])[0];
    return top ? top[0].split('|').filter((o) => o !== syl) : [];
  };
  const waveSylls = (heroSylls.length === 1 ? [heroSylls[0]!, ...partners(heroSylls[0]!)] : heroSylls).filter(hasClip).slice(0, 3);
  // a familiar sound that wobbled today stays familiar ('다시 다지는 중'); two such sessions in a row drop it (P1-4)
  const wobbled = sum.phonemes.filter((id) => after[id]?.shaky && !before[id]?.shaky);
  const dropped = sum.phonemes.filter((id) => before[id]?.state === 'familiar' && after[id]?.state !== 'familiar');

  // noise items: where the level started and ended this session (lower SNR = harder listening)
  const noisy = log.trials.filter((t) => t.snr !== undefined && !t.retest);
  const snrFrom = noisy[0]?.snr;
  const snrTo = noisy.at(-1)?.snr;
  const db = (x: number) => `${Math.abs(Math.round(x))}데시벨 ${x >= 0 ? '큰' : '작은'}`;
  const noiseLine = snrFrom === undefined || snrTo === undefined ? null
    : snrTo < snrFrom ? '잡음이 커져도 끝까지 따라갔어요.'
    : snrTo > snrFrom ? '잡음을 조금 줄여서 맞췄어요. 다음엔 오늘 맞힌 크기에서 시작해요.'
    : '같은 크기의 잡음 속에서 들었어요.';

  const rise = (d: number) => (calm ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay: d, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } });
  const when = new Date(log.endedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
  const cheer = focusPct >= 60;
  const c = sum.confusion;

  return (
    <main className={css.page}>
      <div className={css.inner}>
        {/* 왼쪽(휴대폰은 맨 위): 하늘색 무대에 오늘의 글자를 크게 → 결과 한 문장 → 무엇을, 언제, 몇 분 */}
        <motion.header className={css.lead} {...rise(0)}>
          <div className={css.stage} data-new={nowFamiliar.length > 0 || undefined} data-wave={waveSylls.length > 0 || undefined}>
            <p className={css.stageHead}>
              <b>{hero.length > 0 ? (nowFamiliar.length > 0 ? '새로 익숙해진 소리' : '오늘 들은 소리') : '오늘 연습'}</b>
            </p>
            {hero.length > 0 ? (
              <ul className={css.letters} aria-label={`${nowFamiliar.length > 0 ? '새로 익숙해진 소리' : '오늘 들은 소리'} ${hero.join(', ')}`}>
                {hero.map((j) => <li key={j}>{j}</li>)}
              </ul>
            ) : <span className={css.letters} aria-hidden />}
            {waveSylls.length > 0 && (
              <div className={css.wave}>
                <ListenLive sylls={waveSylls} size="md" marks />
              </div>
            )}
          </div>
          <h1 className={css.title}>
            {cheer ? <>오늘 소리 <span className="num">{focusItems}</span>번 중 <span className="num">{sum.focusCorrect}</span>번 구별했어요</> : <>오늘은 조금 어려웠어요</>}
          </h1>
          <p className={css.step}>{stepTitle(log)}, {when} <span className="num">{minutes}</span>분</p>
          {noiseLine && <p className={css.result}>{noiseLine}</p>}
          {!cheer && <p className={css.result}>어려운 날의 기록도 내 소리 지도를 채워요.</p>}
          {unsure.length > 0 && <p className={css.result}>‘모르겠어요’ <span className="num">{unsure.length}</span>번은 헷갈린 짝에 넣지 않고, 다시 들을 소리로 남겼어요.</p>}
          <p className={css.notice}>{NOT_CARE}</p>
        </motion.header>

        {/* 오른쪽: 숫자 셋 → 헷갈린 짝 → 힘듦 다섯 칸 → 확인과 소리 지도 */}
        <div className={css.body}>
          <motion.dl className={css.stats} {...rise(0.12)}>
            {/* 첫 칸은 제목의 'N번 중'과 같은 수(본 연습), 둘째 칸은 가볍게 시작·마무리까지 전체(UX 리서처 3차 채점 4번:
                9와 26이 무엇이 다른지 몰랐다). 셋째는 놓친 소리를 소리만으로 다시 맞힌 수 */}
            <div><dt>본 연습</dt><dd><span className="num">{focusItems}</span><small>문항 중</small> <span className="num">{sum.focusCorrect}</span></dd></div>
            <div><dt>가볍게 시작·마무리까지</dt><dd><span className="num">{items}</span><small>문항</small></dd></div>
            <div><dt>소리만 듣고 다시 맞힘</dt><dd className="num">{sum.retestOk}<small>/{sum.retests}</small></dd></div>
          </motion.dl>

          {/* 헷갈린 짝 한 줄 */}
          <motion.p className={css.pairLine} data-none={!c || undefined} {...rise(0.18)}>
            {c ? (
              <>
                <span className={css.pair} aria-hidden><b>{c.answer}</b><i>⇄</i><b>{c.picked}</b></span>
                <span>‘{c.answer}’{josa(c.answer, '이', '가')} ‘{c.picked}’{ro(c.picked)} 들린 적이 <b className="num">{c.n}번</b> 있었어요.</span>
              </>
            ) : (
              <span>이번에는 헷갈린 짝이 없었어요.</span>
            )}
          </motion.p>

          {/* 다음 목표 한 줄(학습과학 3차 채점 4번): 이 수업에서 아직 익숙하지 않은 소리 하나와 남은 조건 */}
          {goal && (
            <motion.p className={css.goal} {...rise(0.2)}>
              <b className={css.goalJamo} aria-hidden>{goal.jamo}</b>
              <span><span className="visually-hidden">다음 목표: </span>{goalLine(goal)}</span>
            </motion.p>
          )}

          {(wobbled.length > 0 || dropped.length > 0) && (
            <motion.p className={css.hold} {...rise(0.22)}>
              {wobbled.length > 0 && <>{list(wobbled)}{josa(list(wobbled), '은', '는')} 오늘 조금 흔들렸어요. ‘익숙해요’로 남고, 다음 연습에서 다시 기준을 넘으면 그대로 이어져요. </>}
              {dropped.length > 0 && <>{list(dropped)}{josa(list(dropped), '은', '는')} 이 수업에서 두 번 연달아 기준 아래라 ‘연습 중’으로 돌아갔어요. 쌓은 기록은 그대로예요.</>}
            </motion.p>
          )}

          {snrFrom !== undefined && snrTo !== undefined && (
            <motion.details className={css.more} {...rise(0.24)}>
              <summary>잡음 크기 자세히<CaretDown size={18} weight="bold" aria-hidden className={css.caret} /></summary>
              <div className={css.moreBody}>
                <SnrRuler from={snrFrom} to={snrTo} label={`말소리가 잡음보다 ${db(snrFrom)} 데서 시작해 ${db(snrTo)} 데서 끝났어요`} />
                <p>말소리가 잡음보다 <span className="num">{db(snrFrom)}</span> 데서 시작해 <span className="num">{db(snrTo)}</span> 데서 끝났어요. 잡음 속 <span className="num">{noisy.length}</span>문항이었어요.</p>
              </div>
            </motion.details>
          )}

          {/* 힘듦: 앱 어디서나 같은 척도 부품(숫자 1~5, 양 끝 '편해요'·'힘들어요', UX 리서처 3차 채점 4번) */}
          <motion.section className={css.effort} aria-labelledby={effortId} {...rise(0.3)}>
            <h2 id={effortId} className={css.effortQ}>오늘 연습, 얼마나 힘들었나요?</h2>
            <EffortScale value={log.effort} onChange={(v) => practiceActions.setEffort(log.id, v as Effort)} labelledBy={effortId} on="page" />
            {log.effort !== null && log.effort >= 4 && (
              <div className={css.effortReply}>
                <p>알려 줘서 고마워요. 힘든 날이 이어지면 하루 연습을 짧게 해도 괜찮아요.</p>
                {minutesNow > 5 && !shortened && (
                  <button type="button" className={css.lineBtn} onClick={() => { profileStore.set({ minutes: 5 }); setShortened(true); }}>내일부터 5분으로 줄이기</button>
                )}
                {shortened && <p className={css.done} role="status">바꿨어요. 내일부터 하루 <span className="num">5분</span>이에요. 나 › 프로필에서 다시 바꿀 수 있어요.</p>}
              </div>
            )}
            {log.effort !== null && log.effort < 4 && <p className={css.effortReply}>기록해 두었어요. 연습 기록의 힘듦 흐름에 쌓여요.</p>}
          </motion.section>

          <motion.div className={css.cta} {...rise(0.36)}>
            <NextReview sessions={sessions} />
            <Link to="/" className={css.go} viewTransition>확인</Link>
            <Link to="/records/map" className={css.mapLink} viewTransition>
              소리 지도에서 보기 <CaretRight size={18} weight="bold" aria-hidden />
            </Link>
          </motion.div>
        </div>
      </div>
    </main>
  );
}

const DAY = 86_400_000;
const dayStart = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/**
 * 다음 복습 예보 한 줄(학습과학 3차 채점): '잊을 때쯤 다시 나온다'를 연습 직후에 바로 보인다.
 * 가장 가까운 날 다시 나올 짝들을 세고, 첫 짝 이름 하나만 든다. 복습할 짝이 없으면 아무것도 두지 않는다.
 */
function NextReview({ sessions }: { sessions: SessionLog[] }) {
  const now = Date.now();
  const later = reviewCards(sessions).filter((c) => c.card.due > now).sort((a, b) => a.card.due - b.card.due);
  if (!later.length) return null;
  const day = dayStart(later[0]!.card.due);
  const same = later.filter((c) => dayStart(c.card.due) === day);
  const gap = Math.round((day - dayStart(now)) / DAY);
  const when = gap <= 0 ? '오늘 조금 뒤' : gap === 1 ? '내일' : gap === 2 ? '모레' : `${gap}일 뒤`;
  const [a, b] = same[0]!.pair;
  return (
    <Link to="/practice/review" className={css.next} viewTransition>
      <span>
        <b>{when}</b> ‘{a}/{b}’{same.length > 1 ? <> 등 <b className="num">{same.length}</b>짝이</> : '가'} 다시 나와요
      </span>
      <CaretRight size={18} weight="bold" aria-hidden />
    </Link>
  );
}
