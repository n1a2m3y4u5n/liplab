import { useId, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { CaretDown, CaretRight, X } from '@phosphor-icons/react';
import { Logo } from '../components/Logo';
import { Button, ButtonLink } from '../components/ui/Button';
import { EffortScale } from '../components/ui/EffortScale';
import { KpiStrip } from '../components/ui/KpiStrip';
import { Panel } from '../components/ui/Panel';
import { hasClip } from '../audio/clips';
import { PHONEMES } from '../data/phonemes';
import { josa, ro } from '../lib/josa';
import { NOT_CARE } from '../listen/notice';
import { LADDER, goalLine, masteryIn, nextGoal, stepMastery, summarizeStep } from '../session/plan';
import { nextReview } from '../session/review';
import { unsureOf } from '../session/unsure';
import { focusIds, phonemeMastery, practiceActions, usePractice, type Effort, type SessionLog } from '../state/practice';
import { profileStore, useProfile } from '../state/profile';
import { ListenLive, syllableFor } from './today/live';
import css from './Done.module.css';

const LABEL = new Map(PHONEMES.map((p) => [p.id, p.label]));
const list = (ids: string[]) => {
  const ls = ids.map((id) => LABEL.get(id) ?? '').filter(Boolean);
  return ls.length > 3 ? `${ls.slice(0, 3).join(', ')} 외 ${ls.length - 3}개` : ls.join(', ');
};
const plainTitle = (t: string) =>
  t.replace(/\s*[ㄱ-ㅣ](?:\s*·\s*[ㄱ-ㅣ])+/g, '').replace(/\s*,\s*/g, ' ').replace(/\s+·\s+/g, ', ').replace(/\s{2,}/g, ' ').trim();
const stepTitle = (log: Pick<SessionLog, 'unit' | 'title'>) => {
  const st = LADDER.find((x) => x.id === log.unit);
  return st ? `${log.title.startsWith('잡음 속 ') ? '잡음 속 ' : ''}${st.title}` : plainTitle(log.title);
};

const RULER = { lo: -10, hi: 25 } as const;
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
 * 연습 끝(v6 Framed Sheet):
 * 스톤 프레임 위 흰 시트, PC 6:6(왼쪽 오늘 소리 무대와 결과 문장 : 오른쪽 KPI 스트립·헷갈린 짝·다음 목표·힘듦 척도·확인).
 */
export function Done() {
  const loc = useLocation() as { state?: { logId?: string } };
  const sessions = usePractice((s) => s.sessions);
  const minutesNow = useProfile((p) => p.minutes);
  const [shortened, setShortened] = useState(false);
  const effortId = useId();

  const log: SessionLog | undefined = sessions.find((s) => s.id === loc.state?.logId) ?? [...sessions].sort((a, b) => b.endedAt - a.endedAt)[0];
  if (!log) return <Navigate to="/" replace />;

  const sum = summarizeStep(log);
  const ids = focusIds(log.focus);
  const unsure = unsureOf(log);
  const items = sum.items;
  const focusItems = sum.focusItems;
  const pct = items ? Math.round((sum.correctFirst / items) * 100) : 0;
  const focusPct = focusItems ? Math.round((sum.focusCorrect / focusItems) * 100) : pct;
  const focusFirstOrder = (a: string, b: string) => Number(ids.has(b)) - Number(ids.has(a));
  const minutes = Math.max(1, Math.round((log.endedAt - log.startedAt) / 60_000));
  const ladder = LADDER.some((x) => x.id === log.unit);
  const masteryOf = (xs: SessionLog[]) => (ladder ? masteryIn(log.unit, stepMastery(xs)) : phonemeMastery(xs));
  const before = masteryOf(sessions.filter((s) => s.id !== log.id && s.endedAt <= log.endedAt));
  const after = masteryOf(sessions.filter((s) => s.endedAt <= log.endedAt));
  const goal = nextGoal(sessions, log);
  const onFocus = (xs: string[]) => (ids.size ? xs.filter((id) => ids.has(id)) : xs);
  const nowFamiliar = onFocus(sum.phonemes.filter((id) => after[id]?.state === 'familiar' && before[id]?.state !== 'familiar').sort(focusFirstOrder));
  const heard = (ids.size ? [...ids].filter((id) => sum.phonemes.includes(id)) : sum.phonemes).slice(0, 4);
  const hero = (nowFamiliar.length ? nowFamiliar.slice(0, 3) : heard).map((id) => LABEL.get(id)).filter((x): x is string => !!x);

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
  const wobbled = sum.phonemes.filter((id) => after[id]?.shaky && !before[id]?.shaky);
  const dropped = sum.phonemes.filter((id) => before[id]?.state === 'familiar' && after[id]?.state !== 'familiar');

  const noisy = log.trials.filter((t) => t.snr !== undefined && !t.retest);
  const snrFrom = noisy[0]?.snr;
  const snrTo = noisy.at(-1)?.snr;
  const db = (x: number) => `${Math.abs(Math.round(x))}데시벨 ${x >= 0 ? '큰' : '작은'}`;
  const noiseLine = snrFrom === undefined || snrTo === undefined ? null
    : snrTo < snrFrom ? '잡음이 커져도 끝까지 따라갔어요.'
    : snrTo > snrFrom ? '잡음을 조금 줄여서 맞췄어요. 다음엔 오늘 맞힌 크기에서 시작해요.'
    : '같은 크기의 잡음 속에서 들었어요.';

  const when = new Date(log.endedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
  const cheer = focusPct >= 60;
  const c = sum.confusion;

  return (
    <div className={css.shell}>
      <div className={css.sheet}>
        <header className={css.top}>
          <div className={css.topInner}>
            <Logo height={22} />
            <Link to="/" className={css.close} aria-label="홈으로 돌아가기" viewTransition>
              <X size={22} weight="bold" />
            </Link>
          </div>
        </header>

        <main className={css.inner}>
          <header className={css.lead}>
            <div className={css.stage} data-new={nowFamiliar.length > 0 || undefined} data-wave={waveSylls.length > 0 || undefined}>
              <p className={css.stageHead}>
                <b>{hero.length > 0 ? (nowFamiliar.length > 0 ? '새로 익숙해진 소리' : '오늘 들은 소리') : '오늘 연습'}</b>
                <span>{stepTitle(log)}</span>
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

            <div className={css.leadText}>
              <h1 className={css.title}>
                {cheer ? <>오늘 소리 <span className="num">{focusItems}</span>번 중 <span className="num">{sum.focusCorrect}</span>번 구별했어요</> : <>오늘은 조금 어려웠어요</>}
              </h1>
              <p className={css.step}>{stepTitle(log)}, {when} <span className="num">{minutes}</span>분</p>
              {noiseLine && <p className={css.result}>{noiseLine}</p>}
              {!cheer && <p className={css.result}>어려운 날의 기록도 내 소리 지도를 채워요.</p>}
              {unsure.length > 0 && <p className={css.result}>‘모르겠어요’ <span className="num">{unsure.length}</span>번은 헷갈린 짝에 넣지 않고, 다시 들을 소리로 남겼어요.</p>}
              <p className={css.notice}>{NOT_CARE}</p>
            </div>
          </header>

          <div className={css.body}>
            <KpiStrip
              label="오늘 연습 요약"
              className={css.stats}
              items={[
                {
                  key: 'focus',
                  label: '본 연습',
                  value: `${sum.focusCorrect}`,
                  unit: `/${focusItems}`,
                  lead: true,
                  ariaValue: `${focusItems}문항 중 ${sum.focusCorrect}`,
                },
                {
                  key: 'total',
                  label: '가볍게 시작·마무리까지',
                  value: items,
                  unit: '문항',
                },
                {
                  key: 'retest',
                  label: '소리만 듣고 다시 맞힘',
                  value: `${sum.retestOk}`,
                  unit: `/${sum.retests}`,
                },
              ]}
            />

            <p className={css.pairLine} data-none={!c || undefined}>
              {c ? (
                <>
                  <span className={css.pair} aria-hidden><b>{c.answer}</b><i>⇄</i><b>{c.picked}</b></span>
                  <span>‘{c.answer}’{josa(c.answer, '이', '가')} ‘{c.picked}’{ro(c.picked)} 들린 적이 <b className="num">{c.n}번</b> 있었어요.</span>
                </>
              ) : (
                <span>이번에는 헷갈린 짝이 없었어요.</span>
              )}
            </p>

            {goal && (
              <p className={css.goal}>
                <b className={css.goalJamo} aria-hidden>{goal.jamo}</b>
                <span><span className="visually-hidden">다음 목표: </span>{goalLine(goal)}</span>
              </p>
            )}

            {(wobbled.length > 0 || dropped.length > 0) && (
              <p className={css.hold}>
                {wobbled.length > 0 && <>{list(wobbled)}{josa(list(wobbled), '은', '는')} 오늘 조금 흔들렸어요. ‘익숙해요’로 남고, 다음 연습에서 다시 기준을 넘으면 그대로 이어져요. </>}
                {dropped.length > 0 && <>{list(dropped)}{josa(list(dropped), '은', '는')} 이 수업에서 두 번 연달아 기준 아래라 ‘연습 중’으로 돌아갔어요. 쌓은 기록은 그대로예요.</>}
              </p>
            )}

            {snrFrom !== undefined && snrTo !== undefined && (
              <details className={css.more}>
                <summary>잡음 크기 자세히<CaretDown size={18} weight="bold" aria-hidden className={css.caret} /></summary>
                <div className={css.moreBody}>
                  <SnrRuler from={snrFrom} to={snrTo} label={`말소리가 잡음보다 ${db(snrFrom)} 데서 시작해 ${db(snrTo)} 데서 끝났어요`} />
                  <p>말소리가 잡음보다 <span className="num">{db(snrFrom)}</span> 데서 시작해 <span className="num">{db(snrTo)}</span> 데서 끝났어요. 잡음 속 <span className="num">{noisy.length}</span>문항이었어요.</p>
                </div>
              </details>
            )}

            <Panel title="오늘 연습, 얼마나 힘들었나요?" titleId={effortId}>
              <div className={css.effort}>
                <EffortScale value={log.effort} onChange={(v) => practiceActions.setEffort(log.id, v as Effort)} labelledBy={effortId} on="page" />
                {log.effort !== null && log.effort >= 4 && (
                  <div className={css.effortReply}>
                    <p>알려 줘서 고마워요. 힘든 날이 이어지면 하루 연습을 짧게 해도 괜찮아요.</p>
                    {minutesNow > 5 && !shortened && (
                      <Button variant="secondary" size="md" onClick={() => { profileStore.set({ minutes: 5 }); setShortened(true); }}>
                        내일부터 5분으로 줄이기
                      </Button>
                    )}
                    {shortened && <p className={css.done} role="status">바꿨어요. 내일부터 하루 <span className="num">5분</span>이에요. 나 › 프로필에서 다시 바꿀 수 있어요.</p>}
                  </div>
                )}
                {log.effort !== null && log.effort < 4 && <p className={css.effortReply}>기록해 두었어요. 연습 기록의 힘듦 흐름에 쌓여요.</p>}
              </div>
            </Panel>

            <div className={css.cta}>
              <NextReview sessions={sessions} />
              <div className={css.ctaRow}>
                <ButtonLink to="/" variant="primary" size="lg" block viewTransition>확인</ButtonLink>
                <ButtonLink
                  to="/records/map"
                  variant="secondary"
                  size="lg"
                  block
                  iconEnd={<CaretRight size={18} weight="bold" aria-hidden />}
                  viewTransition
                >
                  소리 지도에서 보기
                </ButtonLink>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

function NextReview({ sessions }: { sessions: SessionLog[] }) {
  const next = nextReview(sessions, Date.now());
  if (!next) return null;
  const { when, n } = next;
  const [a, b] = next.pair;
  return (
    <Link to="/practice/review" className={css.next} viewTransition>
      <span>
        <b>{when}</b> ‘{a}/{b}’{n > 1 ? <> 등 <b className="num">{n}</b>짝이</> : '가'} 다시 나와요
      </span>
      <CaretRight size={18} weight="bold" aria-hidden />
    </Link>
  );
}
