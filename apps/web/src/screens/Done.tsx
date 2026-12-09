import { Navigate, useLocation } from 'react-router';
import { CaretDown, Check } from '@phosphor-icons/react';
import { m as motion } from 'motion/react';
import { SoundMap, type MapChange } from '../components/SoundMap';
import { ButtonLink } from '../components/ui/Button';
import { useState } from 'react';
import { useCalm } from '../components/ui/useCalm';
import { Button } from '../components/ui/Button';
import { josa, ro } from '../lib/josa';
import { keepGroups } from '../lib/text';
import { PHONEMES } from '../data/phonemes';
import { hearingLine, profileStore, useProfile } from '../state/profile';
import { focusIds, phonemeMastery, practiceActions, summarizeFor, usePractice, type Effort, type SessionLog } from '../state/practice';
import css from './Done.module.css';

const EFFORT = ['아주 편했어요', '편했어요', '보통이에요', '힘들었어요', '아주 힘들었어요'];
const FACE = ['face-beam', 'face-smile', 'face-neutral', 'face-sweat', 'face-tired'];
const LABEL = new Map(PHONEMES.map((p) => [p.id, p.label]));
/** 'ㅅ·ㅈ·ㅊ' or 'ㅅ·ㅈ·ㅊ 외 2개' — keeps the badge to one short line */
const list = (ids: string[]) => {
  const ls = ids.map((id) => LABEL.get(id) ?? '').filter(Boolean);
  return ls.length > 3 ? `${ls.slice(-3).join('·')} 외 ${ls.length - 3}개` : ls.join('·');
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
      <div className={css.rulerEnds} aria-hidden><span>어려움</span><span>쉬움</span></div>
    </div>
  );
}

