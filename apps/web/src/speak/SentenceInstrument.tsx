import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, CaretLeft, CaretRight, LockSimple, Microphone, Stop } from '@phosphor-icons/react';
import { ProgressTicks } from '../components/ui/ProgressTicks';
import { Segmented } from '../components/ui/Segmented';
import { TickMeter } from '../components/ui/TickMeter';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
import { useMic } from '../components/practice/useMic';
import { TakePlot, zoneOf, type TakePoint } from '../components/practice/Voice';
import { SENTENCE_SETS } from '../data/speakSentences';
import { authStore } from '../state/auth';
import sub from '../components/practice/sub.module.css';
import { BAND_COPY, BANDS, PRIVACY } from './copy';
import { ReferenceCard, type CardState } from './ReferenceCard';
import { requestScore, type ScoreOutcome } from './score';
import { EndDetector, TakeRecorder, analyseTake } from './take';
import { encodeWav, resampleTo16k, SCORE_RATE } from './wav';
import css from './SentenceInstrument.module.css';

type Phase = 'idle' | 'starting' | 'recording' | 'scoring' | 'done';
type Try = { id: number; text: string; result: ScoreOutcome };
type Graph = { points: TakePoint[]; seconds: number; span: [number, number] | null; live: boolean };
const MAX_S = 12;
const EMPTY: Graph = { points: [], seconds: 0, span: null, live: false };

