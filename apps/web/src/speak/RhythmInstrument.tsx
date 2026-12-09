import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Check } from '@phosphor-icons/react';
import { useMic } from '../components/practice/useMic';
import { radioKeys, rovingTab } from '../components/ui/radioKeys';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
import { markSpeakPass } from '../state/speakDone';
import { FOOT_LOCAL } from './copy';
import { Blocked, Foot, Go, Listening, Pick, TryMark, goDisabled, goLabel, wrap } from './parts';
import { STEPS, TEMPI, beatMs, compare, findNuclei, smooth, targetBeats, verdictText, type Frame, type RhythmResult, type Tempo } from './rhythm';
import css from './instrument.module.css';

/** Everyday phrases, 4–8 syllables, one or more word breaks (띄어 읽기). */
const PHRASES = ['물 주세요', '괜찮아요', '안녕하세요', '감사합니다', '다시 말해 주세요', '오늘 몇 시에 만나요', '천천히 말씀해 주세요'];
const COUNT_IN = 3;
const LEAD = 400; // ms kept before the first beat, for early starters
const TAIL = 900; // ms kept after the last beat

type Phase = 'idle' | 'count' | 'take' | 'done';
type Try = { id: number; phrase: string; tempo: Tempo; result: RhythmResult; frames: Frame[] };

// 진동은 손에 드는 기기에서만 뜻이 있다(PC 크롬에도 vibrate가 있지만 아무 일도 하지 않는다)
const canBuzz = typeof navigator !== 'undefined' && 'vibrate' in navigator
  && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/**
 * 칸의 실제 폭과 높이: 그림을 무대 크기 그대로 그린다. 칸이 나중에 생겨도(준비가 끝난 뒤) 재도록 콜백 ref로 붙인다.
 * 예전에는 처음 그릴 때 칸이 없으면 끝내 재지 않아 600px 그대로 남아 휴대폰에서 가로로 넘쳤다. 처음 값도 휴대폰 폭에 맞춘다.
 */
function useBox<T extends HTMLElement>(initial = { w: 320, h: 300 }) {
  const [el, setEl] = useState<T | null>(null);
  const [box, setBox] = useState(initial);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.max(200, Math.round(e.contentRect.width)), h: Math.max(150, Math.round(e.contentRect.height)) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, box] as const;
}

/**
 * S3 길이와 박자 (결정 0020 단순하고 꽉 찬 화면). 하늘색 무대 하나가 주인공이다: 위쪽 줄에서 문장을 고르고, 가운데에
 * 음절 칸이 박자 자리에 크게 놓인다. 칸 아래 줄은 말하기 전부터 본보기 박자 막대(옅은 보라)로 차 있고, 말하고 나면
 * 그 위에 내 음절이 진한 보라로 겹친다. 시작하면 숫자 3, 2, 1 뒤에 칸이 하나씩 켜진다(되는 기기에서는 진동도).
 * 계단 둘: '천천히 고르게'(첫 계단) → '자연 리듬'(낱말 끝을 조금 길게, rhythm.ts). 빠르기는 '음절/초'가 아니라 이름과
 * 결과 문장으로만 말한다. 녹음은 저장하지도 보내지도 않는다.
 */
