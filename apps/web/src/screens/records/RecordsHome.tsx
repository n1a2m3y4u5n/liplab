import { useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowsOut, FirstAid, NotePencil } from '@phosphor-icons/react';
import { SoundMap } from '../../components/SoundMap';
import { learner, mastery } from '../../data/mock';
import { CONTRASTS } from '../../data/curriculum';
import { MASTERED, TOTALS, WEEKS } from '../../data/history';
import { PhonemeDetail } from '../../components/records/PhonemeDetail';
import { CalendarPanel, EffortPanel, MasteredPanel, TransferPanel } from '../../components/records/Panels';
import { PageHead } from '../../components/ui/PageHead';
import page from '../../components/practice/page.module.css';
import css from './Records.module.css';

export function RecordsHome() {
  const reduce = useCalm();
  const [sel, setSel] = useState<string | null>(null);
  const ledger = [
    { k: '연습한 날', v: `${TOTALS.days}`, u: '일' },
    { k: '연습 시간', v: `${TOTALS.minutes}`, u: '분' },
    { k: '들은 문항', v: `${TOTALS.items}`, u: '개' },
    { k: '첫 시도 정답', v: `${Math.round((TOTALS.firstCorrect / TOTALS.items) * 100)}`, u: '%' },
    { k: '숙달한 대조', v: `${MASTERED.length}`, u: `/${CONTRASTS.length}` },
  ];
  return (
    <div className={page.page}>
      <PageHead
        title="기록"
        lead={<>지난 {WEEKS}주 동안 들은 소리와 연습한 날이에요. 점수보다 흐름을 봐요.</>}
        actions={<>
          <Link to="/records/notes" className={page.secondary} viewTransition><NotePencil size={18} aria-hidden />내 귀 노트</Link>
          <Link to="/records/report" className={page.secondary}><FirstAid size={18} aria-hidden />병원 갈 때 보여 주기</Link>
        </>}
      />

      <motion.dl className={css.ledger} {...enter(0, reduce)}>
        {ledger.map((l) => (
          <div key={l.k}><dt>{l.k}</dt><dd><span className="mono">{l.v}</span><small>{l.u}</small></dd></div>
        ))}
      </motion.dl>

      <motion.section className={`${css.mapCard} sq`} aria-labelledby="map-h" {...enter(1, reduce)}>
        <div className={css.mapMain}>
          <div className={page.blockHead}>
            <h2 id="map-h" className={css.h2}>내 소리 지도</h2>
            <Link to="/records/map" className={page.more} viewTransition><ArrowsOut size={16} aria-hidden />크게 보기</Link>
          </div>
          <SoundMap mastery={mastery} audiogram={learner.audiogram} selected={sel} onSelect={setSel} size="large" />
        </div>
        <div className={css.mapSide}>
          <PhonemeDetail id={sel} onClose={() => setSel(null)} onPick={setSel} />
        </div>
      </motion.section>

      <div className={css.panels}>
        <motion.div {...enter(2, reduce)}><CalendarPanel /></motion.div>
        <motion.div {...enter(3, reduce)}><MasteredPanel limit={6} /></motion.div>
        <motion.div {...enter(4, reduce)}><TransferPanel /></motion.div>
        <motion.div {...enter(5, reduce)}><EffortPanel /></motion.div>
      </div>
    </div>
  );
}
