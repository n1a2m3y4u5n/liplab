import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretLeft, Printer } from '@phosphor-icons/react';
import { SoundMap } from '../../components/SoundMap';
import { PHONEMES, BAND_LABEL, bandOf } from '../../data/phonemes';
import { EffortTrend } from '../../components/charts/EffortTrend';
import { BAND_VAR } from '../../components/charts/useWidth';
import { useLearnerLabel, useNoteMarkers, useRecords } from '../../components/records/useRecords';
import { Button } from '../../components/ui/Button';
import { fmtDot, fmtYmd, fromIso } from '../../lib/dates';
import { pctOf, wilson } from '../../lib/stats';
import { MASTERY_RULE, VOICE_LABEL, effortMean, snrHistory, stepOf, voiceStats } from '../../state/records';
import { hearingLine, useProfile } from '../../state/profile';
import { RATING_LABEL, SITUATIONS, useRealLife } from '../../state/reallife';
import { byDateDesc, useEarNotes } from '../../state/notes';
import css from './Report.module.css';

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

const signed = (db: number) => `${db > 0 ? '+' : db < 0 ? '−' : ''}${Math.abs(Math.round(db))}`;

type RateRow = { id: string; name: ReactNode; sub: ReactNode; n: number; k: number };

/** First-try accuracy rows: count, then the raw rate with its 95% Wilson range on a 0–100% track. */
function RateTable({ label, rows }: { label: string; rows: RateRow[] }) {
  const withSub = rows.some((r) => r.sub);
  return (
    <table className={css.table}>
      <thead><tr><th>{label}</th>{withSub && <th>영역</th>}<th className={css.r}>횟수</th><th>정답 (95% 범위)</th></tr></thead>
      <tbody>
        {rows.map((r) => {
          const [lo, hi] = wilson(r.k, r.n);
          const acc = r.n ? r.k / r.n : 0;
          return (
            <tr key={r.id}>
              <td>{r.name}</td>
              {withSub && <td>{r.sub}</td>}
              <td className={`${css.r} mono`}>{r.n}</td>
              <td>
                <span className={css.bar}>
                  <span className={css.barTrack}>
                    <i className={css.barRange} style={{ left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }} />
                    <i className={css.barDot} style={{ left: `${acc * 100}%` }} />
                  </span>
                  <span className="mono">{Math.round(acc * 100)}%</span>
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * One A4 sheet to bring to the audiologist: only what the learner actually did, from this device's log.
 * With no practice yet it still prints the device dates and the question lines, and says plainly what will fill it.
 */
export function Report() {
  usePrintLight();
  const rec = useRecords();
  const label = useLearnerLabel();
  const audiogram = useProfile((p) => p.audiogram);
  const notes = useEarNotes((s) => s.notes);
  const checkins = useRealLife((s) => s.entries);
  const markers = useNoteMarkers(rec.cal);
  const today = new Date(rec.now);
  useEffect(() => { const t = document.title; document.title = `립랩 연습 기록 ${fmtYmd(today)}`; return () => { document.title = t; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const t = rec.totals;
  const empty = t.sessions === 0;
  const lips = rec.rows.filter((r) => r.track === 'lips').length;
  const keyDates = [...notes].sort(byDateDesc).filter((n) => n.kind === 'mapping' || n.kind === 'device').slice(0, 4);
  const life = [...checkins].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
  const rows = [...PHONEMES].sort((a, b) => a.hz - b.hz).filter((p) => rec.stats[p.id]);
  const unheard = PHONEMES.filter((p) => !rec.stats[p.id]).sort((a, b) => a.hz - b.hz);
  const voices = voiceStats(rec.sessions);
  const effort = effortMean(rec.rows, 99);
  const pts = rec.rows.filter((r): r is typeof r & { idx: number } => r.idx !== null);
  const snr = snrHistory(rec.sessions, rec.cal);
  const first = pctOf(t.firstCorrect, t.items);
  const weeks = rec.cal.weeks.length;

  const dates = (
    <section className={css.sec}>
      <h2>기기·조절 날짜 <small>내 귀 노트</small></h2>
      {keyDates.length ? (
        <ul className={css.keys}>{keyDates.map((n) => <li key={n.id}><span className="mono">{fmtYmd(fromIso(n.date))}</span>{n.title}</li>)}</ul>
      ) : <p className={css.small}>적어 둔 날짜가 없어요. 내 귀 노트에 기기나 조절 날짜를 적으면 여기에 들어가요.</p>}
    </section>
  );
  const lifeSec = life.length > 0 && (
    <section className={css.sec}>
      <h2>실생활 체크 <small>스스로 적은 느낌</small></h2>
      <ul className={css.keys}>{life.map((e) => <li key={e.at}><span className="mono">{fmtDot(new Date(e.at))}</span>{SITUATIONS[e.situation].label} · {RATING_LABEL[e.rating]}</li>)}</ul>
    </section>
  );
  const ask = (
    <section className={css.ask}>
      <h2>물어보고 싶은 것</h2>
      <div className={css.lines} aria-hidden><i /><i /><i /></div>
    </section>
  );

  return (
    <div className={css.screen}>
      <header className={css.toolbar}>
        <Link to="/records" className={css.tool}><CaretLeft size={18} weight="bold" aria-hidden />기록</Link>
        <p className={css.toolNote}>A4 한 장으로 인쇄하거나 PDF로 저장해서 보여 주세요.</p>
        <Button variant="primary" size="md" icon={<Printer size={20} aria-hidden />} onClick={() => window.print()}>인쇄 · PDF 저장</Button>
      </header>

      <main className={css.sheetWrap}>
      <article className={css.sheet} aria-label="병원 갈 때 보여 주는 연습 기록">
        <header className={css.head}>
          <div>
            <p className={css.brand}>립랩 연습 기록</p>
            <h1>{label ? <>{label} <span>님의 듣기 연습</span></> : '듣기 연습 기록'}</h1>
          </div>
          <dl className={css.meta}>
            <div><dt>기간</dt><dd className="mono">{t.firstAt ? `${fmtYmd(new Date(t.firstAt))} – ${fmtYmd(today)}` : '아직 연습 전'}</dd></div>
            <div><dt>만든 날</dt><dd className="mono">{fmtYmd(today)}</dd></div>
          </dl>
        </header>

        <p className={css.disclaimer}>
          <b>청력검사 결과가 아니에요.</b> 립랩 앱에서 한 듣기 연습의 기록이에요. 수치는 앱 안 연습 문항에서 나온 것이라 상담할 때 이야기 거리로만 봐 주세요.
        </p>

        <dl className={css.ledger}>
          <div><dt>연습한 날</dt><dd>{empty ? <span className={css.muted}>—</span> : <><span className="mono">{t.days}</span>일</>}</dd></div>
          <div><dt>연습 시간</dt><dd>{empty ? <span className={css.muted}>—</span> : <><span className="mono">{t.minutes}</span>분</>}</dd></div>
          <div><dt>들은 문항</dt><dd>{empty ? <span className={css.muted}>—</span> : <><span className="mono">{t.items}</span>개</>}</dd></div>
          <div><dt>첫 시도 정답</dt><dd>{first === null ? <span className={css.muted}>—</span> : <><span className="mono">{first}</span>%</>}</dd></div>
          <div><dt>익숙해진 소리</dt><dd>{empty ? <span className={css.muted}>—</span> : <><span className="mono">{t.familiar}</span>/{PHONEMES.length}</>}</dd></div>
        </dl>
        {lips > 0 && <p className={css.small}>입모양 연습 {lips}번이 연습한 날·시간·문항에 들어 있어요. 소리별 정답은 듣기 연습만 셌어요.</p>}

        {empty ? (
          <>
            <section className={css.emptySec}>
              <h2>아직 연습 기록이 없어요</h2>
              <p>립랩에서 듣기 연습을 마치면 이 종이에 연습한 날과 시간, 소리 지도, 자주 바꿔 들은 소리 짝, 힘듦이 채워져요. 지금은 아래 기기·조절 날짜와 물어볼 것을 적어 갈 수 있어요.</p>
            </section>
            <div className={css.cols}>
              <div className={css.stack}>{dates}{lifeSec}</div>
              {ask}
            </div>
          </>
        ) : (
          /* two stacked columns, so neither leaves a hole on the sheet: left = over time and context, right = the numbers */
          <div className={css.cols}>
            <div className={css.stack}>
              <section className={css.sec}>
                <h2>소리 지도</h2>
                <div className={css.map}>
                  <SoundMap mastery={rec.mastery} audiogram={hearingLine(audiogram)} compact caption={false} interactive={false} />
                </div>
                <p className={css.small}>가로는 소리 높낮이, 세로는 크기예요.{hearingLine(audiogram) ? ' 빗금은 앱에 입력한 청력 곡선보다 작은 소리예요.' : ''} 채운 점은 익숙한 소리, 테두리 점은 연습 중, 빈 점은 아직 듣지 않은 소리예요.</p>
              </section>
              {snr.points.length > 0 && (
                <section className={css.sec}>
                  <h2>잡음 속 듣기 <small>말소리 모양 잡음</small></h2>
                  <p className={css.small}>
                    잡음 속 문항 <span className="mono">{snr.points.reduce((a, p) => a + p.n, 0)}</span>개 · 가장 시끄러웠던 때 말소리가 잡음보다 <span className="mono">{signed(Math.min(...snr.points.map((p) => p.low)))} dB</span>
                    {snr.threshold !== null ? <> · 추정 문턱 <span className="mono">{signed(snr.threshold)} dB</span>(참고)</> : ' · 문턱은 아직 추정 중'}
                  </p>
                </section>
              )}
              <section className={css.sec}>
                <h2>힘듦 <small>1–5, 스스로 평가</small></h2>
                <EffortTrend sessions={pts} weeks={rec.cal.weeks} markers={markers} height={96} />
                <p className={css.small}>{effort ? `${effort.n}번 평가, 평균 ${effort.mean.toFixed(1)}.` : '아직 평가한 연습이 없어요.'}{weeks > 1 ? ` 최근 ${weeks}주를 그렸어요.` : ''}</p>
              </section>
              {dates}
              {lifeSec}
            </div>

            <div className={css.stack}>
              <section className={css.sec}>
                <h2>소리별 첫 시도 정답 <small>들은 소리 {rows.length}개 · 듣기 연습 전체</small></h2>
                <RateTable label="소리" rows={rows.map((p) => {
                  const st = rec.stats[p.id]!;
                  const b = bandOf(p.hz);
                  return {
                    id: p.id, n: st.n, k: st.k,
                    name: <><b>{p.label}</b>{st.state === 'familiar' && <span className={css.fam} aria-label="익숙해요">✓</span>}</>,
                    sub: <><i className={css.bandDot} style={{ background: BAND_VAR[b] }} />{BAND_LABEL[b].replace(' 소리', '')}</>,
                  };
                })} />
                <p className={css.small}>
                  {t.familiar > 0 && <>✓는 최근 기록으로 익숙해진 소리라서 전체 정답률과 다를 수 있어요. </>}
                  {unheard.length > 0 && <>아직 듣지 않은 소리: {unheard.map((p) => p.label).join(' ')}</>}
                  {unheard.some((p) => stepOf(p.id) < 0) && <> ({unheard.filter((p) => stepOf(p.id) < 0).map((p) => p.label).join(' ')}은 아직 연습에 없어요)</>}
                </p>
              </section>
              <section className={css.sec}>
                <h2>자주 바꿔 들은 소리 <small>첫 시도</small></h2>
                {rec.confusions.length ? (
                  <ol className={css.pairs}>
                    {rec.confusions.slice(0, 5).map((c) => (
                      <li key={c.key}><b>{c.a} ↔ {c.b} <small>{c.pos}</small></b><span className="mono">{c.n}번</span></li>
                    ))}
                  </ol>
                ) : <p className={css.small}>첫 시도에서 바꿔 들은 소리 짝이 아직 없어요.</p>}
              </section>
              <section className={css.sec}>
                <h2>목소리별 첫 시도 정답 <small>기계 생성 음성</small></h2>
                {voices.length ? (
                  <RateTable label="목소리" rows={voices.map((v) => ({ id: v.voice, n: v.n, k: v.k, name: VOICE_LABEL[v.voice], sub: null }))} />
                ) : <p className={css.small}>듣기 연습을 하면 목소리마다 나눠 보여요.</p>}
                <p className={css.small}>막대는 95% 범위예요. 문항이 적으면 범위가 넓어서 차이를 단정하지 않아요.</p>
              </section>
              {ask}
            </div>
          </div>
        )}

        <footer className={css.foot}>
          <span>립랩 · 이 기기의 연습 기록 요약</span>
          <span>익숙함 기준: 최근 첫 시도 {Math.round(MASTERY_RULE.threshold * 100)}% 이상 · {MASTERY_RULE.minItems}번 이상 · 목소리 {MASTERY_RULE.minTalkers}명 이상</span>
        </footer>
      </article>
      </main>
    </div>
  );
}
