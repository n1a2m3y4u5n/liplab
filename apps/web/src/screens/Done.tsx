import { Navigate, useLocation } from 'react-router';
import { motion } from 'motion/react';
import { Doka } from '../components/Doka';
import { SoundMap } from '../components/SoundMap';
import { ButtonLink } from '../components/ui/Button';
import { useCalm } from '../components/ui/useCalm';
import { josa } from '../lib/josa';
import { PHONEMES } from '../data/phonemes';
import { hearingLine, useProfile } from '../state/profile';
import { phonemeMastery, practiceActions, summarize, usePractice, type Effort, type SessionLog } from '../state/practice';
import css from './Done.module.css';

const EFFORT = ['아주 편했어요', '편했어요', '보통이에요', '힘들었어요', '아주 힘들었어요'];
const LABEL = new Map(PHONEMES.map((p) => [p.id, p.label]));
/** 'ㅅ·ㅈ·ㅊ' or 'ㅅ·ㅈ·ㅊ 외 2개' — keeps the badge to one short line */
const list = (ids: string[]) => {
  const ls = ids.map((id) => LABEL.get(id) ?? '').filter(Boolean);
  return ls.length > 3 ? `${ls.slice(-3).join('·')} 외 ${ls.length - 3}개` : ls.join('·');
};

function EffortFace({ level }: { level: number }) {
  // mouth curve goes from smile (1) to wobble (5); eyes squeeze as effort rises
  const curve = [8, 5, 0, -4, -6][level - 1];
  const eyeH = [3.6, 3.6, 3.4, 2.4, 1.4][level - 1];
  return (
    <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden>
      <rect x="3" y="4" width="34" height="32" rx="12" fill="currentColor" opacity="0.14" />
      <ellipse cx="14.5" cy="17" rx="2.6" ry={eyeH} fill="currentColor" />
      <ellipse cx="25.5" cy="17" rx="2.6" ry={eyeH} fill="currentColor" />
      {level === 5
        ? <path d="M13 27q2.3 -2.5 4.6 0t4.6 0t4.6 0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        : <path d={`M13.5 ${26 - curve / 3}q6.5 ${curve} 13 0`} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />}
    </svg>
  );
}

export function Done() {
  const loc = useLocation() as { state?: { logId?: string } };
  const sessions = usePractice((s) => s.sessions);
  const audiogram = useProfile((p) => p.audiogram);
  const calm = useCalm();

  const log: SessionLog | undefined = sessions.find((s) => s.id === loc.state?.logId) ?? [...sessions].sort((a, b) => b.endedAt - a.endedAt)[0];
  if (!log) return <Navigate to="/" replace />;

  const sum = summarize(log);
  const pct = sum.items ? Math.round((sum.correctFirst / sum.items) * 100) : 0;
  const contrast = log.focus;
  const minutes = Math.max(1, Math.round((log.endedAt - log.startedAt) / 60_000));

  // the map before and after this session: what actually changed
  const before = phonemeMastery(sessions.filter((s) => s.id !== log.id && s.endedAt <= log.endedAt));
  const after = phonemeMastery(sessions.filter((s) => s.endedAt <= log.endedAt));
  const firstTime = sum.phonemes.filter((id) => !before[id]);
  const nowFamiliar = sum.phonemes.filter((id) => after[id]?.state === 'familiar' && before[id]?.state !== 'familiar');
  const focus = sum.phonemes.map((id) => LABEL.get(id)).filter((x): x is string => !!x);

  const rise = (d: number) => (calm ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay: d, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } });
  const when = new Date(log.endedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

  return (
    <main className={css.page}>
      <div className={css.inner}>
        <motion.header className={css.head} {...rise(0)}>
          <Doka state={pct >= 60 ? 'cheer' : 'resting'} size={88} />
          <div>
            <h1 className={css.title}>
              {pct >= 60 ? (
                <>
                  <em>{contrast}</em>{josa(contrast, '을', '를')}{' '}
                  <br />
                  <span className="num">{sum.items}</span>번 중 <span className="num">{sum.correctFirst}</span>번 구별했어요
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
              <span className="mono">{minutes}분</span>
              <span>{log.title}</span>
            </p>
            {pct < 60 && <p className={css.sub}>어려운 날의 기록도 내 소리 지도를 채워요.</p>}
          </div>
        </motion.header>

        <div className={css.grid}>
          <motion.section className={`${css.mapCard} sq`} aria-labelledby="map-h" {...rise(0.1)}>
            <div className={css.cardHead}>
              <h2 id="map-h">오늘 연습한 소리</h2>
              {(firstTime.length > 0 || nowFamiliar.length > 0) && (
                <span className={css.delta}>
                  <i aria-hidden />
                  {nowFamiliar.length > 0 ? `${list(nowFamiliar)} 익숙해짐` : `${list(firstTime)} 처음 연습`}
                </span>
              )}
            </div>
            <SoundMap mastery={after} audiogram={hearingLine(audiogram)} focus={focus} reveal />
          </motion.section>

          <div className={css.side}>
            <motion.dl className={css.stats} {...rise(0.25)}>
              <div><dt>문항</dt><dd className="mono">{sum.items}</dd></div>
              <div><dt>첫 시도</dt><dd className="mono">{pct}<small>%</small></dd></div>
              <div><dt>소리만 다시 맞힘</dt><dd className="mono">{sum.retestOk}<small>/{sum.retests}</small></dd></div>
            </motion.dl>

            <motion.p className={css.note} {...rise(0.32)}>
              {sum.confusion ? (
                <>
                  ‘{sum.confusion.answer}’가 ‘{sum.confusion.picked}’로 들린 적이 <b className="num">{sum.confusion.n}번</b> 있었어요.
                  다음에 이 둘이 나오면 답한 뒤 <b>비교해 듣기</b>로 나란히 들어 보세요.
                </>
              ) : (
                <>이번에는 헷갈린 짝이 없었어요. 다음에는 다른 목소리로도 들려 드려요.</>
              )}
            </motion.p>

            <motion.fieldset className={css.effort} {...rise(0.4)}>
              <legend>오늘 연습, 얼마나 힘들었나요?</legend>
              <div className={css.faces}>
                {EFFORT.map((label, i) => (
                  <label key={label} data-on={log.effort === i + 1 || undefined} data-level={i + 1}>
                    <input type="radio" name="effort" value={i + 1} checked={log.effort === i + 1} onChange={() => practiceActions.setEffort(log.id, (i + 1) as Effort)} className="visually-hidden" />
                    <EffortFace level={i + 1} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              {log.effort !== null && log.effort >= 4 && <p className={css.effortReply}>알려 줘서 고마워요. 힘든 날이 이어지면 나 › 프로필에서 하루 연습 시간을 줄여 보세요.</p>}
              {log.effort !== null && log.effort < 4 && <p className={css.effortReply}>기록해 두었어요. 기록 탭의 힘듦 흐름에 쌓여요.</p>}
            </motion.fieldset>

            <motion.div {...rise(0.48)}>
              <ButtonLink to="/" block viewTransition>홈으로</ButtonLink>
            </motion.div>
          </div>
        </div>
      </div>
    </main>
  );
}