export function RhythmInstrument() {
  const mic = useMic();
  const calm = useCalm();
  const [phrase, setPhrase] = useState(PHRASES[2]!);
  const [tempo, setTempo] = useState<Tempo>('slow');
  const [buzz, setBuzz] = useState(canBuzz);
  const [phase, setPhase] = useState<Phase>('idle');
  const [count, setCount] = useState(COUNT_IN);
  const [lit, setLit] = useState(0);
  const [tries, setTries] = useState<Try[]>([]);
  const raf = useRef(0);
  const head = useRef<SVGLineElement>(null);
  const seq = useRef(0);

  const beats = useMemo(() => targetBeats(phrase, tempo), [phrase, tempo]);
  const last = tries[0] && tries[0].phrase === phrase && tries[0].tempo === tempo ? tries[0] : null;
  const busy = phase === 'count' || phase === 'take';

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setPhase('idle');
    setLit(0);
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => { if (busy) stop(); }, [phrase, tempo]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useCallback(async () => {
    if (!(await mic.start())) return;
    const b = beatMs(tempo);
    const lastT = beats[beats.length - 1]!.t;
    const begin = performance.now();
    const t0 = begin + COUNT_IN * b;
    const end = t0 + lastT + b + TAIL;
    const frames: Frame[] = [];
    let shownCount = -1, shownLit = -1;
    const tap = () => { if (buzz && canBuzz) navigator.vibrate(28); };
    setPhase('count');
    setLit(0);
    const tick = () => {
      const now = performance.now();
      const f = mic.read();
      if (f && now >= t0 - LEAD) frames.push({ t: now - t0, db: f.db });
      if (now < t0) {
        const c = COUNT_IN - Math.floor((now - begin) / b);
        if (c !== shownCount) { shownCount = c; setCount(c); tap(); }
      } else {
        const l = beats.filter((x) => x.t <= now - t0).length;
        if (shownLit < 0) setPhase('take');
        if (l !== shownLit) { shownLit = l; setLit(l); if (l <= beats.length) tap(); }
        if (head.current) head.current.style.setProperty('--x', String((now - t0) / (lastT + b)));
      }
      if (now < end) { raf.current = requestAnimationFrame(tick); return; }
      const found = findNuclei(frames);
      const result = compare(beats, found, tempo);
      seq.current += 1;
      setTries((xs) => [{ id: seq.current, phrase, tempo, result, frames }, ...xs].slice(0, 6));
      setPhase('done');
    };
    raf.current = requestAnimationFrame(tick);
  }, [beats, buzz, mic, phrase, tempo]);

  const words = verdictText(last?.result.verdict ?? { kind: 'none' }, beats);
  const even = last?.result.verdict.kind === 'even';
  const spaced = /\s/.test(phrase.trim());
  const shownResult = phase === 'done' || phase === 'idle' ? last : null;
  // 학습 탭 진도(state/speakDone): 본보기 박자와 비슷했던 날만 센다
  useEffect(() => { if (tries[0]?.result.verdict.kind === 'even') markSpeakPass('S3'); }, [tries]);

  return (
    <div className={css.body}>
      <section className={css.stage} data-kind="rhythm" aria-labelledby="rh-h">
        <h2 id="rh-h" className="visually-hidden">박자</h2>
        <div className={css.stageTop}>
          <div className={css.chips} role="radiogroup" aria-label="연습할 문장" onKeyDown={radioKeys}>
            {PHRASES.map((p, i) => (
              <button key={p} type="button" role="radio" aria-checked={p === phrase} tabIndex={rovingTab(p === phrase, i, true)}
                className={css.chip} onClick={() => setPhrase(p)} disabled={busy}>
                {p}
              </button>
            ))}
          </div>
        </div>
        <div className={css.laneHead}>
          <Pick label="리듬" value={tempo} busy={busy} onChange={setTempo}
            options={STEPS.map((k) => ({ value: k, label: wrap(TEMPI[k].label) }))} />
          {/* 칸 모양이 왜 그런지 한 마디(까닭이 있을 때만): 첫 계단은 띄어 쓴 곳 반 박자 쉼, 둘째 계단은 낱말 끝 늘이기 */}
          {(tempo === 'natural' || spaced) && (
            <span className={css.stageNote}>{tempo === 'natural' ? '낱말 끝 음절은 조금 길게 이어요' : '띄어 쓴 곳은 반 박자 쉬어요'}</span>
          )}
          {canBuzz && (
            <label className={css.toggle}>
              <input type="checkbox" checked={buzz} onChange={(e) => setBuzz(e.target.checked)} />
              진동 박자
            </label>
          )}
        </div>
        <Timeline beats={beats} tempo={tempo} lit={phase === 'take' ? lit : phase === 'count' ? 0 : -1} count={phase === 'count' ? count : 0}
          result={shownResult?.result ?? null} frames={shownResult?.frames ?? null}
          headRef={head} live={phase === 'take' && !calm} />
      </section>

      <div className={css.act}>
        <div className={css.btns}>
          {busy ? <Listening onClick={stop} verb="멈추기" /> : (
            <Go again={!!last} onClick={run} disabled={goDisabled(mic.state)}
              label={last && mic.state !== 'denied' && mic.state !== 'error' ? '한 번 더' : goLabel(mic.state, '박자 맞춰 말하기 시작')} />
          )}
          {/* 첫 계단에서 본보기와 비슷했으면 다음 할 일은 단추 이름이 말한다(디자이너 3차 채점: 결과 칩의 꼬리 문장 대신) */}
          {!busy && even && tempo === 'slow' && (
            <button type="button" className={css.line} onClick={() => setTempo('natural')}>
              자연 리듬 해 보기<ArrowRight size={20} weight="bold" aria-hidden />
            </button>
          )}
        </div>
        <div className={css.say} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            {last && !busy ? (
              <motion.div key={last.id} className={css.out} initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                transition={{ duration: 0.26, ease: EASE_OUT }}>
                <p className={css.result} data-ok={even || undefined}>
                  <span className={css.resultIcon} aria-hidden>{even ? <Check size={18} weight="bold" /> : <ArrowClockwise size={18} weight="bold" />}</span>
                  <span className={css.resultText}><b>{words.head}</b><span>{words.sub}</span></span>
                </p>
                <dl className={css.stats}>
                  <div><dt>찾은 음절</dt><dd>{last.result.aligned.length}<small>/{beats.length}</small></dd></div>
                  <div><dt>빠르기</dt><dd>{paceWords(last.result.pace)}</dd></div>
                </dl>
              </motion.div>
            ) : (
              <motion.p key="hint" className={css.hint} initial={false}>
                {phase === 'count' ? <>준비 <b className={css.big}>{count}</b> 숫자가 끝나면 첫 칸부터 말해요.</>
                  : phase === 'take' ? '칸이 켜질 때 그 음절을 말해요.'
                  : '숫자 3, 2, 1 뒤에 첫 칸이 켜져요.'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
      <Blocked state={mic.state} />
      <Foot line={FOOT_LOCAL} />

      {tries.length > 0 && (
        <section className={css.tries} aria-labelledby="rh-tries">
          <div className={css.triesHead}>
            <h2 id="rh-tries">이번 시도</h2>
          </div>
          <ol>
            {tries.map((t) => {
              const ok = t.result.verdict.kind === 'even';
              return (
                <li key={t.id} data-ok={ok || undefined}>
                  <TryMark ok={ok} okText="본보기 박자와 비슷함" />
                  <b>{t.phrase}</b>
                  <span>{TEMPI[t.tempo].label} · {t.result.aligned.length}/{targetBeats(t.phrase, t.tempo).length}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}

/** the overall pace as a sentence (the take's span over the model's: 1 is the same) */
function paceWords(pace: number | null): string {
  if (pace === null) return '알 수 없어요';
  if (pace > 1.25) return '조금 느려요';
  if (pace < 0.8) return '조금 빨라요';
  return '알맞은 빠르기예요';
}

/**
 * 박자 그림: 위 줄은 본보기 음절 칸(박자 자리에, 폭은 음절 길이), 아래 줄은 말하기 전부터 같은 자리·같은 폭의 본보기
 * 박자 막대(옅은 보라)로 차 있다. 말한 뒤에는 그 위에 내 음절(진한 보라 막대)과 소리 크기 선이 겹친다.
 * 칸은 음절의 박(t)보다 조금 앞에서 시작한다: 모음 봉우리(내 음절이 잡히는 때)가 칸 앞쪽에 놓이게.
 */
function Timeline({ beats, tempo, lit, count, result, frames, headRef, live }: {
  beats: ReturnType<typeof targetBeats>; tempo: Tempo; lit: number; count: number; result: RhythmResult | null; frames: Frame[] | null;
  headRef: React.RefObject<SVGLineElement | null>; live: boolean;
}) {
  const [ref, { w, h }] = useBox<HTMLDivElement>();
  const b = beatMs(tempo);
  const lead = b * 0.35;
  const lastB = beats[beats.length - 1]!;
  const lastT = lastB.t;
  // 칸이 무대 가운데에 오게 앞뒤 여백을 비슷하게(늦게 낸 음절이 놓일 자리만 뒤를 조금 더)
  const from = -lead - b * 0.25;
  const to = Math.max(lastT - lead + lastB.d, lastT + b * 0.6) + b * 0.25;
  const x = (t: number) => 4 + ((t - from) / (to - from)) * (w - 8);
  const span = (d: number) => Math.max(14, x(d * 0.88) - x(0));
  const boxW = span(b);
  // 칸은 폭에 맞춘 높이: 좁은 화면에서 길쭉한 막대가 되지 않게
  const boxH = Math.round(Math.min(150, h * 0.46, Math.max(64, boxW * 1.3 + 16)));
  const gap = Math.round(Math.max(26, h * 0.1));
  const laneTop = boxH + gap;
  const laneH = Math.max(56, h - laneTop);
  const barTop = laneTop + 34;
  const barH = Math.max(20, laneH - 34 - 12);
  const fs = Math.round(Math.max(18, Math.min(44, boxW * 0.52, boxH * 0.4)));

  // the take's level, shifted like the nuclei, drawn as a quiet line through my bars
  const trace = useMemo(() => {
    if (!frames?.length || !result?.aligned.length) return null;
    const shift = result.shift;
    const f = smooth(frames).filter((p) => p.t + shift >= from && p.t + shift <= to);
    if (!f.length) return null;
    const lo = Math.min(...f.map((p) => p.db)), hi = Math.max(...f.map((p) => p.db));
    const y = (db: number) => barTop + barH - ((db - lo) / Math.max(1, hi - lo)) * barH;
    return `M${f.map((p) => `${x(p.t + shift).toFixed(1)} ${y(p.db).toFixed(1)}`).join('L')}`;
  }, [frames, result, w, h]); // eslint-disable-line react-hooks/exhaustive-deps

  const offsets = result?.offsets ?? [];
  const worst = result?.verdict.kind === 'uneven' ? result.verdict.at : -1;
  const label = result
    ? `본보기 ${beats.length}음절, 내 소리에서 ${result.aligned.length}음절을 찾았어요`
    : `본보기 ${beats.length}음절: ${beats.map((s) => s.syl).join(' ')}`;

  return (
    <div ref={ref} className={css.timeline} data-count={count || undefined} style={{ ['--beat' as string]: `${b}ms` }}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        <rect x={0} y={laneTop} width={w} height={laneH} rx={20} className={css.lane} />
        {/* 본보기 박자 막대: 말하기 전부터 아래 줄을 채운다(칸과 같은 자리, 같은 폭) */}
        {beats.map((s, i) => {
          const bw = span(s.d);
          return <rect key={i} x={x(s.t - lead)} y={barTop} width={bw} height={barH} rx={Math.min(12, bw / 2)} className={css.model} />;
        })}
        {beats.map((s, i) => {
          const x0 = x(s.t - lead);
          const bw = span(s.d);
          return (
            <g key={i} className={css.beat} data-on={lit > i || undefined} data-now={lit === i + 1 || undefined} data-worst={worst === i || undefined}>
              <rect x={x0} y={0} width={bw} height={boxH} rx={Math.min(18, boxW * 0.28)} />
              <text x={x0 + bw / 2} y={boxH / 2} dominantBaseline="central" textAnchor="middle" style={{ fontSize: fs }}>{s.syl}</text>
              {offsets.length > 0 && result && (
                <line x1={x(s.t)} x2={x(result.aligned[i]!)} y1={boxH + 4} y2={barTop - 4} className={css.link} />
              )}
            </g>
          );
        })}
        {trace && <path d={trace} className={css.trace} />}
        {result?.aligned.map((t, i) => (
          <rect key={i} x={x(t) - 7} y={barTop + barH * 0.12} width={14} height={barH * 0.76} rx={7} className={css.mine} data-worst={worst === i || undefined} />
        ))}
        {live && <line ref={headRef} x1={x(0)} x2={x(0)} y1={-4} y2={h + 4} className={css.head}
          style={{ ['--span' as string]: `${x(lastT + b) - x(0)}px`, ['--max' as string]: `${x(to) - x(0)}px` }} />}
      </svg>
      <span className={css.laneName} style={{ top: laneTop + 8 }} aria-hidden>{result ? '본보기와 내 소리' : '본보기 박자'}</span>
      {count > 0 && <div className={css.count} aria-hidden><b>{count}</b></div>}
    </div>
  );
}
