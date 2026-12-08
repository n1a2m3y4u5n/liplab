import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { SoundMap } from '../../components/SoundMap';
import { learner, mastery, type Mastery } from '../../data/mock';
import { PHONEMES, BAND_LABEL, bandOf } from '../../data/phonemes';
import { PHONEME_SERIES, WEEKS } from '../../data/history';
import type { Band } from '../../components/Doka';
import { PhonemeDetail } from '../../components/records/PhonemeDetail';
import { Sparkline } from '../../components/charts/Sparkline';
import { BAND_VAR } from '../../components/charts/useWidth';
import { PageHead } from '../../components/ui/PageHead';
import page from '../../components/practice/page.module.css';
import css from './Records.module.css';

const STATE_LABEL: Record<Mastery, string> = { familiar: '익숙해요', practicing: '연습 중', new: '아직' };
type BandF = Band | 'all';
type StateF = Mastery | 'all';

export function RecordsMap() {
  const reduce = useCalm();
  const [sel, setSel] = useState<string | null>(null);
  const [band, setBand] = useState<BandF>('all');
  const [state, setState] = useState<StateF>('all');
  const [audio, setAudio] = useState(true);

  const shown = (id: string) => {
    const p = PHONEMES.find((x) => x.id === id)!;
    const st = mastery[id]?.state ?? 'new';
    return (band === 'all' || bandOf(p.hz) === band) && (state === 'all' || st === state);
  };
  const dimmed = useMemo(() => PHONEMES.filter((p) => !shown(p.id)).map((p) => p.id), [band, state]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => [...PHONEMES].sort((a, b) => a.hz - b.hz), []);
  const count = PHONEMES.length - dimmed.length;

  return (
    <div className={page.page}>
      <PageHead back={{ to: '/records', label: '기록' }} title="소리 지도 자세히" lead="말소리를 높낮이(가로)와 크기(세로)에 놓았어요. 점이 내 연습 상태예요." />
      <motion.div className={css.mapPage} {...enter(1, reduce)}>
        <div className={css.filters}>
          <div className={css.filterGroup}>
            <span id="f-band">높낮이</span>
            <div className={page.seg} role="radiogroup" aria-labelledby="f-band">
              {(['all', 'low', 'mid', 'high'] as BandF[]).map((b) => (
                <button key={b} type="button" role="radio" aria-checked={band === b} onClick={() => setBand(b)}>
                  {b !== 'all' && <i className={css.chipDot} style={{ background: BAND_VAR[b] }} aria-hidden />}
                  {b === 'all' ? '전체' : BAND_LABEL[b].replace(' 소리', '')}
                </button>
              ))}
            </div>
          </div>
          <div className={css.filterGroup}>
            <span id="f-state">상태</span>
            <div className={page.seg} role="radiogroup" aria-labelledby="f-state">
              {(['all', 'familiar', 'practicing', 'new'] as StateF[]).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={state === s} onClick={() => setState(s)}>
                  {s === 'all' ? '전체' : STATE_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className={css.toggle} aria-pressed={audio} onClick={() => setAudio(!audio)}>
            <i aria-hidden />청력 곡선 겹쳐 보기
          </button>
          <span className={css.shown} aria-live="polite"><b className="mono">{count}</b>/{PHONEMES.length}개 보는 중</span>
        </div>

        <div className={css.mapGrid}>
          <div className={css.bigMap}>
            <SoundMap mastery={mastery} audiogram={audio ? learner.audiogram : undefined} selected={sel} onSelect={setSel} dimmed={dimmed} size="large" />
            {audio && <p className={page.note}>빗금은 온보딩에서 입력한 청력 곡선보다 작은 소리, 즉 <b>들리기 어려울 수 있는 영역</b>이에요. 청력검사 결과를 대신하지 않아요.</p>}
          </div>
          <aside className={css.mapAside}>
            <div className={`${css.detailCard} sq`}>
              <PhonemeDetail id={sel} onClose={() => setSel(null)} onPick={setSel} />
            </div>
          </aside>
        </div>

        <section aria-labelledby="tbl-h" className={page.block}>
          <div className={page.blockHead}>
            <h2 id="tbl-h">소리별 기록</h2>
            <span className={page.meta}>낮은 소리부터 · 8주 첫 시도 정답</span>
          </div>
          <div className={`${css.tableWrap} sq`}>
            <table className={css.table}>
              <thead>
                <tr>
                  <th scope="col">소리</th>
                  <th scope="col" className={css.tHide}>높낮이</th>
                  <th scope="col" className={css.tHide}>상태</th>
                  <th scope="col" className={css.tSpark}>8주</th>
                  <th scope="col" className={css.tNum}>정답</th>
                  <th scope="col" className={css.tNum}>횟수</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const m = mastery[p.id] ?? { state: 'new' as Mastery, acc: 0, trials: 0 };
                  const b = bandOf(p.hz);
                  const series = PHONEME_SERIES[p.id] ?? [];
                  const on = sel === p.id;
                  return (
                    <tr key={p.id} aria-selected={on} data-dim={!shown(p.id) || undefined} onClick={() => setSel(on ? null : p.id)}>
                      <td>
                        <button type="button" className={css.tBtn} aria-pressed={on} aria-label={`${p.label} 자세히`} onClick={(e) => { e.stopPropagation(); setSel(on ? null : p.id); }}>
                          <span className={css.tGlyph} data-state={m.state} style={{ ['--c' as string]: BAND_VAR[b] }}>{p.label}</span>
                        </button>
                      </td>
                      <td className={`${css.tHide} mono`}>{p.hz.toLocaleString()} Hz</td>
                      <td className={css.tHide}>{STATE_LABEL[m.state]}</td>
                      <td className={css.tSpark}>
                        {series.some((s) => s.acc !== null) && m.state !== 'new'
                          ? <Sparkline points={series.map((s) => ({ x: s.w, y: s.acc, n: s.n }))} domain={[0, WEEKS - 1]} band={b} height={40} threshold={0.85} bare label={`${p.label} 8주 변화`} />
                          : <span className={css.shown}>기록 적음</span>}
                      </td>
                      <td className={css.tNum}>{m.state === 'new' || !m.trials ? '—' : `${Math.round(m.acc * 100)}%`}</td>
                      <td className={css.tNum}>{m.trials}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </motion.div>
    </div>
  );
}
