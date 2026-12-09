import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { SoundMap } from '../../components/SoundMap';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { PhonemeDetail } from '../../components/records/PhonemeDetail';
import { useRecords } from '../../components/records/useRecords';
import { Sparkline } from '../../components/charts/Sparkline';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { ButtonLink } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Segmented';
import { Switch } from '../../components/ui/Toggle';
import { todayPlan } from '../../session/plan';
import { MASTERY_RULE } from '../../state/records';
import { hearingLine, useProfile } from '../../state/profile';
import type { PhonemeMastery } from '../../state/practice';
import { Head } from './parts';
import css from './Records.module.css';
import dx from './Detail.module.css';

type Mastery = PhonemeMastery['state'];
const STATE_LABEL: Record<Mastery, string> = { familiar: '익숙해요', practicing: '연습 중', new: '아직' };
type StateF = Mastery | 'all';

/**
 * 소리 지도 자세히(결정 0017, 0020): 휴대폰 첫 화면에 지도가 먼저 보인다. 조작은 지도 아래 한 줄(상태 고르기, 청력도 겹치기).
 * PC는 지도 옆에 고른 소리(안 골랐으면 자주 바꿔 들은 짝) 판이 따라 내려온다. 소리별 기록은 들은 소리만 줄로, 아직 안 들은
 * 소리는 한 줄로 묶는다.
 */