export function Done() {
  const loc = useLocation() as { state?: { logId?: string } };
  const sessions = usePractice((s) => s.sessions);
  const audiogram = useProfile((p) => p.audiogram);
  const calm = useCalm();
  const minutesNow = useProfile((p) => p.minutes);
  const [shortened, setShortened] = useState(false);
  // the sound map is the detail: folded on phones, open beside the result on wide screens
  const [mapOpen, setMapOpen] = useState(() => typeof matchMedia === 'function' && matchMedia('(min-width: 960px)').matches);

  const log: SessionLog | undefined = sessions.find((s) => s.id === loc.state?.logId) ?? [...sessions].sort((a, b) => b.endedAt - a.endedAt)[0];
  if (!log) return <Navigate to="/" replace />;

  const contrast = log.focus;
  const sum = summarizeFor(log, contrast);
  const pct = sum.items ? Math.round((sum.correctFirst / sum.items) * 100) : 0;
  // the title is about the day's contrast only: warm-up and close items don't count toward 'ㅅ·ㅈ·ㅊ을 N번 중'
  const focusPct = sum.focusItems ? Math.round((sum.focusCorrect / sum.focusItems) * 100) : pct;
  const ids = focusIds(contrast);
  const focusFirstOrder = (a: string, b: string) => Number(ids.has(b)) - Number(ids.has(a));
  const minutes = Math.max(1, Math.round((log.endedAt - log.startedAt) / 60_000));
  // the map before and after this session: what actually changed
  const before = phonemeMastery(sessions.filter((s) => s.id !== log.id && s.endedAt <= log.endedAt));
  const after = phonemeMastery(sessions.filter((s) => s.endedAt <= log.endedAt));
  // the map tag speaks about the day's contrast; a warm-up vowel's first time is not today's news
  const onFocus = (xs: string[]) => (ids.size ? xs.filter((id) => ids.has(id)) : xs);
  const firstTime = onFocus(sum.phonemes.filter((id) => !before[id]).sort(focusFirstOrder));
  const nowFamiliar = onFocus(sum.phonemes.filter((id) => after[id]?.state === 'familiar' && before[id]?.state !== 'familiar').sort(focusFirstOrder));
  const focus = sum.phonemes.map((id) => LABEL.get(id)).filter((x): x is string => !!x);
  // a familiar sound that wobbled today stays familiar ('다시 다지는 중'); two such sessions in a row drop it (P1-4)
  const wobbled = sum.phonemes.filter((id) => after[id]?.shaky && !before[id]?.shaky);
  const dropped = sum.phonemes.filter((id) => before[id]?.state === 'familiar' && after[id]?.state !== 'familiar');
  // the map moment lights only these, each arc growing from its old accuracy (critique r2 P1-5)
  const changes: Record<string, MapChange> = Object.fromEntries(
    sum.phonemes.filter((id) => after[id]).map((id) => [id, {
      from: before[id]?.trials ? before[id].acc : null,
      to: after[id].acc,
      familiar: after[id].state === 'familiar' && before[id]?.state !== 'familiar',
    }]),
  );

  // noise items: where the level started and ended this session (lower SNR = harder listening)
  const noisy = log.trials.filter((t) => t.snr !== undefined && !t.retest);
  const snrFrom = noisy[0]?.snr;
  const snrTo = noisy.at(-1)?.snr;
  const db = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x))}`;

  const rise = (d: number) => (calm ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay: d, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } });
  const when = new Date(log.endedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

  const cheer = focusPct >= 60;
  const delta = nowFamiliar.length > 0 ? `${list(nowFamiliar)} 익숙해짐` : firstTime.length > 0 ? `${list(firstTime)} 처음 연습` : null;

  return (
    <main className={css.page}>
      <div className={css.inner}>
        <div className={css.colA}>
          <motion.header className={css.stage} data-cheer={cheer || undefined} {...rise(0)}>
            {cheer && <img className={css.party} src="/f3d/party.webp" alt="" width={64} height={64} />}
            {nowFamiliar.length > 0 && <span className={css.heroLabel}>새로 익숙해진 소리</span>}
            <span className={css.heroTile} aria-hidden>{nowFamiliar.length > 0 ? LABEL.get(nowFamiliar[0]!) : <Check size={64} weight="bold" />}</span>
            <h1 className={css.title}>
              {cheer ? (
                <>
                  <em>{contrast}</em>{josa(contrast, '을', '를')}{' '}
                  <br />
                  <span className="num">{sum.focusItems}</span>번 중 <span className="num">{sum.focusCorrect}</span>번 구별했어요
                </>
              ) : (
                <>
                  오늘은 <em>{contrast}</em>{josa(contrast, '이', '가')}{' '}
                  <br />
                  조금 어려웠어요
                </>
              )}
            </h1>
            <p className={css.meta}>
              <span>{when}</span>
              <span><span className="num">{minutes}</span>분</span>
            </p>
            <p className={css.step}>{keepGroups(log.title)}</p>
            {!cheer && <p className={css.sub}>어려운 날의 기록도 내 소리 지도를 채워요.</p>}
          </motion.header>

          <motion.section className={css.mapCard} aria-labelledby="map-h" {...rise(0.3)}>
            <details open={mapOpen} onToggle={(e) => setMapOpen((e.currentTarget as HTMLDetailsElement).open)}>
              <summary className={css.mapHead}>
                <span className={css.mapTitle}>
                  <h2 id="map-h">오늘 연습한 소리</h2>
                  {delta && <span className={css.delta}><i aria-hidden />{delta}</span>}
                </span>
                <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
              </summary>
              <div className={css.mapBody}>
                <SoundMap mastery={after} audiogram={hearingLine(audiogram)} focus={focus} changes={changes} />
              </div>
            </details>
          </motion.section>
        </div>

        <div className={css.colB}>
          <motion.dl className={css.stats} {...rise(0.12)}>
            <div data-tone="sky"><dt>문항</dt><dd className="num">{sum.items}</dd></div>
            <div data-tone="mint"><dt>첫 시도</dt><dd className="num">{pct}<small>%</small></dd></div>
            <div data-tone="peach"><dt>소리만 다시 맞힘</dt><dd className="num">{sum.retestOk}<small>/{sum.retests}</small></dd></div>
          </motion.dl>

          <motion.div className={css.tip} {...rise(0.2)}>
            <img src="/f3d/bulb.webp" alt="" width={40} height={40} />
            <p className={css.note}>
              {sum.confusion ? (
                <>
                  ‘{sum.confusion.answer}’{josa(sum.confusion.answer, '이', '가')} ‘{sum.confusion.picked}’{ro(sum.confusion.picked)} 들린 적이 <b className="num">{sum.confusion.n}번</b> 있었어요.
                  다음에 이 둘이 나오면 답한 뒤 <b>두 소리 비교하기</b>로 나란히 들어 보세요.
                </>
              ) : (
                <>이번에는 헷갈린 짝이 없었어요. 다음에는 다른 목소리로도 들려 드려요.</>
              )}
            </p>
          </motion.div>

          {(wobbled.length > 0 || dropped.length > 0) && (
            <motion.p className={css.hold} {...rise(0.24)}>
              {wobbled.length > 0 && <>{list(wobbled)}{josa(list(wobbled), '은', '는')} 오늘 조금 흔들렸어요. 지도에는 ‘익숙해요’로 남고, 다음 연습에서 다시 기준을 넘으면 그대로 이어져요. </>}
              {dropped.length > 0 && <>{list(dropped)}{josa(list(dropped), '은', '는')} 두 번 연달아 기준 아래라 ‘연습 중’으로 돌아갔어요. 쌓은 기록은 그대로예요.</>}
            </motion.p>
          )}

          {snrFrom !== undefined && snrTo !== undefined && (
            <motion.div className={css.noise} {...rise(0.28)}>
              <span className={css.noiseHead}>잡음 속 <span className="num">{noisy.length}</span>문항</span>
              <span className={css.noiseRange}><span className="num">{db(snrFrom)}</span>{'\u00a0→\u00a0'}<span className="num">{db(snrTo)}</span>{'\u00a0'}<small>dB</small></span>
              <SnrRuler from={snrFrom} to={snrTo} label={`말소리가 잡음보다 ${db(snrFrom)} dB 큰 데서 시작해 ${db(snrTo)} dB에서 끝났어요`} />
              <small className={css.noiseNote}>
                숫자가 작을수록 어려운 조건이에요. {snrTo < snrFrom ? '오늘은 잡음이 커져도 따라갔어요.' : snrTo > snrFrom ? '오늘은 잡음을 조금 줄여서 맞췄어요. 다음 연습은 오늘 맞힌 수준에 맞춰 시작해요.' : '같은 크기의 잡음에서 연습했어요.'}
              </small>
            </motion.div>
          )}

          <motion.fieldset className={css.effort} {...rise(0.34)}>
            <legend>오늘 연습, 얼마나 힘들었나요?</legend>
            <div className={css.faces}>
              {EFFORT.map((label, i) => (
                <label key={label} data-at={log.effort === i + 1 || undefined} data-dim={(log.effort !== null && log.effort !== i + 1) || undefined}>
                  <input type="radio" name="effort" value={i + 1} checked={log.effort === i + 1} onChange={() => practiceActions.setEffort(log.id, (i + 1) as Effort)} className="visually-hidden" aria-label={label} />
                  <img src={`/f3d/${FACE[i]}.webp`} alt="" width={48} height={48} />
                </label>
              ))}
            </div>
            <p className={css.faceName} aria-hidden>
              {log.effort === null ? <><span>{EFFORT[0]}</span><span>{EFFORT[4]}</span></> : <b>{EFFORT[log.effort - 1]}</b>}
            </p>
            {log.effort !== null && log.effort >= 4 && (
              <div className={css.effortReply}>
                <p>알려 줘서 고마워요. 힘든 날이 이어지면 하루 연습을 짧게 해도 괜찮아요.</p>
                {minutesNow > 5 && !shortened && (
                  <Button variant="secondary" size="md" onClick={() => { profileStore.set({ minutes: 5 }); setShortened(true); }}>내일부터 5분으로 줄이기</Button>
                )}
                {shortened && <p className={css.done} role="status">바꿨어요. 내일부터 하루 <span className="mono">5분</span>이에요. 나 › 프로필에서 다시 바꿀 수 있어요.</p>}
              </div>
            )}
            {log.effort !== null && log.effort < 4 && <p className={css.effortReply}>기록해 두었어요. 기록 탭의 힘듦 흐름에 쌓여요.</p>}
          </motion.fieldset>

          <motion.div className={css.cta} {...rise(0.4)}>
            <ButtonLink to="/" block viewTransition>기록하고 홈으로</ButtonLink>
          </motion.div>
        </div>
      </div>
    </main>
  );
}
