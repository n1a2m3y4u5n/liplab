import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, Microphone, Stop } from '@phosphor-icons/react';
import { detectPitch, useMic } from '../components/practice/useMic';
import { useWidth } from '../components/charts/useWidth';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
import page from '../components/practice/page.module.css';
import { REF, VOWELS, bark, feedback, formants, setForPitch, summarize, type F12, type Feedback, type VoiceSet, type Vowel } from './formants';
import css from './instrument.module.css';
import v from './VowelInstrument.module.css';

const HOLD_MS = 2000;
/** What the learner can feel, not anatomy lessons: one line per vowel. */
const MOUTH: Record<Vowel, string> = {
  ㅏ: '입을 크게 벌리고 혀는 편하게 아래에 둬요.',
  ㅓ: '턱을 내리되 ㅏ보다 덜 벌리고, 입술은 둥글게 하지 않아요.',
  ㅗ: '입술을 동그랗게 앞으로 내밀어요.',
  ㅜ: 'ㅗ보다 입술을 더 작게 동그랗게 모아요.',
  ㅡ: '입꼬리를 옆으로 하고 입술은 평평하게 둬요.',
  ㅣ: '입꼬리를 옆으로 당기고 혀끝을 아랫니 뒤에 둬요.',
};
const SET_LABEL: Record<VoiceSet, string> = { m: '낮은 목소리', f: '높은 목소리' };

type Take = { id: number; target: Vowel; set: VoiceSet; auto: boolean; at: F12 & { n: number }; frames: F12[]; fb: Feedback };
type Phase = 'idle' | 'hold' | 'done' | 'none';

/**
 * S4 모음 만들기. Hold a vowel for two seconds; each voiced frame's F1/F2 lands on a vowel chart (front vowels left,
 * open vowels low, as in any phonetics chart), and the take's median becomes "my" point. The regions are broad
 * reference areas, and the feedback speaks about the mouth (open, round, forward), never about right or wrong.
 */
