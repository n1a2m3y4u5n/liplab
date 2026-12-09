import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, CaretDown, Check, Microphone, Stop } from '@phosphor-icons/react';
import { useMic } from '../components/practice/useMic';
import { radioKeys, rovingTab } from '../components/ui/radioKeys';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
import { TEMPI, beatMs, compare, findNuclei, smooth, targetBeats, verdictText, type Frame, type RhythmResult, type Tempo } from './rhythm';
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

/** 칸의 실제 폭과 높이: 그림을 무대 크기 그대로 그린다 */
function useBox<T extends HTMLElement>(initial = { w: 600, h: 300 }) {
  const ref = useRef<T>(null);
  const [box, setBox] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.max(200, Math.round(e.contentRect.width)), h: Math.max(150, Math.round(e.contentRect.height)) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

/**
 * S3 길이와 박자 (결정 0020 단순하고 꽉 찬 화면). 하늘색 무대 하나가 주인공이다: 위쪽 줄에서 문장을 고르고, 가운데에
 * 음절 칸이 박자 자리에 크게 놓인다. 칸 아래 '내 소리' 줄에는 내 음절이 놓일 빈 칸(점선)이 미리 보이고, 말하고 나면
 * 그 자리에 내 음절 막대가 찍힌다. 시작하면 숫자 3, 2, 1 뒤에 칸이 하나씩 켜진다(되는 기기에서는 진동도).
 * 빠르기는 '음절/초'가 아니라 이름(천천히, 보통)과 결과 문장으로만 말한다. 녹음은 저장하지도 보내지도 않는다.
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
  const blocked = mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'error';
  const spaced = /\s/.test(phrase.trim());
  const shownResult = phase === 'done' || phase === 'idle' ? last : null;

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
          <div className={css.seg} role="radiogroup" aria-label="빠르기" onKeyDown={radioKeys}>
            {(Object.keys(TEMPI) as Tempo[]).map((k, i) => (
              <button key={k} type="button" role="radio" aria-checked={tempo === k} tabIndex={rovingTab(tempo === k, i, true)} onClick={() => setTempo(k)} disabled={busy}>
                {TEMPI[k].label}
              </button>
            ))}
          </div>
          {/* 칸 사이가 왜 벌어졌는지 한 마디(띄어 쓴 곳은 반 박자 쉰다) */}
          <span className={css.stageNote}>{spaced ? '띄어 쓴 곳은 반 박자 쉬어요' : '칸 하나에 한 음절씩 말해요'}</span>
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
          {busy ? (
            <button type="button" className={css.line} onClick={stop}><Stop size={20} weight="fill" aria-hidden />멈추기</button>
          ) : (
            <button type="button" className={css.go} onClick={run} disabled={blocked || mic.state === 'asking'}>
              {last ? <ArrowClockwise size={22} weight="bold" aria-hidden /> : <Microphone size={22} weight="fill" aria-hidden />}
              {last ? '한 번 더' : '시작하기'}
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
                  : mic.state === 'live' ? '숫자 3, 2, 1 뒤에 칸이 하나씩 켜져요. 켜질 때 그 음절을 말해요.'
                  : '마이크를 켜면 숫자 3, 2, 1 뒤에 칸이 하나씩 켜져요.'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
      {blocked && (
        <p className={css.blocked} role="alert">
          {mic.state === 'denied' ? '주소창 왼쪽 자물쇠 모양을 눌러 마이크를 허용한 뒤 다시 시도해 주세요.' : '이 기기에서는 마이크를 쓸 수 없어요. 최신 크롬, 사파리, 엣지에서 열어 주세요.'}
        </p>
      )}

      {tries.length > 0 && (
        <section className={css.tries} aria-labelledby="rh-tries">
          <div className={css.triesHead}>
            <h2 id="rh-tries">이번 시도</h2>
            <span>화면을 나가면 지워져요</span>
          </div>
          <ol>
            {tries.map((t) => {
              const ok = t.result.verdict.kind === 'even';
              return (
                <li key={t.id} data-ok={ok || undefined}>
                  <span className={css.tryMark} aria-label={ok ? '박자가 고름' : '다시 해 보기'}>
                    {ok ? <Check size={14} weight="bold" /> : <ArrowClockwise size={14} weight="bold" />}
                  </span>
                  <b>{t.phrase}</b>
                  <span>{TEMPI[t.tempo].label} · {t.result.aligned.length}/{targetBeats(t.phrase, t.tempo).length}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <details className={css.how}>
        <summary>처음이라면 이렇게 해요<CaretDown size={18} weight="bold" aria-hidden /></summary>
        <ol className={css.steps}>
          <li>문장과 빠르기를 골라요. 처음에는 <b>천천히</b>로 해요.</li>
          <li>시작하면 숫자가 3, 2, 1로 바뀌어요. 그다음 칸이 하나씩 켜질 때 그 음절을 말해요.</li>
          <li>띄어 쓴 곳에서는 반 박자 쉬어요.</li>
          <li>아래 줄의 보라 막대가 내 음절이에요. 위 칸과 줄이 맞을수록 박자가 고른 거예요.</li>
        </ol>
      </details>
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
 * 박자 그림: 위 줄은 본보기 음절 칸(박자 자리에), 아래 '내 소리' 줄은 내 음절. 말하기 전에는 아래 줄에 빈 칸(점선)이
 * 본보기와 같은 자리에 서 있고, 말한 뒤에는 그 자리에 보라 막대와 소리 크기 선이 놓인다.
 */
function Timeline({ beats, tempo, lit, count, result, frames, headRef, live }: {
  beats: ReturnType<typeof targetBeats>; tempo: Tempo; lit: number; count: number; result: RhythmResult | null; frames: Frame[] | null;
  headRef: React.RefObject<SVGLineElement | null>; live: boolean;
}) {
  const [ref, { w, h }] = useBox<HTMLDivElement>();
  const b = beatMs(tempo);
  const lastT = beats[beats.length - 1]!.t;
  // 칸이 무대 가운데에 오게 앞뒤 여백을 같게(늦게 낸 음절이 놓일 자리만 뒤를 조금 더)
  const from = -b * 0.55, to = lastT + b * 0.7;
  const x = (t: number) => 4 + ((t - from) / (to - from)) * (w - 8);
  const boxW = Math.max(18, x(b * 0.78) - x(0));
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
        {beats.map((s, i) => {
          const cx = x(s.t);
          return (
            <g key={i} className={css.beat} data-on={lit > i || undefined} data-now={lit === i + 1 || undefined} data-worst={worst === i || undefined}>
              <rect x={cx - boxW / 2} y={0} width={boxW} height={boxH} rx={Math.min(18, boxW * 0.28)} />
              <text x={cx} y={boxH / 2} dominantBaseline="central" textAnchor="middle" style={{ fontSize: fs }}>{s.syl}</text>
              {!result && <rect x={cx - 7} y={barTop} width={14} height={barH} rx={7} className={css.slot} />}
              {offsets.length > 0 && result && (
                <line x1={cx} x2={x(result.aligned[i]!)} y1={boxH + 4} y2={barTop - 4} className={css.link} />
              )}
            </g>
          );
        })}
        {trace && <path d={trace} className={css.trace} />}
        {result?.aligned.map((t, i) => (
          <rect key={i} x={x(t) - 5} y={barTop} width={10} height={barH} rx={5} className={css.mine} data-worst={worst === i || undefined} />
        ))}
        {live && <line ref={headRef} x1={x(0)} x2={x(0)} y1={-4} y2={h + 4} className={css.head}
          style={{ ['--span' as string]: `${x(lastT + b) - x(0)}px`, ['--max' as string]: `${x(to) - x(0)}px` }} />}
      </svg>
      <span className={css.laneName} style={{ top: laneTop + 8 }} aria-hidden>내 소리</span>
      {count > 0 && <div className={css.count} aria-hidden><b>{count}</b></div>}
    </div>
  );
}