/**
 * S5 문장 읽기: read one sentence aloud → the take is measured on the device (pitch + loudness graph, drawn at once)
 * → sent once to the 참고 점수 scorer → the card shows a band or an abstention. Audio lives only in this function's
 * variables while it is measured and sent; nothing is kept.
 * 결정 0017: 한 줄로 쌓는다(문장 → 참고 점수 → 그래프 → 이번 시도). 그래프는 반음·초 숫자 없이 말로 읽는다.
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
  const sentence = set.sentences[Math.min(idx, set.sentences.length - 1)];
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
      result = await requestScore({ learnerId, wav: encodeWav(s16), text: target.current, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      abort.current = null;
    }
    setLatency(Math.round(performance.now() - stoppedAt));
    setCard(result);
    setPhase('done');
    seq.current += 1;
    const id = seq.current;
    setTries((xs) => [{ id, text: target.current, result }, ...xs].slice(0, 8));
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

  const go = (d: number) => {
    if (busy) return;
    setIdx((i) => (i + d + set.sentences.length) % set.sentences.length);
    setPhase('idle');
    setCard({ kind: 'idle' });
    setGraph(EMPTY);
    setLatency(null);
  };
  const pickSet = (id: string) => {
    if (busy) return;
    setSetId(id);
    setIdx(0);
    setPhase('idle');
    setCard({ kind: 'idle' });
    setGraph(EMPTY);
    setLatency(null);
  };

  const zone = zoneOf(meter.db);
  const levelPct = meter.db === null ? 0 : Math.max(0, Math.min(1, (meter.db + 60) / 60));

  return (
    <div className={sub.stack}>
      <section className={sub.section} aria-labelledby="sn-h">
        <h2 id="sn-h" className="visually-hidden">읽을 문장</h2>
        <div className={css.top}>
          <Segmented
            label="문장 묶음" value={setId} onChange={pickSet}
            options={SENTENCE_SETS.map((s) => ({ value: s.id, label: s.title }))}
          />
          <ProgressTicks
            total={set.sentences.length} index={Math.min(idx, set.sentences.length - 1)} label={`${set.title} 문장`} unit="문장"
            isDone={(i) => readIds.has(set.sentences[i].id)} fit="compact"
          />
        </div>

        <div className={css.stage}>
          <p className={css.where}>{set.where.replace(/\s*·\s*/g, ', ')}</p>
          <div className={css.nav}>
            <button type="button" className={css.navBtn} onClick={() => go(-1)} disabled={busy} aria-label="이전 문장"><CaretLeft size={18} weight="bold" aria-hidden /></button>
            <button type="button" className={css.navBtn} onClick={() => go(1)} disabled={busy} aria-label="다음 문장"><CaretRight size={18} weight="bold" aria-hidden /></button>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={sentence.id} className={css.sentence} lang="ko"
              initial={calm ? { opacity: 0 } : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: calm ? 0.15 : 0.34, ease: EASE_OUT }}
            >
              {sentence.text}
            </motion.p>
          </AnimatePresence>
        </div>

        <div className={css.actions} data-phase={phase}>
          {phase === 'recording' ? (
            <button type="button" className={`${sub.cta} ${css.go}`} onClick={() => void finish()}><Stop size={20} weight="fill" aria-hidden />다 읽었어요</button>
          ) : phase === 'done' ? (
            <>
              <button type="button" className={`${sub.cta} ${css.go}`} onClick={() => go(1)}><ArrowRight size={20} weight="bold" aria-hidden />다음 문장</button>
              <button type="button" className={sub.quietBtn} onClick={() => void start()}><ArrowClockwise size={18} weight="bold" aria-hidden />다시 읽기</button>
            </>
          ) : (
            <button type="button" className={`${sub.cta} ${css.go}`} onClick={() => void start()} disabled={busy}>
              <Microphone size={20} weight="fill" aria-hidden />
              {phase === 'scoring' ? '듣는 중' : phase === 'starting' ? '마이크 여는 중' : '읽기 시작'}
            </button>
          )}
          <div className={css.status} role="status">
            {phase === 'recording' ? (
              <>
                <span className={css.recDot} data-calm={calm || undefined} aria-hidden />
                <span className={css.recText}>녹음 중 <span className="num">{meter.t.toFixed(1)}초</span><small> / {MAX_S}초</small></span>
                <span className={css.level} data-zone={zone} aria-hidden><i style={{ transform: `scaleX(${levelPct})` }} /></span>
              </>
            ) : (
              <span className={css.hintText}>
                {mic.state === 'denied' ? '주소창 왼쪽 자물쇠에서 마이크를 허용한 뒤 다시 눌러 주세요.'
                  : mic.state === 'unsupported' ? '이 브라우저에서는 마이크를 쓸 수 없어요.'
                  : mic.state === 'error' ? '마이크를 찾지 못했어요. 연결을 확인해 주세요.'
                  : phase === 'scoring' ? '그래프를 먼저 그렸어요.'
                  : phase === 'done' ? '같은 문장을 다시 읽거나 다음 문장으로 가요.'
                  : '누르고 문장을 읽어요. 말이 끝나면 저절로 멈춰요.'}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* the result right after reading: the 참고 점수 card (the only place the word appears), then the graph */}
      <ReferenceCard state={card} latencyMs={latency} />

      <section className={sub.section} aria-labelledby="take-h">
        <div className={sub.secHead}>
          <h2 id="take-h">높낮이와 크기</h2>
          <span className={css.legend} aria-hidden>
            <span><i data-k="line" />높낮이</span>
            <span><i data-k="bar" />크기</span>
            <span><i data-k="band" />알맞은 크기</span>
          </span>
        </div>
        <TakePlot points={graph.points} seconds={graph.seconds} live={graph.live} span={graph.span}
          empty={phase === 'starting' ? '마이크를 여는 중이에요' : '읽기 시작을 누르면 여기에 그려져요'} />
        <p className={css.plotNote}>선이 오르내리면 목소리가 높아지고 낮아진 거예요. 이 문장 안에서 내 목소리의 가운데를 기준으로 그리고, 크기는 이 기기 마이크를 기준으로 재요.</p>
      </section>

      {tries.length > 0 && (
        <section className={sub.section} aria-labelledby="tries-h">
          <div className={sub.secHead}>
            <h2 id="tries-h">이번 시도</h2>
            <span>화면을 나가면 지워져요</span>
          </div>
          <ol className={css.tries}>
            {tries.map((t) => (
              <li key={t.id}>
                <span className={css.tryText}>{t.text}</span>
                {t.result.kind === 'scored' ? (
                  <TickMeter value={BANDS.indexOf(t.result.band) + 1} total={3} size="sm"
                    label={`${BAND_COPY[t.result.band].step} (세 칸 중 ${BANDS.indexOf(t.result.band) + 1}칸)`} />
                ) : <span className={css.tryNone}>결과 없음</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <p className={css.privacy}><LockSimple size={14} weight="bold" aria-hidden />{PRIVACY}</p>
    </div>
  );
}