export function VowelInstrument() {
  const mic = useMic();
  const calm = useCalm();
  const [target, setTarget] = useState<Vowel>('ㅏ');
  const [setPick, setSetPick] = useState<VoiceSet | 'auto'>('auto');
  const [autoSet, setAutoSet] = useState<VoiceSet>('m');
  const [phase, setPhase] = useState<Phase>('idle');
  const [live, setLive] = useState<F12[]>([]);
  const [takes, setTakes] = useState<Take[]>([]);
  const raf = useRef(0);
  const seq = useRef(0);
  const voiceSet = setPick === 'auto' ? autoSet : setPick;
  const last = takes[0] && takes[0].target === target ? takes[0] : null;

  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const stop = useCallback(() => { cancelAnimationFrame(raf.current); setPhase('idle'); setLive([]); }, []);

  const run = useCallback(async () => {
    if (!(await mic.start())) return;
    const g = mic.graph();
    if (!g) return;
    const an = g.ctx.createAnalyser();
    an.fftSize = 2048;
    g.source.connect(an);
    const buf = new Float32Array(an.fftSize);
    const sr = g.ctx.sampleRate;
    const frames: F12[] = [];
    const pitches: number[] = [];
    const begin = performance.now();
    let n = 0;
    setPhase('hold');
    setLive([]);
    const tick = () => {
      const now = performance.now();
      if (n++ % 2 === 0) { // ~30 frames a second is plenty for a held vowel
        an.getFloatTimeDomainData(buf);
        let s = 0;
        for (let i = 0; i < buf.length; i++) s += buf[i]! * buf[i]!;
        const db = 10 * Math.log10(s / buf.length + 1e-12);
        const p = db > -48 ? detectPitch(buf, sr) : { hz: null, clarity: 0 };
        if (p.hz !== null && p.clarity > 0.7) {
          const f = formants(buf, sr);
          if (f) { frames.push(f); pitches.push(p.hz); if (!calm || frames.length % 6 === 0) setLive([...frames]); }
        }
      }
      if (now - begin < HOLD_MS) { raf.current = requestAnimationFrame(tick); return; }
      an.disconnect();
      const pitch = pitches.length ? [...pitches].sort((a, b) => a - b)[Math.floor(pitches.length / 2)]! : null;
      const auto = setForPitch(pitch);
      setAutoSet(auto);
      const set = setPick === 'auto' ? auto : setPick;
      const at = summarize(frames);
      if (!at) { setPhase('none'); setLive([]); return; }
      seq.current += 1;
      setTakes((xs) => [{ id: seq.current, target, set, auto: setPick === 'auto', at, frames, fb: feedback(at, target, set) }, ...xs].slice(0, 8));
      setLive([]);
      setPhase('done');
    };
    raf.current = requestAnimationFrame(tick);
  }, [calm, mic, setPick, target]);

  const busy = phase === 'hold';
  const blocked = mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'error';
  const words = last ? resultWords(last) : null;

  return (
    <div className={css.grid}>
      <div className={`${css.instrument} sq`}>
        <section className={css.panel} aria-labelledby="vw-set">
          <h2 id="vw-set" className="visually-hidden">모음과 기준 목소리</h2>
          <div className={v.vowels} role="radiogroup" aria-label="연습할 모음">
            {VOWELS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={k === target} className={v.vowel} onClick={() => { setTarget(k); setPhase('idle'); }} disabled={busy}>
                {k}
              </button>
            ))}
          </div>
          <p className={v.mouth}><b>{target}</b> {MOUTH[target]}</p>
        </section>

        <section className={css.panel} aria-labelledby="vw-map">
          <div className={css.panelHead}>
            <h2 id="vw-map">모음 지도</h2>
            <div className={page.seg} role="radiogroup" aria-label="기준 목소리">
              {(['auto', 'm', 'f'] as const).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={setPick === k} onClick={() => setSetPick(k)} disabled={busy}>
                  {k === 'auto' ? <>자동 <span className={css.sub}>{SET_LABEL[autoSet]}</span></> : SET_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
          <Chart set={voiceSet} target={target} live={live} take={phase === 'hold' ? null : last} />
          <div className={css.controls}>
            {busy ? (
              <button type="button" className={page.secondary} onClick={stop}><Stop size={18} weight="fill" aria-hidden />멈추기</button>
            ) : (
              <button type="button" className={page.primary} onClick={run} disabled={blocked}>
                {last ? <ArrowClockwise size={20} weight="bold" aria-hidden /> : <Microphone size={20} weight="fill" aria-hidden />}
                {last ? '한 번 더' : `‘${target}’ 소리 내기`}
              </button>
            )}
            <span className={css.hint}>{busy ? `‘${target}—’ 하고 2초 동안 이어서 소리 내요.` : '누르면 2초 동안 들어요. 한 숨에 길게 이어서 내요.'}</span>
          </div>
          {blocked && (
            <p className={css.blocked} role="alert">
              {mic.state === 'denied' ? '마이크 권한이 꺼져 있어요. 브라우저 주소창 옆 설정에서 마이크를 허용해 주세요.' : '이 기기에서는 마이크를 쓸 수 없어요.'}
            </p>
          )}
          <div className={css.result} aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              {phase === 'none' ? (
                <motion.div key="none" initial={false}>
                  <p className={css.headline}>모음 소리를 찾지 못했어요.</p>
                  <p className={css.subline}>입에서 한 뼘쯤 떨어져, 숨을 한 번 쉬고 같은 모음을 길게 이어서 내 주세요.</p>
                </motion.div>
              ) : last && words && phase !== 'hold' ? (
                <motion.div key={last.id} initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.24, ease: EASE_OUT }}>
                  <p className={css.headline}>{words.head}</p>
                  {words.tips.map((t) => <p key={t} className={css.subline}>{t}</p>)}
                  <dl className={css.stats}>
                    <div><dt>F1 · 입 벌림</dt><dd className="mono">{last.at.f1}<small> Hz</small></dd></div>
                    <div><dt>F2 · 혀 앞뒤</dt><dd className="mono">{last.at.f2}<small> Hz</small></dd></div>
                  </dl>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </section>
      </div>

      <aside className={css.side}>
        <section className={page.block} aria-labelledby="vw-how">
          <h2 id="vw-how" className={css.sideH}>이렇게 해요</h2>
          <ol className={css.steps}>
            <li><span>위에서 모음을 골라요. 아래 한 줄이 입 모양 요령이에요.</span></li>
            <li><span>버튼을 누르고 그 모음을 <b>2초 동안</b> 길게 이어서 내요.</span></li>
            <li><span>작은 점들이 소리 나는 동안의 자리, 큰 점이 이번 소리예요. 색칠된 범위 쪽으로 가 보세요.</span></li>
            <li><span>지도에서 위아래는 입을 벌린 정도, 왼쪽 오른쪽은 혀가 앞뒤로 간 정도예요.</span></li>
          </ol>
        </section>
        <section className={page.block} aria-labelledby="vw-tries">
          <div className={page.blockHead}>
            <h2 id="vw-tries" className={css.sideH}>이번 시도</h2>
            <span className={page.meta}>화면을 나가면 지워져요</span>
          </div>
          {takes.length === 0 ? <p className={page.note}>아직 없어요.</p> : (
            <ol className={css.tries}>
              {takes.map((t) => (
                <li key={t.id} data-even={t.fb.inside || undefined}>
                  <span className={css.tryText}>{t.target}<small>{t.fb.inside ? '범위 안' : `${t.fb.near} 쪽`}</small></span>
                  <span className="mono">{t.at.f1}·{t.at.f2}</span>
                  <span className={css.tryMark}>{t.fb.inside ? '안' : '↺'}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <p className={page.note}>
          <b>참고용이에요.</b> 모음의 자리는 사람마다 달라요. 범위는 표준어 성인 화자 연구의 평균을 반올림한 대략값이라, 범위 밖이어도 잘 알아듣는 발음일 수 있어요. 어린이 목소리는 범위보다 높게 나와요. 녹음은 저장하지 않아요.
        </p>
      </aside>
    </div>
  );
}

function resultWords(t: Take): { head: string; tips: string[] } {
  if (t.fb.inside) return { head: `‘${t.target}’ 범위 안이에요.`, tips: ['같은 입 모양으로 한 번 더 내 보면 자리가 굳어요.'] };
  if (t.fb.near === t.target) return { head: `‘${t.target}’ 쪽이지만 범위 밖이에요.`, tips: t.fb.tips };
  return { head: `‘${t.fb.near}’에 더 가까웠어요.`, tips: t.fb.tips.length ? t.fb.tips : [MOUTH[t.target]] };
}

const PAD = { l: 34, r: 12, t: 22, b: 44 };
// chart window in Bark, wide enough for both reference sets
const F1B = [bark(220), bark(1100)] as const;
const F2B = [bark(3200), bark(650)] as const; // reversed: front (high F2) on the left

function Chart({ set, target, live, take }: { set: VoiceSet; target: Vowel; live: F12[]; take: Take | null }) {
  const [ref, w] = useWidth<HTMLDivElement>(560, 260);
  const h = Math.round(Math.min(420, Math.max(260, w * 0.62)));
  const X = (f2: number) => PAD.l + ((bark(f2) - F2B[0]) / (F2B[1] - F2B[0])) * (w - PAD.l - PAD.r);
  const Y = (f1: number) => PAD.t + ((bark(f1) - F1B[0]) / (F1B[1] - F1B[0])) * (h - PAD.t - PAD.b);
  const rx = (0.9 / 0.7 / Math.abs(F2B[1] - F2B[0])) * (w - PAD.l - PAD.r); // the F2 axis runs backwards
  const ry = (0.9 / (F1B[1] - F1B[0])) * (h - PAD.t - PAD.b);
  const pts = take ? take.frames : live;
  const tgt = REF[set][target];
  const label = take
    ? `모음 지도. 이번 소리 F1 ${take.at.f1}Hz, F2 ${take.at.f2}Hz, ${take.fb.inside ? `${target} 범위 안` : `${take.fb.near}에 가까움`}`
    : `모음 지도. ${target} 범위를 표시했어요`;
  const ticks2 = useMemo(() => [3000, 2000, 1500, 1000, 700], []);
  const ticks1 = useMemo(() => [300, 500, 700, 900], []);
  return (
    <div ref={ref} className={v.chart}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        {ticks2.map((f) => (
          <g key={f}><line x1={X(f)} x2={X(f)} y1={PAD.t} y2={h - PAD.b} className={v.grid} /><text x={X(f)} y={h - PAD.b + 16} textAnchor="middle" className={v.tick}>{f >= 1000 ? `${f / 1000}k` : f}</text></g>
        ))}
        {ticks1.map((f) => (
          <g key={f}><line x1={PAD.l} x2={w - PAD.r} y1={Y(f)} y2={Y(f)} className={v.grid} /><text x={PAD.l - 6} y={Y(f) + 4} textAnchor="end" className={v.tick}>{f}</text></g>
        ))}
        <text x={w - PAD.r} y={h - 4} textAnchor="end" className={v.axis}>F2 · 혀가 뒤로 →</text>
        <text x={PAD.l - 30} y={PAD.t - 10} className={v.axis}>F1 · 입을 더 벌림 ↓</text>
        {VOWELS.map((k) => {
          const c = REF[set][k];
          return (
            <g key={k} className={v.region} data-on={k === target || undefined}>
              <ellipse cx={X(c.f2)} cy={Y(c.f1)} rx={rx} ry={ry} />
              <text x={X(c.f2)} y={Y(c.f1)} dominantBaseline="middle" textAnchor="middle">{k}</text>
            </g>
          );
        })}
        {pts.map((p, i) => <circle key={i} cx={X(p.f2)} cy={Y(p.f1)} r={2.5} className={v.frame} />)}
        {take && (
          <g>
            {!take.fb.inside && <line x1={X(take.at.f2)} y1={Y(take.at.f1)} x2={X(tgt.f2)} y2={Y(tgt.f1)} className={v.toward} />}
            <circle cx={X(take.at.f2)} cy={Y(take.at.f1)} r={8} className={v.me} />
            <text x={X(take.at.f2) + 12} y={Y(take.at.f1) - 10} className={v.meLabel}>나</text>
          </g>
        )}
      </svg>
    </div>
  );
}
