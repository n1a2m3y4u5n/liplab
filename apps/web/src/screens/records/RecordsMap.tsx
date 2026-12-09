import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { SoundMap } from '../../components/SoundMap';
import { PHONEMES, BAND_LABEL, bandOf } from '../../data/phonemes';
import type { Band } from '../../components/Doka';
import { PhonemeDetail } from '../../components/records/PhonemeDetail';
import { useRecords } from '../../components/records/useRecords';
import { Sparkline } from '../../components/charts/Sparkline';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { ButtonLink } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import { Switch } from '../../components/ui/Toggle';
import { todayPlan } from '../../session/plan';
import { MASTERY_RULE } from '../../state/records';
import { hearingLine, useProfile } from '../../state/profile';
import type { PhonemeMastery } from '../../state/practice';
import page from '../../components/practice/page.module.css';
import css from './Records.module.css';

type Mastery = PhonemeMastery['state'];
const STATE_LABEL: Record<Mastery, string> = { familiar: '익숙해요', practicing: '연습 중', new: '아직' };
type BandF = Band | 'all';
type StateF = Mastery | 'all';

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
  useEffect(() => {
    // phones and tablets put the detail under the map: bring it up; wide screens already show it beside the map
    const el = detailRef.current;
    if (sel && sel === asked && el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ block: 'start' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [band, setBand] = useState<BandF>('all');
  const [state, setState] = useState<StateF>('all');
  const [audio, setAudio] = useState(true);
  const stateOf = (id: string): Mastery => rec.stats[id]?.state ?? 'new';

  const shown = (id: string) => {
    const p = PHONEMES.find((x) => x.id === id)!;
    return (band === 'all' || bandOf(p.hz) === band) && (state === 'all' || stateOf(id) === state);
  };
  const dimmed = useMemo(() => PHONEMES.filter((p) => !shown(p.id)).map((p) => p.id), [band, state, rec]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => [...PHONEMES].sort((a, b) => a.hz - b.hz), []);
  const count = PHONEMES.length - dimmed.length;
  const weeks = rec.cal.weeks.length;
  const heard = Object.keys(rec.stats).length;
  const plan = todayPlan(profile, rec.sessions);

  return (
    <div className={page.page}>
      <PageHead
        back={{ to: '/me', label: '나' }}
        title="소리 지도 자세히"
        lead="말소리를 높낮이(가로)와 크기(세로)에 놓았어요. 점의 모양이 내 연습 상태예요."
        ledger={heard ? <>들은 소리 <b>{heard}</b>/{PHONEMES.length} · 익숙해요 <b>{rec.totals.familiar}</b> · 최근 <b>{weeks}</b>주</> : undefined}
      />
      <motion.div className={css.mapPage} {...enter(1, reduce)}>
        {heard === 0 && (
          <div className={`${css.mapEmpty} sq`}>
            <p><b>아직 연습한 소리가 없어요.</b> 듣기 연습을 마치면 들은 소리의 점이 채워지고, 아래 표에 소리마다 주별 정답이 쌓여요.</p>
            {profile.onboarded && plan.listening && <ButtonLink to="/session/today" variant="primary" size="md">첫 연습 {plan.minutes}분 시작</ButtonLink>}
          </div>
        )}
        <div className={css.filters}>
          <div className={css.filterGroup}>
            <span aria-hidden>높낮이</span>
            <Segmented label="높낮이" value={band} onChange={setBand}
              options={(['all', 'low', 'mid', 'high'] as BandF[]).map((b) => ({
                value: b,
                label: b === 'all' ? '전체' : BAND_LABEL[b].replace(' 소리', ''),
                icon: b === 'all' ? undefined : <i className={css.chipDot} style={{ background: BAND_VAR[b] }} aria-hidden />,
              }))} />
          </div>
          <div className={css.filterGroup}>
            <span aria-hidden>상태</span>
            <Segmented label="상태" value={state} onChange={setState}
              options={(['all', 'familiar', 'practicing', 'new'] as StateF[]).map((s) => ({ value: s, label: s === 'all' ? '전체' : STATE_LABEL[s] }))} />
          </div>
          {line ? (
            <span className={css.filterGroup}>
              <span aria-hidden>청력 곡선</span>
              <Switch checked={audio} onChange={setAudio} label="청력 곡선 겹쳐 보기" />
            </span>
          ) : (
            <Link to="/me/profile" className={page.more}>청력 곡선을 입력하면 겹쳐 볼 수 있어요</Link>
          )}
          <span className={css.shown} aria-live="polite"><b className="mono">{count}</b>/{PHONEMES.length}개 보는 중</span>
        </div>

        <div className={css.mapGrid}>
          <div className={css.bigMap}>
            <SoundMap mastery={rec.mastery} audiogram={audio ? line : undefined} selected={sel} onSelect={setSel} dimmed={dimmed} size="large" />
            {line && audio && <p className={page.note}>빗금은 입력한 청력 곡선보다 작은 소리, 즉 <b>들리기 어려울 수 있는 영역</b>이에요. 청력검사 결과를 대신하지 않아요.</p>}
          </div>
          <aside className={css.mapAside}>
            <div className={`${css.detailCard} sq`} ref={detailRef}>
              <PhonemeDetail id={sel} rec={rec} onClose={() => setSel(null)} onPick={setSel} />
            </div>
          </aside>
        </div>

        <section aria-labelledby="tbl-h" className={page.block}>
          <div className={page.blockHead}>
            <h2 id="tbl-h">소리별 기록</h2>
            <span className={page.meta}>낮은 소리부터 · 점선 = 기준 {pct(MASTERY_RULE.threshold)}%</span>
          </div>
          <div className={`${css.tableWrap} sq`}>
            <table className={css.table}>
              <thead>
                <tr>
                  <th scope="col">소리</th>
                  <th scope="col" className={css.tHide}>높낮이</th>
                  <th scope="col" className={css.tHide}>상태</th>
                  <th scope="col" className={css.tSpark}>주별 첫 시도</th>
                  <th scope="col" className={css.tNum}>최근 정답</th>
                  <th scope="col" className={css.tNum}>횟수</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const st = rec.stats[p.id];
                  const s = stateOf(p.id);
                  const b = bandOf(p.hz);
                  const series = rec.weekly[p.id] ?? [];
                  const on = sel === p.id;
                  return (
                    <tr key={p.id} aria-selected={on} data-dim={!shown(p.id) || undefined} onClick={() => setSel(on ? null : p.id)}>
                      <td>
                        <button type="button" className={css.tBtn} aria-pressed={on} aria-label={`${p.label} 자세히`} onClick={(e) => { e.stopPropagation(); setSel(on ? null : p.id); }}>
                          <span className={css.tGlyph} data-state={s} style={{ ['--c' as string]: BAND_VAR[b] }}>{p.label}</span>
                        </button>
                      </td>
                      <td className={`${css.tHide} mono`}>{p.hz.toLocaleString()} Hz</td>
                      <td className={css.tHide}>{STATE_LABEL[s]}</td>
                      <td className={css.tSpark}>
                        {series.length >= 2
                          ? <Sparkline points={series.map((x) => ({ x: x.w, y: x.acc, n: x.n }))} domain={[0, Math.max(1, weeks - 1)]} band={b} height={40} threshold={MASTERY_RULE.threshold} bare label={`${p.label} 주별 첫 시도 정답 ${series.map((x) => `${pct(x.acc)}%`).join(', ')}`} />
                          : <span className={css.shown}>{st ? '두 주 이상 쌓이면 보여요' : '—'}</span>}
                      </td>
                      <td className={css.tNum}>{st ? `${pct(st.est)}%` : '—'}</td>
                      <td className={css.tNum}>{st?.n ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className={page.note}>최근 정답은 최근 기록에 더 무게를 둔 첫 시도 정답률이에요. 이 값이 {pct(MASTERY_RULE.threshold)}% 이상이고, {MASTERY_RULE.minItems}번 이상, 목소리 {MASTERY_RULE.minTalkers}명 이상으로 들으면 ‘익숙해요’가 돼요.</p>
        </section>
      </motion.div>
    </div>
  );
}
