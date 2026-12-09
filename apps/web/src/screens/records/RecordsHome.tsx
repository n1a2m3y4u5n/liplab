import { useState } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowsOut, ChartLineUp, FirstAid, Gauge, NotePencil, Smiley, Waveform } from '@phosphor-icons/react';
import { Doka } from '../../components/Doka';
import { SoundMap } from '../../components/SoundMap';
import { PhonemeDetail } from '../../components/records/PhonemeDetail';
import { CalendarPanel, EffortPanel, FamiliarPanel, LifePanel, NoisePanel, SessionsPanel } from '../../components/records/Panels';
import { useNoteMarkers, useRecords } from '../../components/records/useRecords';
import { ButtonLink } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { Row, Rows } from '../../components/ui/Row';
import { TickMeter } from '../../components/ui/TickMeter';
import { enter, useCalm } from '../../components/ui/useCalm';
import { PHONEMES } from '../../data/phonemes';
import { fmtDay } from '../../lib/dates';
import { pctOf } from '../../lib/stats';
import { todayPlan } from '../../session/plan';
import { hearingLine, useProfile } from '../../state/profile';
import type { Totals } from '../../state/records';
import page from '../../components/practice/page.module.css';
import css from './Records.module.css';

/** Totals in one hairline row. `null` draws the same row unfilled (the empty state's preview). */
function Ledger({ t }: { t: Totals | null }) {
  const cells = [
    { k: '연습한 날', v: t?.days ?? null, u: '일', tone: 'sky', icon: 'calendar' },
    { k: '연습 시간', v: t?.minutes ?? null, u: '분', tone: 'mint', icon: 'headphone' },
    { k: '들은 문항', v: t?.items ?? null, u: '개', tone: 'peach', icon: 'speaker' },
    { k: '첫 시도 정답', v: t ? pctOf(t.firstCorrect, t.items) : null, u: '%', tone: 'lemon', icon: 'check' },
    { k: '익숙해진 소리', v: t?.familiar ?? null, u: `/${PHONEMES.length}`, tone: 'brand', icon: 'sparkles' },
  ];
  return (
    <dl className={css.ledger}>
      {cells.map((l) => (
        <div key={l.k} data-tone={l.tone}>
          <dt>{l.k}</dt>
          <dd>{l.v === null ? <span className="num" data-empty>—</span> : <><span className="num">{l.v}</span><small>{l.u}</small></>}</dd>
          <img src={`/f3d/${l.icon}.webp`} alt="" width={44} height={44} loading="lazy" />
          {l.tone === 'brand' && t && <span className={css.famBar} aria-hidden><i style={{ width: `${(t.familiar / PHONEMES.length) * 100}%` }} /></span>}
        </div>
      ))}
    </dl>
  );
}

/** No practice yet: what this page will hold, shown as the empty ledger it will fill, and the one way to start. */
function Empty({ reduce }: { reduce: boolean }) {
  const profile = useProfile((p) => p);
  const plan = todayPlan(profile, []);
  return (
    <motion.section className={`${css.empty} sq`} aria-labelledby="rec-empty-h" {...enter(0, reduce)}>
      <Doka state="watching" size={64} band={plan.step.freq} />
      <div className={css.emptyText}>
        <h2 id="rec-empty-h">아직 연습 기록이 없어요</h2>
        <p>연습을 한 번 마칠 때마다 날짜와 시간, 들은 소리, 첫 시도에 맞힌 비율이 이 화면에 쌓여요. 예시 숫자 없이, 내가 한 연습만 보여 줘요.</p>
        {profile.onboarded
          ? <ButtonLink to="/session/today" variant="primary">{plan.listening ? `첫 연습 ${plan.minutes}분 시작` : `듣기 연습 ${plan.minutes}분 해 보기`}</ButtonLink>
          : <ButtonLink to="/welcome" variant="primary">내 시작점 3분 만들기</ButtonLink>}
      </div>
      <div className={css.emptyPreview} aria-hidden>
        <span>첫 연습을 마치면 여기에 채워져요</span>
        <Ledger t={null} />
      </div>
    </motion.section>
  );
}