export function RecordsMap() {
  const reduce = useCalm();
  const rec = useRecords();
  const profile = useProfile((p) => p);
  const line = hearingLine(profile.audiogram);
  // ?s=<id>: a sound tapped on 나's map opens here already selected
  const [q] = useSearchParams();
  const asked = q.get('s');
  const [sel, setSel] = useState<string | null>(() => (asked && PHONEMES.some((p) => p.id === asked) ? asked : null));
  const detailRef = useRef<HTMLDivElement>(null);
  const bringDetail = () => {
    const el = detailRef.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  };
  useEffect(() => {
    // a sound asked for by the link: bring its detail up (it sits under the map)
    if (sel && sel === asked) bringDetail();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [state, setState] = useState<StateF>('all');
  const [audio, setAudio] = useState(true);
  const stateOf = (id: string): Mastery => rec.stats[id]?.state ?? 'new';
  const shown = (id: string) => state === 'all' || stateOf(id) === state;
  const dimmed = useMemo(() => PHONEMES.filter((p) => !shown(p.id)).map((p) => p.id), [state, rec]); // eslint-disable-line react-hooks/exhaustive-deps
  const sorted = useMemo(() => [...PHONEMES].sort((a, b) => a.hz - b.hz), []);
  const heardRows = sorted.filter((p) => rec.stats[p.id]);
  const unheard = sorted.filter((p) => !rec.stats[p.id]);
  const weeks = rec.cal.weeks.length;
  const heard = heardRows.length;
  const familiar = rec.totals.familiar;
  const plan = todayPlan(profile, rec.sessions);
  const pick = (id: string | null) => { setSel(id); if (id) window.setTimeout(bringDetail, 0); };

  return (
    <div className={css.page}>
      <Head
        back={{ to: '/me', label: '나' }}
        title="내 소리 지도"
        line={heard
          ? <>말소리 {PHONEMES.length}개 중 <b>{familiar}개</b>가 익숙해졌어요. 점을 누르면 자세히 봐요.</>
          : '말소리 20개를 높낮이와 크기에 놓았어요. 연습한 소리부터 점이 채워져요.'}
      />
      <div className={css.mapGrid}>
        <motion.section className={css.mapFig} aria-label="소리 지도" {...enter(0, reduce)}>
          {heard === 0 && (
            <div className={`${css.mapEmpty} ${dx.mapEmpty} sq`}>
              <p><b>아직 연습한 소리가 없어요.</b> 연습하면 점이 채워져요.</p>
              {profile.onboarded && plan.listening && <ButtonLink to="/session/today" variant="primary" size="md">첫 연습 {plan.minutes}분 시작</ButtonLink>}
            </div>
          )}
          <SoundMap mastery={rec.mastery} audiogram={audio ? line : undefined} selected={sel} onSelect={pick} dimmed={dimmed} size="large" caption={false} axis="words" />
          <ul className={css.legend} aria-hidden>
            <li><i data-k="familiar" />익숙해요</li>
            <li><i data-k="practicing" />연습 중</li>
            <li><i data-k="new" />아직</li>
            {line && audio && <li><i data-k="hatch" />들리기 어려울 수 있는 곳</li>}
          </ul>
          <div className={css.controls}>
            <Segmented label="보일 소리" value={state} onChange={setState}
              options={(['all', 'familiar', 'practicing', 'new'] as StateF[]).map((s) => ({ value: s, label: s === 'all' ? '전체' : STATE_LABEL[s] }))} />
            {line ? (
              <span className={css.overlay}>
                <span aria-hidden>내 청력도</span>
                <Switch checked={audio} onChange={setAudio} label="내 청력도 겹쳐 보기" />
              </span>
            ) : (
              <Link to="/me/profile" className={css.profileLink}>청력도를 넣으면 겹쳐 볼 수 있어요</Link>
            )}
          </div>
          {line && audio && <p className={dx.note}>빗금은 앱의 예상이에요. 청력검사가 아니에요.</p>}
        </motion.section>

        <div className={`${css.detailCard} sq`} ref={detailRef}>
          <PhonemeDetail id={sel} rec={rec} onClose={() => setSel(null)} onPick={pick} />
        </div>
      </div>

      <section aria-labelledby="tbl-h" className={`${css.section} ${css.tableSec}`}>
        <div className={css.secHead}>
          <h2 id="tbl-h">소리별 기록</h2>
          <span>들은 소리 {heard}개, 낮은 소리부터</span>
        </div>
        {heardRows.length > 0 && (
          <div className={css.tableWrap}>
            <table className={css.table}>
              <thead>
                <tr>
                  <th scope="col">소리</th>
                  <th scope="col" className={css.tHide}>상태</th>
                  <th scope="col" className={css.tSpark}>주별 흐름</th>
                  <th scope="col" className={css.tNum}>처음에 바로 맞힘</th>
                </tr>
              </thead>
              <tbody>
                {heardRows.map((p) => {
                  const st = rec.stats[p.id]!;
                  const s = stateOf(p.id);
                  const b = bandOf(p.hz);
                  const series = rec.weekly[p.id] ?? [];
                  const on = sel === p.id;
                  return (
                    <tr key={p.id} aria-selected={on} data-dim={!shown(p.id) || undefined} onClick={() => pick(on ? null : p.id)}>
                      <td>
                        <button type="button" className={css.tBtn} aria-pressed={on} aria-label={`${p.label} 자세히`} onClick={(e) => { e.stopPropagation(); pick(on ? null : p.id); }}>
                          <span className={css.tGlyph} data-state={s} style={{ ['--c' as string]: BAND_VAR[b] }}>{p.label}</span>
                        </button>
                      </td>
                      <td className={`${css.tHide} ${css.tState}`}>{STATE_LABEL[s]}</td>
                      <td className={css.tSpark}>
                        {series.length >= 2
                          ? <Sparkline points={series.map((x) => ({ x: x.w, y: x.acc, n: x.n }))} domain={[0, Math.max(1, weeks - 1)]} band={b} height={40} threshold={MASTERY_RULE.threshold} bare label={`${p.label} 주별 처음에 바로 맞힘 ${series.map((x) => `${pct(x.acc)}%`).join(', ')}`} />
                          : <span className={css.dim}>두 주 쌓이면 보여요</span>}
                      </td>
                      <td className={css.tNum}>{pct(st.est)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {unheard.length > 0 && (
          <p className={`${css.rest} ${dx.rest}`}>
            <b>아직 듣지 않은 소리 {unheard.length}개</b> <span>{unheard.map((p) => p.label).join(' ')}</span>
          </p>
        )}
        <p className={dx.note}>‘익숙해요’ 기준: 처음에 바로 맞힘 {pct(MASTERY_RULE.threshold)}% 넘기, 여러 목소리</p>
      </section>
    </div>
  );
}
