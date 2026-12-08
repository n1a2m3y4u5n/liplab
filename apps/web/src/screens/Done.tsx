import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { motion, useReducedMotion } from 'motion/react';
import { Doka } from '../components/Doka';
import { SoundMap } from '../components/SoundMap';
import { learner, mastery } from '../data/mock';
import type { Outcome } from '../session/useSession';
import css from './Done.module.css';

const EFFORT = ['아주 편했어요', '편했어요', '보통이에요', '힘들었어요', '아주 힘들었어요'];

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
  const loc = useLocation() as { state?: { stats?: { items: number; correctFirst: number; retests: number; retestOk: number }; outcomes?: Outcome[] } };
  const stats = loc.state?.stats ?? { items: 12, correctFirst: 9, retests: 3, retestOk: 2 };
  const reduce = useReducedMotion();
  const [effort, setEffort] = useState<number | null>(null);
  const pct = stats.items ? Math.round((stats.correctFirst / stats.items) * 100) : 0;

  // reflect today's practice on the map (prototype: nudge ㅅ ㅈ ㅊ upward)
  const updated = {
    ...mastery,
    s: { ...mastery.s, acc: Math.min(0.95, mastery.s.acc + 0.08), trials: mastery.s.trials + 4 },
    j: { ...mastery.j, acc: Math.min(0.95, mastery.j.acc + 0.06), trials: mastery.j.trials + 4 },
    ch: { state: 'practicing' as const, acc: 0.55, trials: 10 },
  };

  const rise = (d: number) => (reduce ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay: d, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } });

  return (
    <main className={css.page}>
      <div className={css.inner}>
        <motion.header className={css.head} {...rise(0)}>
          <Doka state="cheer" size={88} />
          <div>
            <p className={css.kicker}>오늘 연습을 마쳤어요</p>
            <h1 className={css.title}>
              {pct >= 60 ? (
                <>첫소리 <em>ㅅ·ㅈ·ㅊ</em>을<br /><span className="num">{stats.items}</span>번 중 <span className="num">{stats.correctFirst}</span>번 구별했어요</>
              ) : (
                <>오늘은 <em>ㅅ·ㅈ·ㅊ</em>이<br />조금 어려웠어요</>
              )}
            </h1>
            {pct < 60 && <p className={css.sub}>괜찮아요. 다음 연습은 앱이 한 단계 쉽게 맞출게요.</p>}
          </div>
        </motion.header>

        <div className={css.grid}>
          <motion.section className={`${css.mapCard} sq`} aria-labelledby="map-h" {...rise(0.1)}>
            <div className={css.cardHead}>
              <h2 id="map-h">오늘 바뀐 내 소리 지도</h2>
              <span className={css.delta}><i aria-hidden />ㅊ 처음 연습</span>
            </div>
            <SoundMap mastery={updated} audiogram={learner.audiogram} focus={['ㅅ', 'ㅈ', 'ㅊ']} reveal />
          </motion.section>

          <div className={css.side}>
            <motion.dl className={css.stats} {...rise(0.25)}>
              <div><dt>문항</dt><dd className="mono">{stats.items}</dd></div>
              <div><dt>첫 시도</dt><dd className="mono">{pct}<small>%</small></dd></div>
              <div><dt>소리만 다시 맞힘</dt><dd className="mono">{stats.retestOk}<small>/{stats.retests}</small></dd></div>
            </motion.dl>

            <motion.p className={css.note} {...rise(0.32)}>
              {pct >= 60
                ? <>‘사’와 ‘자’는 아직 자주 헷갈려요. 내일은 이 둘을 <b>천천히 들려 드리고</b>, 남성 목소리로도 연습해요.</>
                : <>내일은 보기를 <b>두 개로 줄이고</b>, 더 크게 다른 ‘사’와 ‘차’부터 다시 시작해요.</>}
            </motion.p>

            <motion.fieldset className={css.effort} {...rise(0.4)}>
              <legend>오늘 연습, 얼마나 힘들었나요?</legend>
              <div className={css.faces}>
                {EFFORT.map((label, i) => (
                  <label key={label} data-on={effort === i + 1 || undefined} data-level={i + 1}>
                    <input type="radio" name="effort" value={i + 1} checked={effort === i + 1} onChange={() => setEffort(i + 1)} className="visually-hidden" />
                    <EffortFace level={i + 1} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              {effort !== null && effort >= 4 && <p className={css.effortReply}>알려 줘서 고마워요. 다음 연습은 조금 더 짧고 조용하게 시작할게요.</p>}
              {effort !== null && effort < 4 && <p className={css.effortReply}>좋아요. 지금 속도로 이어 갈게요.</p>}
            </motion.fieldset>

            <motion.div {...rise(0.48)}>
              <Link to="/" className={`${css.home} sq`} viewTransition>홈으로</Link>
            </motion.div>
          </div>
        </div>
      </div>
    </main>
  );
}
