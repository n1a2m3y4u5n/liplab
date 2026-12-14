import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, CaretLeft, CaretRight, Stop } from '@phosphor-icons/react';
import { TickMeter } from '../components/ui/TickMeter';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
import { useMic } from '../components/practice/useMic';
import { DB_MAX, DB_MIN, TARGET, zoneOf, type TakePoint } from '../components/practice/Voice';
import { SENTENCE_SETS } from '../data/speakSentences';
import { authStore } from '../state/auth';
import { markSpeakPass } from '../state/speakDone';
import { BAND_COPY, BANDS, FOOT_SCORED, SERVICE_REASONS } from './copy';
import { Blocked, Foot, Go, Pick, TryMark, goDisabled, goLabel, wrap } from './parts';
import { ReferenceCard, type CardState } from './ReferenceCard';
import { requestScore, type ScoreOutcome } from './score';
import { EndDetector, TakeRecorder, analyseTake } from './take';
import { encodeWav, resampleTo16k, SCORE_RATE } from './wav';
import ic from './instrument.module.css';
import css from './SentenceInstrument.module.css';

type Phase = 'idle' | 'starting' | 'recording' | 'scoring' | 'done';
type Try = { id: number; text: string; result: ScoreOutcome; ok: boolean };
type Graph = { points: TakePoint[]; seconds: number; span: [number, number] | null; live: boolean };
const MAX_S = 12;
const EMPTY: Graph = { points: [], seconds: 0, span: null, live: false };

/**
 * 학습 탭 진도(state/speakDone)에 '알맞게'로 셀 읽기: 참고 점수가 '잘 알아들음'이거나, 점수를 받을 수 없을 때(로그인 전,
 * 앱, 한도, 서버 사정)는 읽은 동안 소리 난 때의 60% 이상이 알맞은 크기였을 때. 녹음 자체가 안 된 경우는 세지 않는다.
 */
function passed(result: ScoreOutcome, points: TakePoint[], span: [number, number] | null): boolean {
  if (result.kind === 'scored') return result.band === 'high';
  const noScore = result.kind !== 'abstain' || SERVICE_REASONS.includes(result.reason);
  if (!noScore || !span) return false;
  const voiced = points.filter((p) => p.t >= span[0] && p.t <= span[1] && zoneOf(p.db) !== 'quiet');
  return voiced.length >= 15 && voiced.filter((p) => zoneOf(p.db) === 'good').length / voiced.length >= 0.6;
}

/** 칸의 실제 폭과 높이: 그래프를 무대 크기 그대로 그린다 */
function useBox<T extends HTMLElement>(initial = { w: 320, h: 260 }) {
  // 칸이 나중에 생겨도 재도록 콜백 ref(박자 그림과 같은 고침: 처음 600px이 남아 휴대폰에서 넘쳤다)
  const [el, setEl] = useState<T | null>(null);
  const [box, setBox] = useState(initial);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.max(200, Math.round(e.contentRect.width)), h: Math.max(140, Math.round(e.contentRect.height)) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, box] as const;
}

/**
 * S5 문장 읽기 (결정 0020 단순하고 꽉 찬 화면). 민트 무대 하나에 읽을 문장과 높낮이·크기 그래프가 함께 있다.
 * 문장을 읽으면 그래프가 기기에서 바로 그려지고, 녹음은 한 번 참고 점수 서버로 보내져 세 칸으로 돌아온다.
 * 녹음은 이 함수의 변수에만 잠깐 있고 남기지 않는다. 그래프는 반음·초 숫자 없이 말(높게, 낮게, 크기)로 읽는다.
 */
