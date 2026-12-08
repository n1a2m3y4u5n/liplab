import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, Microphone, Stop } from '@phosphor-icons/react';
import { useMic } from '../components/practice/useMic';
import { useWidth } from '../components/charts/useWidth';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
import page from '../components/practice/page.module.css';
import { TEMPI, beatMs, compare, findNuclei, smooth, targetBeats, verdictText, type Frame, type RhythmResult, type Tempo } from './rhythm';
import css from './RhythmInstrument.module.css';

/** Everyday phrases, 4–8 syllables, one or more word breaks (띄어 읽기). */
const PHRASES = ['물 주세요', '괜찮아요', '안녕하세요', '감사합니다', '다시 말해 주세요', '오늘 몇 시에 만나요', '천천히 말씀해 주세요'];
const COUNT_IN = 3;
const LEAD = 400; // ms kept before the first beat, for early starters
const TAIL = 900; // ms kept after the last beat

type Phase = 'idle' | 'count' | 'take' | 'done';
type Try = { id: number; phrase: string; tempo: Tempo; result: RhythmResult; frames: Frame[] };

const canBuzz = typeof navigator !== 'undefined' && 'vibrate' in navigator;

/**
 * S3 길이와 박자. A visual (and, where the device can, haptic) beat: three count-in ticks, then each syllable box
 * lights on its beat while the learner says the phrase. After the take, the level peaks found in the recording sit
 * under the boxes, shifted so the first one starts with the first box. Nothing is recorded to disk or sent anywhere.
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
  const blocked = mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'error';

  return (
    <div className={css.grid}>
      <div className={`${css.instrument} sq`}>
        <section className={css.panel} aria-labelledby="rh-set">
          <h2 id="rh-set" className="visually-hidden">문장과 빠르기</h2>
          <div className={css.phrases} role="radiogroup" aria-label="연습할 문장">
            {PHRASES.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={p === phrase} className={css.phrase} onClick={() => setPhrase(p)} disabled={busy}>
                {p}
                <small className="mono">{targetBeats(p, 'normal').length}</small>
              </button>
            ))}
          </div>
          <div className={css.row}>
            <div className={page.seg} role="radiogroup" aria-label="빠르기">
              {(Object.keys(TEMPI) as Tempo[]).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={tempo === k} onClick={() => setTempo(k)} disabled={busy}>
                  {TEMPI[k].label} <span className={`${css.sub} mono`}>{TEMPI[k].sps}음절/초</span>
                </button>
              ))}
            </div>
            {canBuzz && (
              <label className={css.buzz}>
                <input type="checkbox" checked={buzz} onChange={(e) => setBuzz(e.target.checked)} />
                진동으로 박자 받기
              </label>
            )}
          </div>
        </section>

        <section className={css.panel} aria-labelledby="rh-beat">
          <div className={css.panelHead}>
            <h2 id="rh-beat">박자</h2>
            <span className={css.state} aria-live="polite">
              {phase === 'count' ? <>준비 <b className="mono">{count}</b></> : phase === 'take' ? '눈금이 켜질 때 한 음절씩' : ''}
            </span>
          </div>
          <Timeline beats={beats} tempo={tempo} lit={phase === 'take' ? lit : phase === 'count' ? 0 : -1} count={phase === 'count' ? count : 0}
            result={phase === 'done' || phase === 'idle' ? last?.result ?? null : null} frames={phase === 'done' || phase === 'idle' ? last?.frames ?? null : null}
            headRef={head} live={phase === 'take' && !calm} />
          <div className={css.controls}>
            {busy ? (
              <button type="button" className={page.secondary} onClick={stop}><Stop size={18} weight="fill" aria-hidden />멈추기</button>
            ) : (
              <button type="button" className={page.primary} onClick={run} disabled={blocked}>
                {last ? <ArrowClockwise size={20} weight="bold" aria-hidden /> : <Microphone size={20} weight="fill" aria-hidden />}
                {last ? '한 번 더' : '시작하기'}
              </button>
            )}
            <span className={css.hint}>{mic.state === 'live' || busy ? '세 번 깜빡인 뒤 첫 음절을 말해요.' : '마이크를 켜고 세 번 깜빡인 뒤 시작해요.'}</span>
          </div>
          {blocked && (
            <p className={css.blocked} role="alert">
              {mic.state === 'denied' ? '마이크 권한이 꺼져 있어요. 브라우저 주소창 옆 설정에서 마이크를 허용해 주세요.' : '이 기기에서는 마이크를 쓸 수 없어요.'}
            </p>
          )}
          <div className={css.result} aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              {last && phase !== 'take' && phase !== 'count' && (
                <motion.div key={last.id} initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  transition={{ duration: 0.24, ease: EASE_OUT }}>
                  <p className={css.headline}>{words.head}</p>
                  <p className={css.subline}>{words.sub}</p>
                  <dl className={css.stats}>
                    <div><dt>찾은 음절</dt><dd className="mono">{last.result.aligned.length}<small>/{beats.length}</small></dd></div>
                    <div><dt>빠르기</dt><dd className="mono">{last.result.pace === null ? '—' : `${Math.round(100 / last.result.pace)}%`}</dd></div>
                  </dl>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </section>
      </div>

      <aside className={css.side}>
        <section className={page.block} aria-labelledby="rh-how">
          <h2 id="rh-how" className={css.sideH}>이렇게 해요</h2>
          <ol className={css.steps}>
            <li><span>문장과 빠르기를 골라요. 처음에는 <b>천천히</b>로 해요.</span></li>
            <li><span>시작하면 숫자가 3, 2, 1로 바뀌어요. 그다음 칸이 하나씩 켜질 때 그 음절을 말해요.</span></li>
            <li><span>띄어 쓴 곳에서는 반 박자 쉬어요.</span></li>
            <li><span>아래 줄의 막대가 내 음절이에요. 위 칸과 줄이 맞을수록 박자가 고른 거예요.</span></li>
          </ol>
        </section>
        <section className={page.block} aria-labelledby="rh-tries">
          <div className={page.blockHead}>
            <h2 id="rh-tries" className={css.sideH}>이번 시도</h2>
            <span className={page.meta}>화면을 나가면 지워져요</span>
          </div>
          {tries.length === 0 ? <p className={page.note}>아직 없어요.</p> : (
            <ol className={css.tries}>
              {tries.map((t) => (
                <li key={t.id} data-even={t.result.verdict.kind === 'even' || undefined}>
                  <span className={css.tryText}>{t.phrase}<small>{TEMPI[t.tempo].label}</small></span>
                  <span className="mono">{t.result.aligned.length}/{targetBeats(t.phrase, t.tempo).length}</span>
                  <span className={css.tryMark}>{t.result.verdict.kind === 'even' ? '고름' : t.result.verdict.kind === 'none' ? '—' : '↺'}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <p className={page.note}>
          <b>참고용이에요.</b> 소리 크기가 높아지는 곳을 음절로 세요. 빠르게 이어진 두 음절은 하나로 잡힐 수 있어요. 녹음은 저장하지 않고, 이 기기 밖으로 보내지 않아요.
        </p>
      </aside>
    </div>
  );
}

const ROW = { box: 10, boxH: 40, mine: 66, mineH: 34, h: 112 } as const;

function Timeline({ beats, tempo, lit, count, result, frames, headRef, live }: {
  beats: ReturnType<typeof targetBeats>; tempo: Tempo; lit: number; count: number; result: RhythmResult | null; frames: Frame[] | null;
  headRef: React.RefObject<SVGLineElement | null>; live: boolean;
}) {
  const [ref, w] = useWidth<HTMLDivElement>(560, 240);
  const b = beatMs(tempo);
  const lastT = beats[beats.length - 1]!.t;
  const from = -b * 0.35, to = lastT + b * 1.05;
  const x = (t: number) => 8 + ((t - from) / (to - from)) * (w - 16);
  const boxW = Math.max(14, x(b * 0.74) - x(0));

  // the take's level, shifted like the nuclei, drawn as a quiet trace under my bars
  const trace = useMemo(() => {
    if (!frames?.length || !result?.aligned.length) return null;
    const shift = result.shift;
    const f = smooth(frames).filter((p) => p.t + shift >= from && p.t + shift <= to);
    if (!f.length) return null;
    const lo = Math.min(...f.map((p) => p.db)), hi = Math.max(...f.map((p) => p.db));
    const y = (db: number) => ROW.mine + ROW.mineH - ((db - lo) / Math.max(1, hi - lo)) * ROW.mineH;
    return `M${f.map((p) => `${x(p.t + shift).toFixed(1)} ${y(p.db).toFixed(1)}`).join('L')}`;
  }, [frames, result, w]); // eslint-disable-line react-hooks/exhaustive-deps

  const offsets = result?.offsets ?? [];
  const worst = result?.verdict.kind === 'uneven' ? result.verdict.at : -1;
  const label = result
    ? `본보기 ${beats.length}음절, 내 소리에서 ${result.aligned.length}음절을 찾았어요`
    : `본보기 ${beats.length}음절: ${beats.map((s) => s.syl).join(' ')}`;

  return (
    <div ref={ref} className={css.timeline} data-count={count || undefined}>
      <svg width={w} height={ROW.h} viewBox={`0 0 ${w} ${ROW.h}`} role="img" aria-label={label}>
        <line x1={8} x2={w - 8} y1={ROW.mine + ROW.mineH} y2={ROW.mine + ROW.mineH} className={css.base} />
        {beats.map((s, i) => {
          const cx = x(s.t);
          const on = lit > i;
          return (
            <g key={i} className={css.beat} data-on={on || undefined} data-now={lit === i + 1 || undefined} data-worst={worst === i || undefined}>
              <rect x={cx - boxW / 2} y={ROW.box} width={boxW} height={ROW.boxH} rx={8} />
              <text x={cx} y={ROW.box + ROW.boxH / 2 + 1} dominantBaseline="middle" textAnchor="middle">{s.syl}</text>
              {offsets.length > 0 && result && (
                <line x1={cx} x2={x(result.aligned[i]!)} y1={ROW.box + ROW.boxH + 2} y2={ROW.mine - 2} className={css.link} />
              )}
            </g>
          );
        })}
        {trace && <path d={trace} className={css.trace} />}
        {result?.aligned.map((t, i) => (
          <rect key={i} x={x(t) - 2.5} y={ROW.mine} width={5} height={ROW.mineH} rx={2.5} className={css.mine} data-worst={worst === i || undefined} />
        ))}
        {live && <line ref={headRef} x1={x(0)} x2={x(0)} y1={4} y2={ROW.h - 4} className={css.head}
          style={{ ['--from' as string]: `${x(0)}px`, ['--span' as string]: `${x(lastT + b) - x(0)}px` }} />}
      </svg>
      {count > 0 && <div className={css.count} aria-hidden><b className="mono">{count}</b></div>}
      <div className={css.legend} aria-hidden>
        <span><i data-k="beat" />본보기 박자</span>
        <span><i data-k="mine" />내 음절</span>
        <span><i data-k="trace" />내 소리 크기</span>
      </div>
    </div>
  );
}
