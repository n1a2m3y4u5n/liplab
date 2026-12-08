import { useEffect } from 'react';
import { Link } from 'react-router';
import { CaretLeft, Printer } from '@phosphor-icons/react';
import { SoundMap } from '../../components/SoundMap';
import { learner, mastery } from '../../data/mock';
import { PHONEMES, BAND_LABEL, bandOf } from '../../data/phonemes';
import { CONTRASTS } from '../../data/curriculum';
import { MASTERED, SESSIONS, START, SHORTENED_AT, TODAY, TOTALS, TOP_CONFUSIONS, TRANSFER, WEEKS, WEEK_LIST, fmtDot, wilson } from '../../data/history';
import { EffortTrend } from '../../components/charts/EffortTrend';
import { RangeCompare } from '../../components/charts/RangeCompare';
import { BAND_VAR } from '../../components/charts/useWidth';
import { earNotes, byDateDesc } from './notesStore';
import { MARKERS } from '../../components/records/Panels';
import css from './Report.module.css';

const ymd = (d: Date) => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
const STATE_LABEL = { familiar: '익숙함', practicing: '연습 중', new: '아직' } as const;

/** Print in the light palette whatever the screen theme is; restore afterwards. */
function usePrintLight() {
  useEffect(() => {
    const el = document.documentElement;
    let prev: string | undefined;
    const before = () => { prev = el.dataset.theme; el.dataset.theme = 'light'; };
    const after = () => { if (prev === undefined) delete el.dataset.theme; else el.dataset.theme = prev; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
}

export function Report() {
  usePrintLight();
  useEffect(() => { const t = document.title; document.title = `LIPLAB 연습 기록 ${ymd(TODAY)}`; return () => { document.title = t; }; }, []);
  const notes = earNotes.use((s) => s.notes);
  const keyDates = [...notes].sort(byDateDesc).filter((n) => n.kind === 'mapping' || n.kind === 'device').slice(0, 4);
  const rows = [...PHONEMES].sort((a, b) => a.hz - b.hz);
  const recent = TRANSFER.slice(-4);
  const tr = {
    trainK: recent.reduce((a, t) => a + t.trainOk, 0), trainN: recent.reduce((a, t) => a + t.trainN, 0),
    tK: recent.reduce((a, t) => a + t.tOk, 0), tN: recent.reduce((a, t) => a + t.tN, 0),
  };
  const rated = SESSIONS.filter((s) => s.effort !== null);
  const short = SESSIONS.find((s) => s.idx === SHORTENED_AT);

  return (
    <div className={css.screen}>
      <header className={css.toolbar}>
        <Link to="/records" className={css.tool}><CaretLeft size={18} weight="bold" aria-hidden />기록</Link>
        <p className={css.toolNote}>A4 한 장으로 인쇄하거나 PDF로 저장해서 보여 주세요.</p>
        <button type="button" className={css.print} onClick={() => window.print()}><Printer size={20} aria-hidden />인쇄 · PDF 저장</button>
      </header>

      <main className={css.sheetWrap}>
      <article className={css.sheet} aria-label="병원 갈 때 보여 주는 연습 기록">
        <header className={css.head}>
          <div>
            <p className={css.brand}>LIPLAB 연습 기록</p>
            <h1>{learner.name} <span>님의 듣기 연습 {WEEKS}주</span></h1>
          </div>
          <dl className={css.meta}>
            <div><dt>기간</dt><dd className="mono">{ymd(START)} – {ymd(TODAY)}</dd></div>
            <div><dt>만든 날</dt><dd className="mono">{ymd(TODAY)}</dd></div>
          </dl>
        </header>

        <p className={css.disclaimer}>
          <b>청력검사 결과가 아니에요.</b> LIPLAB 앱에서 한 듣기 연습의 기록이에요. 수치는 앱 안 연습 문항에서 나온 것이라 상담할 때 이야기 거리로만 봐 주세요.
        </p>

        <dl className={css.ledger}>
          <div><dt>연습한 날</dt><dd><span className="mono">{TOTALS.days}</span>일</dd></div>
          <div><dt>연습 시간</dt><dd><span className="mono">{TOTALS.minutes}</span>분</dd></div>
          <div><dt>들은 문항</dt><dd><span className="mono">{TOTALS.items}</span>개</dd></div>
          <div><dt>첫 시도 정답</dt><dd><span className="mono">{Math.round((TOTALS.firstCorrect / TOTALS.items) * 100)}</span>%</dd></div>
          <div><dt>숙달한 대조</dt><dd><span className="mono">{MASTERED.length}</span>/{CONTRASTS.length}</dd></div>
        </dl>

        <div className={css.cols}>
          <div className={css.stack}>
            <section className={css.sec}>
            <h2>소리 지도</h2>
            <div className={css.map}>
              <SoundMap mastery={mastery} audiogram={learner.audiogram} compact caption={false} />
            </div>
            <p className={css.small}>가로는 소리 높낮이, 세로는 크기예요. 빗금은 앱에 입력한 청력 곡선보다 작은 소리예요. 채운 점은 익숙한 소리, 테두리 점은 연습 중이에요.</p>
            </section>

            <section className={css.sec}>
            <h2>자주 헷갈린 짝</h2>
            <ol className={css.pairs}>
              {TOP_CONFUSIONS.slice(0, 5).map((c) => {
                const a = PHONEMES.find((p) => p.id === c.a)!;
                const b = PHONEMES.find((p) => p.id === c.b)!;
                return <li key={`${c.a}${c.b}`}><b>{a.label} ↔ {b.label}</b><span className="mono">{c.n}번</span></li>;
              })}
            </ol>
            </section>

          </div>
          <section className={css.sec}>
            <h2>소리별 첫 시도 정답 <small>8주</small></h2>
            <table className={css.table}>
              <thead><tr><th>소리</th><th>영역</th><th className={css.r}>횟수</th><th>정답 (95% 범위)</th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const m = mastery[p.id];
                  const b = bandOf(p.hz);
                  const k = Math.round(m.acc * m.trials);
                  const [lo, hi] = wilson(k, m.trials);
                  const has = m.state !== 'new' && m.trials > 0;
                  return (
                    <tr key={p.id}>
                      <td><b>{p.label}</b></td>
                      <td><i className={css.bandDot} style={{ background: BAND_VAR[b] }} />{BAND_LABEL[b].replace(' 소리', '')}</td>
                      <td className={`${css.r} mono`}>{m.trials}</td>
                      <td>
                        {has ? (
                          <span className={css.bar}>
                            <span className={css.barTrack}>
                              <i className={css.barRange} style={{ left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }} />
                              <i className={css.barDot} style={{ left: `${m.acc * 100}%` }} />
                            </span>
                            <span className="mono">{Math.round(m.acc * 100)}%</span>
                          </span>
                        ) : <span className={css.muted}>{STATE_LABEL.new} · 기록 적음</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>

        <div className={css.cols}>
          <section className={css.sec}>
            <h2>힘듦 (1–5, 스스로 평가)</h2>
            <EffortTrend sessions={SESSIONS} weeks={WEEK_LIST} markers={MARKERS} adjustedAt={SHORTENED_AT} height={124} />
            <p className={css.small}>{rated.length}번 평가. {short ? `${fmtDot(short.date)}에 힘든 날이 이어져 연습 시간을 줄였어요.` : ''}</p>
          </section>
          <section className={css.sec}>
            <h2>처음 듣는 목소리·낱말 <small>최근 4주</small></h2>
            <RangeCompare rows={[
              { id: 'train', label: '연습한 것', sub: '', k: tr.trainK, n: tr.trainN, tone: 'quiet' },
              { id: 'transfer', label: '처음 듣는 것', sub: '', k: tr.tK, n: tr.tN, tone: 'ink' },
            ]} />
            <p className={css.small}>처음 듣는 문항은 {tr.tN}개뿐이라 범위가 넓어요. 차이를 단정하지 않아요.</p>
          </section>
        </div>

        <div className={css.cols}>
          <section className={css.sec}>
            <h2>기기·조절 날짜 <small>내 귀 노트</small></h2>
            {keyDates.length ? (
              <ul className={css.keys}>{keyDates.map((n) => <li key={n.id}><span className="mono">{n.date.replace(/-/g, '.')}</span>{n.title}</li>)}</ul>
            ) : <p className={css.small}>적어 둔 날짜가 없어요.</p>}
          </section>
          <section className={css.ask}>
            <h2>물어보고 싶은 것</h2>
            <div className={css.lines} aria-hidden><i /><i /><i /></div>
          </section>
        </div>

        <footer className={css.foot}>
          <span>LIPLAB · 연습 기록 요약</span>
          <span>숙달 기준: 최근 첫 시도 85% 이상 · 12번 · 목소리 2명 · 2일 이상</span>
        </footer>
      </article>
      </main>
    </div>
  );
}
