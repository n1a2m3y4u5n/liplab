import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, DownloadSimple, HourglassMedium, Microphone, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { SETS } from '../../components/lab/sets';
import { CHANCE, MIN_N, VERDICT_LABEL, verdictOf, wilson, type Acc, type Verdict } from '../../components/lab/stats';
import { clearResults, useLabSettings, type LabData, type Trial } from '../../components/lab/store';
import { setLabel } from '../../components/lab/plan';
import { ROUTE_LABEL } from './Test';
import css from './Results.module.css';

type Row = { id: string; label: string; A: Acc; B: Acc; verdict: Verdict };

const accOf = (ts: Trial[], source: 'A' | 'B'): Acc => {
  const f = ts.filter((t) => t.source === source);
  return wilson(f.filter((t) => t.correct).length, f.length);
};
const pct = (p: number) => (Number.isNaN(p) ? '-' : `${Math.round(p * 100)}%`);
const ci = (a: Acc) => (a.n ? `${Math.round(a.lo * 100)}–${Math.round(a.hi * 100)}%` : '');

function download(name: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const VIcon = ({ v }: { v: Verdict }) =>
  v === 'human' ? <Microphone size={18} weight="fill" aria-hidden /> : v === 'synth' ? <Check size={18} weight="bold" aria-hidden /> : <HourglassMedium size={18} aria-hidden />;

export function Results({ data, goTest }: { data: LabData; goTest: () => void }) {
  const s = useLabSettings();
  const { trials, sessions } = data;
  const [who, setWho] = useState('all');
  const [ask, setAsk] = useState(false);
  const participants = useMemo(() => [...new Set(trials.map((t) => t.participant))], [trials]);
  const shown = who === 'all' || !participants.includes(who) ? trials : trials.filter((t) => t.participant === who);

  const rows: Row[] = useMemo(() => {
    const mk = (id: string, label: string, ts: Trial[]): Row => {
      const A = accOf(ts, 'A'), B = accOf(ts, 'B');
      return { id, label, A, B, verdict: verdictOf(A, B) };
    };
    return [
      mk('all', '전체', shown),
      ...SETS.filter((x) => shown.some((t) => t.set === x.id)).map((x) => mk(x.id, x.label, shown.filter((t) => t.set === x.id))),
    ];
  }, [shown]);

  const byPerson = useMemo(() => participants.map((p) => {
    const ts = trials.filter((t) => t.participant === p);
    const last = [...sessions].reverse().find((x) => x.participant === p);
    return { p, route: last ? ROUTE_LABEL[last.route] ?? last.route : '-', A: accOf(ts, 'A'), B: accOf(ts, 'B') };
  }), [participants, trials, sessions]);

  const exportJson = () => {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    download(`liplab-listen-test-${stamp}.json`, 'application/json', JSON.stringify({
      app: 'liplab-lab-listen-test', exportedAt: new Date().toISOString(), chance: CHANCE, minTrialsPerSource: MIN_N,
      speakers: s.speakers, sessions, trials,
    }, null, 2));
  };
  const exportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const sm = new Map(sessions.map((x) => [x.id, x]));
    const head = ['participant', 'session', 'route', 'gain_db', 'order', 'set', 'syllable', 'options', 'source', 'voice', 'rep', 'choice', 'correct', 'rt_ms', 'replayed', 'at'];
    const esc = (v: unknown) => { const t = String(v ?? ''); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const lines = trials.map((t) => {
      const se = sm.get(t.sessionId);
      return [t.participant, t.sessionId, se?.route ?? '', se?.gainDb ?? '', t.order, setLabel(t.set), t.syllable, t.options, t.source === 'A' ? 'synthetic' : 'human', t.voice, t.rep, t.choice, t.correct ? 1 : 0, t.rtMs, t.replayed ? 1 : 0, new Date(t.at).toISOString()].map(esc).join(',');
    });
    download(`liplab-listen-test-${stamp}.csv`, 'text/csv;charset=utf-8', '﻿' + [head.join(','), ...lines].join('\r\n') + '\r\n');
  };

  if (!trials.length) {
    return (
      <div className={css.empty}>
        <h2 className={css.h2}>아직 결과가 없어요</h2>
        <p className={css.lead}>검사를 한 번 마치면 여기에 정확도와 판정이 나와요. 검사 결과는 이 기기에만 저장돼요.</p>
        <Button variant="secondary" onClick={goTest}>검사 화면으로</Button>
      </div>
    );
  }

  const total = rows[0];
  return (
    <div className={css.page}>
      <div className={css.bar}>
        <div className={css.who}>
          <label htmlFor="who">보는 대상</label>
          <select id="who" className={`${css.select} sq`} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="all">전체 합치기 ({participants.length}명)</option>
            {participants.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <p className={`${css.counts} mono`}>합성 {total.A.n}문제 · 사람 {total.B.n}문제</p>
      </div>

      <section className={css.sec} aria-labelledby="r-verdict">
        <h2 id="r-verdict" className={css.h2}>묶음별 판정</h2>
        <p className={css.lead}>합성이 사람 녹음보다 10%p 넘게 낮거나, 합성의 구간이 우연 수준을 포함하고 사람은 아니면 "사람 녹음 필요"예요. 한쪽이 {MIN_N}문제 미만이면 "자료 부족"이에요. 연구용 참고이고 확정이 아니에요.</p>
        <AccChart rows={rows} />
        <ul className={css.list}>
          {rows.map((r) => (
            <li key={r.id} className={css.item}>
              <div className={css.itemHead}>
                <b className={css.setName}>{r.label}</b>
                <span className={css.pill} data-v={r.verdict}><VIcon v={r.verdict} />{VERDICT_LABEL[r.verdict]}</span>
              </div>
              <dl className={css.nums}>
                <div><dt>합성</dt><dd className="mono">{pct(r.A.p)} <small>{ci(r.A)} · n={r.A.n}</small></dd></div>
                <div><dt>사람</dt><dd className="mono">{pct(r.B.p)} <small>{ci(r.B)} · n={r.B.n}</small></dd></div>
              </dl>
            </li>
          ))}
        </ul>
      </section>

      <section className={css.sec} aria-labelledby="r-people">
        <h2 id="r-people" className={css.h2}>참여자별</h2>
        <div className={css.tableWrap}>
          <table className={css.table}>
            <caption className="visually-hidden">참여자별 소스 정확도</caption>
            <thead><tr><th scope="col">코드</th><th scope="col">듣는 방법</th><th scope="col">합성</th><th scope="col">사람</th></tr></thead>
            <tbody>
              {byPerson.map((r) => (
                <tr key={r.p}>
                  <th scope="row" className="mono">{r.p}</th>
                  <td>{r.route}</td>
                  <td className="mono">{pct(r.A.p)} <small>({r.A.k}/{r.A.n})</small></td>
                  <td className="mono">{pct(r.B.p)} <small>({r.B.k}/{r.B.n})</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={css.sec} aria-labelledby="r-out">
        <h2 id="r-out" className={css.h2}>내보내기와 지우기</h2>
        <div className={css.actions}>
          <Button variant="secondary" icon={<DownloadSimple size={22} />} onClick={exportJson}>JSON 받기</Button>
          <Button variant="secondary" icon={<DownloadSimple size={22} />} onClick={exportCsv}>CSV 받기</Button>
          {!ask && <Button variant="quiet" icon={<Trash size={22} />} onClick={() => setAsk(true)}>결과 모두 지우기</Button>}
        </div>
        {ask && <ConfirmDelete count={trials.length} onNo={() => setAsk(false)} onYes={async () => { await clearResults(); setAsk(false); setWho('all'); }} />}
        <p className={css.small}>사람 녹음 파일은 지워지지 않아요. 받은 파일에는 참여 코드만 있고 이름은 없어요.</p>
      </section>
    </div>
  );
}

function ConfirmDelete({ count, onYes, onNo }: { count: number; onYes: () => void; onNo: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className={`${css.confirm} sq`} role="alertdialog" aria-labelledby="del-t" aria-describedby="del-d">
      <b id="del-t">정말 모두 지울까요?</b>
      <p id="del-d">이 기기에 저장된 답 {count}개와 참여 기록이 사라져요. 되돌릴 수 없어요. 필요하면 먼저 파일로 받아 두세요.</p>
      <div className={css.actions}>
        <Button variant="ink" onClick={onYes}>네, 모두 지울게요</Button>
        <Button ref={ref} variant="quiet" onClick={onNo}>취소</Button>
      </div>
    </div>
  );
}

/* 손으로 그린 SVG 차트: 점은 정확도, 가로선은 Wilson 95% 구간, 점선은 우연 수준 */
function AccChart({ rows }: { rows: Row[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(260, Math.floor(el.clientWidth))));
    ro.observe(el); setW(Math.max(260, Math.floor(el.clientWidth)));
    return () => ro.disconnect();
  }, []);
  const padL = 8, padR = 96, top = 46, rowH = 76, h = top + rows.length * rowH + 8;
  const x = (p: number) => padL + p * (w - padL - padR);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const desc = rows.map((r) => `${r.label}: 합성 ${pct(r.A.p)}, 사람 ${pct(r.B.p)}, ${VERDICT_LABEL[r.verdict]}`).join('. ');

  const Mark = ({ a, y, src }: { a: Acc; y: number; src: 'A' | 'B' }) => {
    if (!a.n) return <text x={x(0)} y={y + 4} className={css.svgNote}>자료 없음</text>;
    const txt = `${pct(a.p)} n=${a.n}`;
    return (
      <g className={css.series} data-s={src}>
        <line x1={x(a.lo)} x2={x(a.hi)} y1={y} y2={y} className={css.whisk} />
        <line x1={x(a.lo)} x2={x(a.lo)} y1={y - 5} y2={y + 5} className={css.whisk} />
        <line x1={x(a.hi)} x2={x(a.hi)} y1={y - 5} y2={y + 5} className={css.whisk} />
        <circle cx={x(a.p)} cy={y} r={6} className={css.dot} />
        <text x={w - 4} y={y + 4} textAnchor="end" className={css.svgVal}>{txt}</text>
      </g>
    );
  };

  return (
    <figure className={css.chart}>
      <div ref={ref} className={css.chartBox}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="묶음별 정확도 차트" aria-describedby="chart-desc">
          <desc id="chart-desc">{desc}</desc>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={top - 6} y2={h - 4} className={css.grid} />
              <text x={x(t)} y={12} textAnchor={t === 0 ? 'start' : t === 1 ? 'end' : 'middle'} className={css.axis}>{Math.round(t * 100)}%</text>
            </g>
          ))}
          <line x1={x(CHANCE)} x2={x(CHANCE)} y1={top - 6} y2={h - 4} className={css.chance} />
          <text x={x(CHANCE) + 5} y={34} className={css.chanceTxt}>우연 33.3%</text>
          {rows.map((r, i) => {
            const y0 = top + i * rowH;
            return (
              <g key={r.id}>
                {i > 0 && <line x1={0} x2={w} y1={y0 - 4} y2={y0 - 4} className={css.rowLine} />}
                <text x={padL} y={y0 + 16} className={css.svgLabel}>{r.label}</text>
                <Mark a={r.A} y={y0 + 36} src="A" />
                <Mark a={r.B} y={y0 + 58} src="B" />
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className={css.legend}>
        <span><svg width="14" height="14" aria-hidden><circle cx="7" cy="7" r="5" className={css.lgA} /></svg>합성 (기계 생성 음성)</span>
        <span><svg width="14" height="14" aria-hidden><circle cx="7" cy="7" r="5" className={css.lgB} /></svg>사람 녹음</span>
        <span className="mono">가로선 = 95% 구간</span>
      </figcaption>
    </figure>
  );
}