/** The panels that appear once there is practice, listed with what fills them (empty state only). */
function Upcoming() {
  return (
    <section className={`${page.card} ${css.upcoming} sq`} aria-labelledby="up-h">
      <h2 id="up-h" className={css.h2}>기록이 쌓이면 보이는 것</h2>
      <Rows framed={false}>
        <Row icon={<ChartLineUp size={20} />} title="익숙해진 소리" description="한 소리를 목소리 두 명 이상으로 8번 넘게 듣고 최근 정답이 85%를 넘으면 날짜와 함께 올라와요." value={<TickMeter value={0} total={PHONEMES.length} size="sm" label={`익숙해진 소리 ${PHONEMES.length}개 중 0개`} />} />
        <Row icon={<Smiley size={20} />} title="힘듦" description="연습을 마치고 고른 힘듦(1–5)이 점으로 이어져요." />
        <Row icon={<Waveform size={20} />} title="연습 기록" description="연습마다 무엇을, 몇 분, 몇 문항 들었는지 한 줄씩 남아요." />
        <Row icon={<Gauge size={20} />} title="연습과 실생활" description="실생활 체크에 적은 느낌을 같은 주의 연습 옆에 나란히 놓아요." to="/reallife" />
      </Rows>
    </section>
  );
}

export function RecordsHome() {
  const reduce = useCalm();
  const rec = useRecords();
  const audiogram = useProfile((p) => p.audiogram);
  const dailyGoal = useProfile((p) => p.minutes);
  const markers = useNoteMarkers(rec.cal);
  const [sel, setSel] = useState<string | null>(null);
  const empty = rec.sessions.length === 0;
  const since = rec.totals.firstAt ? fmtDay(new Date(rec.totals.firstAt)) : null;
  const weeks = rec.cal.weeks.length;

  return (
    <div className={page.page}>
      <PageHead
        title="기록"
        lead={empty
          ? <>연습한 날, 들은 소리, 헷갈린 짝이 이 기기에 쌓여요. 점수보다 흐름을 봐요.</>
          : <>{since} 첫 연습부터{weeks > 1 ? ` 최근 ${weeks}주` : ' 이번 주'} 동안 들은 소리와 연습한 날이에요. 점수보다 흐름을 봐요.</>}
        actions={<>
          <ButtonLink to="/records/notes" variant="secondary" size="md" icon={<NotePencil size={18} aria-hidden />} viewTransition>내 귀 노트</ButtonLink>
          <ButtonLink to="/records/report" variant="secondary" size="md" icon={<FirstAid size={18} aria-hidden />}>병원 갈 때 보여 주기</ButtonLink>
        </>}
      />

      {empty ? <Empty reduce={reduce} /> : <motion.div {...enter(0, reduce)}><Ledger t={rec.totals} /></motion.div>}

      <motion.section className={`${css.mapCard} sq`} aria-labelledby="map-h" {...enter(1, reduce)}>
        <div className={css.mapMain}>
          <div className={page.blockHead}>
            <h2 id="map-h" className={css.h2}>내 소리 지도</h2>
            <Link to="/records/map" className={page.more} viewTransition><ArrowsOut size={16} aria-hidden />크게 보기</Link>
          </div>
          <SoundMap mastery={rec.mastery} audiogram={hearingLine(audiogram)} selected={sel} onSelect={setSel} size="large" />
          {empty && <p className={page.note}>연습한 소리부터 점이 채워져요. 지금은 모든 점이 비어 있어요. 점을 누르면 그 소리를 어느 단계에서 듣는지 보여요.</p>}
        </div>
        <div className={css.mapSide}>
          <PhonemeDetail id={sel} rec={rec} onClose={() => setSel(null)} onPick={setSel} />
        </div>
      </motion.section>

      {empty ? (
        <div className={css.panels}>
          <motion.div {...enter(2, reduce)}><CalendarPanel rec={rec} dailyGoal={dailyGoal} markers={markers} /></motion.div>
          <motion.div {...enter(3, reduce)}><Upcoming /></motion.div>
        </div>
      ) : (
        // wide: two stacked columns so panels of different heights don't leave holes; phone: the same order, one column
        <div className={css.panels}>
          <div className={css.panelCol}>
            <motion.div {...enter(2, reduce)}><CalendarPanel rec={rec} dailyGoal={dailyGoal} markers={markers} /></motion.div>
            <motion.div {...enter(4, reduce)}><SessionsPanel rec={rec} /></motion.div>
            <motion.div {...enter(6, reduce)}><LifePanel rec={rec} /></motion.div>
          </div>
          <div className={css.panelCol}>
            <motion.div {...enter(3, reduce)}><FamiliarPanel rec={rec} /></motion.div>
            <motion.div {...enter(5, reduce)}><EffortPanel rec={rec} markers={markers} /></motion.div>
            {rec.rows.some((r) => r.noisy > 0) && <motion.div {...enter(7, reduce)}><NoisePanel rec={rec} /></motion.div>}
          </div>
        </div>
      )}
    </div>
  );
}