export function SentenceInstrument() {
  const calm = useCalm();
  const mic = useMic();
  const { signedIn, learnerId } = authStore.use((s) => s);
  const [setId, setSetId] = useState(SENTENCE_SETS[0].id);
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [graph, setGraph] = useState<Graph>(EMPTY);
  const [card, setCard] = useState<CardState>({ kind: 'idle' });
  const [latency, setLatency] = useState<number | null>(null);
  const [tries, setTries] = useState<Try[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [meter, setMeter] = useState<{ db: number | null; t: number }>({ db: null, t: 0 });
  const rec = useRef<TakeRecorder | null>(null);
  const target = useRef('');
  const live = useRef({ t0: 0, raf: 0, last: 0, pts: [] as TakePoint[], base: [] as number[] });
  const abort = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const finishRef = useRef<() => void>(() => {});

  const set = SENTENCE_SETS.find((s) => s.id === setId) ?? SENTENCE_SETS[0];
  const at = Math.min(idx, set.sentences.length - 1);
  const sentence = set.sentences[at];
  const busy = phase === 'starting' || phase === 'recording' || phase === 'scoring';

  const finish = useCallback(async () => {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    cancelAnimationFrame(live.current.raf);
    const rate = r.rate;
    let samples: Float32Array | null = r.stop();
    mic.stop();
    const stoppedAt = performance.now();
    setPhase('scoring');
    setMeter({ db: null, t: 0 });
    const s16 = await resampleTo16k(samples, rate);
    samples = null;
    const g = analyseTake(s16, SCORE_RATE);
    setGraph({ points: g.points, seconds: g.seconds, span: g.span, live: false });
    let result: ScoreOutcome;
    if (!signedIn || !learnerId) {
      result = { kind: 'signed-out' };
    } else {
      setCard({ kind: 'scoring' });
      const ctrl = new AbortController();
      abort.current = ctrl;
      result = await requestScore({
        learnerId, wav: encodeWav(s16), text: target.current, signal: ctrl.signal,
        onWait: (waitS) => { if (!ctrl.signal.aborted) setCard({ kind: 'scoring', waitS }); },
      });
      if (ctrl.signal.aborted) return;
      abort.current = null;
    }
    setLatency(Math.round(performance.now() - stoppedAt));
    setCard(result);
    setPhase('done');
    const ok = passed(result, g.points, g.span);
    if (ok) markSpeakPass('S5');
    seq.current += 1;
    const id = seq.current;
    setTries((xs) => [{ id, text: target.current, result, ok }, ...xs].slice(0, 8));
  }, [mic, signedIn, learnerId]);
  finishRef.current = () => void finish();

  const start = useCallback(async () => {
    if (busy) return;
    abort.current?.abort();
    setPhase('starting');
    setCard({ kind: 'idle' });
    setLatency(null);
    setGraph({ ...EMPTY, live: true });
    const ok = await mic.start();
    const g = mic.graph();
    if (!ok || !g) { setPhase('idle'); setGraph(EMPTY); return; }
    target.current = sentence.text;
    setReadIds((s) => new Set(s).add(sentence.id));
    const det = new EndDetector({ quietS: 1.4, minSpeechS: 0.3, maxS: MAX_S });
    const r = new TakeRecorder(g.ctx, g.source, (db, seconds) => {
      const ev = det.feed(db, seconds);
      if (ev === 'stop' || ev === 'max') finishRef.current();
    });
    rec.current = r;
    r.start();
    const L = live.current;
    L.t0 = performance.now();
    L.pts = [];
    L.base = [];
    L.last = 0;
    const loop = (now: number) => {
      L.raf = requestAnimationFrame(loop);
      const fr = mic.read();
      if (!fr) return;
      const t = (now - L.t0) / 1000;
      let st: number | null = null;
      if (fr.hz && fr.clarity > 0.82 && fr.db > -50) {
        if (L.base.length < 5) L.base.push(fr.hz);
        const base = [...L.base].sort((a, b) => a - b)[Math.floor(L.base.length / 2)];
        st = 12 * Math.log2(fr.hz / base);
        if (Math.abs(st) > 12) st = null;
      }
      if (!L.pts.length || t - L.pts[L.pts.length - 1].t >= 0.02) L.pts.push({ t, db: fr.db, st });
      if (now - L.last > 50) {
        L.last = now;
        setGraph({ points: [...L.pts], seconds: t, span: null, live: true });
        setMeter({ db: fr.db, t });
      }
    };
    L.raf = requestAnimationFrame(loop);
    setPhase('recording');
  }, [busy, mic, sentence]);

  // leaving the screen: stop listening, drop the take, cancel the request
  useEffect(() => () => {
    cancelAnimationFrame(live.current.raf);
    rec.current?.stop();
    rec.current = null;
    abort.current?.abort();
  }, []);

  const reset = () => {
    setPhase('idle');
    setCard({ kind: 'idle' });
    setGraph(EMPTY);
    setLatency(null);
  };
  const go = (d: number) => {
    if (busy) return;
    setIdx((i) => (i + d + set.sentences.length) % set.sentences.length);
    reset();
  };
  const pickSet = (id: string) => {
    if (busy) return;
    setSetId(id);
    setIdx(0);
    reset();
  };

  const zone = zoneOf(meter.db);
  const levelPct = meter.db === null ? 0 : Math.max(0, Math.min(1, (meter.db + 60) / 60));
  const readCount = set.sentences.filter((s) => readIds.has(s.id)).length;
  const syllables = (sentence.text.match(/[가-힣]/g) ?? []).length;

  return (
    <div className={ic.body}>
      <section className={ic.stage} data-kind="sentence" aria-labelledby="sn-h">
        <h2 id="sn-h" className="visually-hidden">읽을 문장과 그래프</h2>
        <div className={ic.stageTop}>
          <Pick label="문장 묶음" className={css.setPick} value={setId} busy={busy} onChange={pickSet}
            options={SENTENCE_SETS.map((x) => ({ value: x.id, label: wrap(x.title) }))} />
          <div className={css.nav}>
            <span className={css.dots} role="progressbar" aria-label={`${set.title} 문장`} aria-valuemin={1} aria-valuemax={set.sentences.length} aria-valuenow={at + 1}
              aria-valuetext={`${set.sentences.length}문장 중 ${at + 1}번째, ${readCount}문장 읽음`}>
              {set.sentences.map((s, i) => <i key={s.id} data-now={i === at || undefined} data-read={readIds.has(s.id) || undefined} />)}
            </span>
            <span className={css.pos} aria-hidden>{at + 1}<span>/{set.sentences.length}</span></span>
            <button type="button" className={css.navBtn} onClick={() => go(-1)} disabled={busy} aria-label="이전 문장"><CaretLeft size={20} weight="bold" aria-hidden /></button>
            <button type="button" className={css.navBtn} onClick={() => go(1)} disabled={busy} aria-label="다음 문장"><CaretRight size={20} weight="bold" aria-hidden /></button>
          </div>
        </div>
        <div className={css.sayRow}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={sentence.id} className={css.sentence} lang="ko"
              initial={calm ? { opacity: 0 } : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: calm ? 0.15 : 0.34, ease: EASE_OUT }}
            >
              <span className="visually-hidden">읽을 문장: </span>{sentence.text}
            </motion.p>
          </AnimatePresence>
        </div>
        <SentencePlot points={graph.points} seconds={graph.seconds} live={graph.live} span={graph.span} syllables={syllables} />
      </section>
      <p className={css.legend} aria-hidden>
        <span><i data-k="line" />내 높낮이</span>
        <span><i data-k="bar" />내 크기</span>
        <span><i data-k="band" />알맞은 크기</span>
      </p>

      <div className={ic.act} data-phase={phase}>
        <div className={ic.btns}>
          {phase === 'recording' ? (
            <button type="button" className={ic.go} onClick={() => void finish()}><Stop size={22} weight="fill" aria-hidden />다 읽었어요</button>
          ) : phase === 'done' ? (
            <>
              <button type="button" className={ic.go} onClick={() => go(1)}><ArrowRight size={22} weight="bold" aria-hidden />다음 문장</button>
              <button type="button" className={ic.line} onClick={() => void start()}><ArrowClockwise size={20} weight="bold" aria-hidden />한 번 더</button>
            </>
          ) : (
            <Go onClick={() => void start()} disabled={busy || goDisabled(mic.state)}
              label={phase === 'scoring' ? '듣는 중' : phase === 'starting' ? '마이크 여는 중' : goLabel(mic.state, '문장 읽기 시작')} />
          )}
        </div>
        <div className={ic.say} role="status">
          {phase === 'recording' ? (
            <span className={css.rec}>
              <span className={css.recDot} data-calm={calm || undefined} aria-hidden />
              <span className={css.recText}>녹음 중 <span className="num">{meter.t.toFixed(1)}초</span><span className={css.recMax}> / {MAX_S}초</span></span>
              <span className={css.level} data-zone={zone} aria-hidden><i style={{ transform: `scaleX(${levelPct})` }} /></span>
            </span>
          ) : (
            <p className={ic.hint}>
              {phase === 'scoring' ? '그래프를 먼저 그렸어요. 참고 점수를 기다려요.'
                : phase === 'done' ? '같은 문장을 다시 읽거나 다음 문장으로 가요.'
                : '끝까지 읽으면 저절로 멈춰요.'}
            </p>
          )}
        </div>
      </div>
      <Blocked state={mic.state} />

      {/* 읽은 뒤의 결과: 참고 점수(이 말이 나오는 유일한 곳) */}
      <ReferenceCard state={card} latencyMs={latency} />
      <Foot line={FOOT_SCORED} />

      {tries.length > 0 && (
        <section className={ic.tries} aria-labelledby="sn-tries">
          <div className={ic.triesHead}>
            <h2 id="sn-tries">이번 시도</h2>
          </div>
          <ol>
            {tries.map((t) => (
              <li key={t.id} className={css.try} data-ok={t.ok || undefined}>
                {/* 점수가 없을 때(로그인 전·한도·서버 사정)도 진도와 같은 기준(알맞은 크기)으로 표시를 단다 */}
                {t.result.kind !== 'scored' && <TryMark ok={t.ok} okText="크기 알맞음" retryText="크기 다시 해 보기" />}
                <b className={css.tryText}>{t.text}</b>
                {t.result.kind === 'scored' ? (
                  <TickMeter value={BANDS.indexOf(t.result.band) + 1} total={3} size="sm"
                    label={`${BAND_COPY[t.result.band].step} (세 칸 중 ${BANDS.indexOf(t.result.band) + 1}칸)`} />
                ) : <span aria-hidden>{t.ok ? '크기 알맞음' : '크기 다시'}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/* ── 문장 그래프: 위는 높낮이 선, 아래는 크기 막대와 알맞은 크기 띠. 읽기 전에는 보라 점선 '예시' 그림이 자리를 채운다
   (접근성 3차 채점: 흰 예시는 민트 무대와 1.12:1이라 거의 안 보였다 → 무대와 3:1 넘는 옅은 보라) ── */

const TAKE_ST = 8;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function smoothPath(pts: [number, number][]) {
  if (!pts.length) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/** 예시 그림(빈 무대 채우기): 음절마다 솟는 크기와, 조금 오르내리다 차츰 낮아지는 선. 본보기나 기준이 아니다 */
function example(n: number, nBars: number) {
  const k = Math.max(3, n);
  const line: { u: number; st: number }[] = [];
  for (let i = 0; i <= 60; i++) {
    const u = i / 60;
    line.push({ u, st: 2 + 3.4 * Math.sin(u * Math.PI * (k / 2.4) + 0.6) * (1 - 0.3 * u) - 4.4 * u });
  }
  const bars: { u: number; v: number }[] = [];
  for (let i = 0; i <= nBars; i++) {
    const u = i / nBars;
    let env = 0;
    for (let j = 0; j < k; j++) env = Math.max(env, Math.exp(-(((u - (j + 0.5) / k) / (0.34 / k)) ** 2)));
    bars.push({ u, v: 0.14 + 0.5 * env });
  }
  return { line, bars };
}

function SentencePlot({ points, seconds, live, span, syllables }: {
  points: TakePoint[]; seconds: number; live: boolean; span: [number, number] | null; syllables: number;
}) {
  const [ref, { w, h }] = useBox<HTMLDivElement>();
  const narrow = w < 560;
  const m = { l: narrow ? 46 : 64, r: 6, t: 6, b: 2 };
  const levelH = Math.round(clamp(h * 0.3, 52, 120));
  const gap = Math.round(clamp(h * 0.07, 12, 26));
  const pitchB = h - m.b - levelH - gap;
  const levelTop = pitchB + gap;
  const pw = w - m.l - m.r;
  const empty = !points.length;
  const t0 = span && !live ? Math.max(0, span[0] - 0.25) : 0;
  const t1 = span && !live ? Math.min(seconds, span[1] + 0.25) : Math.max(4, seconds);
  const dur = Math.max(0.5, t1 - t0);
  const x = (t: number) => m.l + ((t - t0) / dur) * pw;
  const y = (st: number) => m.t + (1 - (clamp(st, -TAKE_ST, TAKE_ST) + TAKE_ST) / (2 * TAKE_ST)) * (pitchB - m.t);
  const lv = (db: number) => (clamp(db, DB_MIN, DB_MAX) - DB_MIN) / (DB_MAX - DB_MIN);
  const bandTop = levelTop + levelH * (1 - lv(TARGET[1]));
  const bandH = levelH * (lv(TARGET[1]) - lv(TARGET[0]));

  const shown = points.filter((p) => p.t >= t0 && p.t <= t1);
  const segs: [number, number][][] = [];
  let prev: TakePoint | null = null;
  for (const p of shown) {
    if (p.st === null) { prev = null; continue; }
    if (!prev || p.t - prev.t > 0.07) segs.push([]);
    segs[segs.length - 1].push([x(p.t), y(p.st)]);
    prev = p;
  }
  const barW = Math.max(2, (pw / dur) * 0.02 - 1.2);
  const last = segs.length ? segs[segs.length - 1][segs[segs.length - 1].length - 1] : null;
  // 예시 막대는 9px마다 하나(좁은 화면에서 막대가 뭉쳐 덩어리로 보이지 않게)
  const ex = empty ? example(syllables, Math.max(24, Math.round((pw * 0.88) / 9))) : null;
  const ux = (u: number) => m.l + (0.03 + u * 0.88) * pw;
  const label = points.length
    ? `내 문장 그래프. 선은 높낮이, 막대는 크기예요. ${dur.toFixed(1)}초 동안 읽었어요.`
    : '예시 그래프: 높낮이 선은 조금씩 오르내리다 끝으로 갈수록 낮아지고, 크기 막대는 음절마다 솟아요. 읽으면 내 그래프로 바뀌어요.';

  return (
    <div ref={ref} className={`${ic.field} ${css.plot}`} data-live={live || undefined}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        {/* 높낮이 칸: 내 목소리의 가운데(점선) */}
        <line x1={m.l} x2={w - m.r} y1={y(0)} y2={y(0)} className={css.zero} />
        <text x={m.l - 12} y={m.t + 10} textAnchor="end" className={css.axisText}>높게</text>
        <text x={m.l - 12} y={pitchB - 2} textAnchor="end" className={css.axisText}>낮게</text>
        {/* 크기 칸: 알맞은 크기 띠(흰 면, 보라 점선)와 바닥 선 */}
        <rect x={m.l} y={bandTop} width={pw} height={bandH} rx={Math.min(10, bandH / 2)} className={css.band} />
        <line x1={m.l} x2={w - m.r} y1={levelTop + levelH} y2={levelTop + levelH} className={css.floor} />
        <text x={m.l - 12} y={levelTop + levelH / 2} dominantBaseline="central" textAnchor="end" className={css.axisText}>크기</text>
        {ex ? (
          <g className={css.example}>
            {ex.bars.map((b) => (
              <rect key={b.u} x={ux(b.u) - 2} y={levelTop + levelH * (1 - b.v)} width={4} height={levelH * b.v} rx={2} className={css.exBar} />
            ))}
            <path d={smoothPath(ex.bars.map((b) => [ux(b.u), levelTop + levelH * (1 - b.v)]))} className={css.exEdge} />
            <path d={smoothPath(ex.line.map((p) => [ux(p.u), y(p.st)]))} className={css.exLine} />
          </g>
        ) : (
          <>
            {shown.map((p) => {
              const v = lv(p.db);
              return v > 0.02 ? (
                <rect key={p.t} x={x(p.t) - barW / 2} y={levelTop + levelH * (1 - v)} width={barW} height={levelH * v} rx={Math.min(1.5, barW / 2)}
                  className={css.bar} data-zone={zoneOf(p.db)} />
              ) : null;
            })}
            {segs.map((sg, i) => <path key={i} d={smoothPath(sg)} className={css.mine} />)}
            {live && last && <circle cx={last[0]} cy={last[1]} r={7} className={css.head} />}
          </>
        )}
      </svg>
      {ex && <span className={css.exTag} style={{ left: m.l + 10, top: m.t + 2 }} aria-hidden>예시</span>}
    </div>
  );
}
