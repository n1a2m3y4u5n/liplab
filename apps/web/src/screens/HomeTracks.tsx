import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { TrackIcon } from '../components/learn/TrackIcon';
import { TRACK_IDS, useLearn, type TrackId, type TrackView } from '../learn/tracks';
import type { Plan } from '../session/plan';
import css from './Home.module.css';

/**
 * 오늘 화면의 '다른 학습 고르기'(결정 0018): 학습 종류 넷을 같은 크기로. 종류마다 지금 단계, 다음 수업, 진도.
 * 듣기 진도는 단원의 소리 자료까지 읽어서, 첫 묶음 밖의 이 파일로 따로 불러온다.
 */

/* ── 학습 종류 고르기 ─────────────────────────────────── */

function TrackCard({ t, plan, recommended }: { t: TrackView; plan: Plan; recommended: boolean }) {
  const lv = t.levels[t.at]!;
  const next = t.id === 'listen' ? plan.step.title : t.next?.title;
  const pct = t.total ? Math.round((t.done / t.total) * 100) : 0;
  const doingPct = t.total ? Math.round((t.doing / t.total) * 100) : 0;
  return (
    <li>
      <Link to={`/practice?track=${t.id}`} className={css.track} data-track={t.id} viewTransition>
        <TrackIcon id={t.id} size={40} />
        <span className={css.trackBody}>
          <span className={css.trackName}>{t.name}{recommended && <span className={css.miniBadge}>추천</span>}</span>
          <span className={css.trackLevel}>{lv.n}단계 · {lv.title}</span>
          {next && <span className={css.trackNext}><span className="visually-hidden">다음 수업 </span>{next}</span>}
        </span>
        <span className={css.trackProg}>
          <span className={css.trackBar} aria-hidden><i style={{ width: `${pct}%` }} /><i data-p style={{ width: `${doingPct}%` }} /></span>
          <span className={css.trackCount}>
            {t.done === 0 && t.doing > 0 ? <>연습 중 <b className="num">{t.doing}</b></> : <><span className="visually-hidden">익숙해진 수업 </span><b className="num">{t.done}</b> / {t.total}</>}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default function HomeTracks({ motionProps }: { motionProps: object }) {
  const learn = useLearn();
  return (
    <motion.section className={css.choose} aria-labelledby="choose-title" {...motionProps}>
      <div className={css.sectionHead}>
        <h2 id="choose-title" className={css.sectionTitle}>다른 학습 고르기</h2>
        <p className={css.sectionSub}>추천과 상관없이 무엇이든 골라서 할 수 있어요</p>
      </div>
      <ul className={css.tracks}>
        {TRACK_IDS.map((id: TrackId) => <TrackCard key={id} t={learn.tracks[id]} plan={learn.plan} recommended={id === learn.recommended} />)}
      </ul>
    </motion.section>
  );
}

