import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, CaretDown, Check, Microphone, Stop } from '@phosphor-icons/react';
import { detectPitch, useMic } from '../components/practice/useMic';
import { radioKeys, rovingTab } from '../components/ui/radioKeys';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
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

/** 칸의 실제 폭과 높이: 지도를 무대 크기 그대로 그린다 */
function useBox<T extends HTMLElement>(initial = { w: 600, h: 320 }) {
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
 * S4 모음 만들기 (결정 0020 단순하고 꽉 찬 화면). 살구색 무대 하나가 주인공이다: 위쪽 줄에서 모음과 기준 목소리를
 * 고르고, 무대를 모음 지도가 채운다. 고른 모음의 범위는 흰 면에 보라 점선(S1의 목표 띠와 같은 모양), 다른 모음은 옅은 흰 면.
 * 2초 동안 모음을 이어서 내면 소리 나는 동안의 자리가 작은 점으로, 이번 소리가 큰 보라 점 '나'로 찍힌다.
 * 범위는 넓은 참고 영역이고, 결과는 맞다·틀리다가 아니라 입(벌림, 둥글게, 혀 앞뒤)에 대한 말로 한다.
 * Hz·F1·F2 숫자는 화면에 내지 않는다. 지도의 축은 말(입을 크게 벌림, 혀가 뒤로)로만 읽는다.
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
    <div className={css.body}>
      <section className={css.stage} data-kind="vowel" aria-labelledby="vw-h">
        <h2 id="vw-h" className="visually-hidden">모음 지도</h2>
        <div className={css.stageTop}>
          <div className={`${css.seg} ${v.vowels}`} role="radiogroup" aria-label="연습할 모음" onKeyDown={radioKeys}>
            {VOWELS.map((k, i) => (
              <button key={k} type="button" role="radio" aria-checked={k === target} tabIndex={rovingTab(k === target, i, true)}
                className={v.vowel} onClick={() => { setTarget(k); setPhase('idle'); }} disabled={busy}>
                {k}
              </button>
            ))}
          </div>
          <div className={`${css.seg} ${css.segFill}`} role="radiogroup" aria-label="기준 목소리" onKeyDown={radioKeys}>
            {(['auto', 'm', 'f'] as const).map((k, i) => (
              <button key={k} type="button" role="radio" aria-checked={setPick === k} tabIndex={rovingTab(setPick === k, i, true)} onClick={() => setSetPick(k)} disabled={busy}>
                {k === 'auto' ? '자동' : SET_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
        <Chart set={voiceSet} target={target} live={live} take={phase === 'hold' ? null : last} />
      </section>

      <div className={css.act}>
        <div className={css.btns}>
          {busy ? (
            <button type="button" className={css.line} onClick={stop}><Stop size={20} weight="fill" aria-hidden />멈추기</button>
          ) : (
            <button type="button" className={css.go} onClick={run} disabled={blocked || mic.state === 'asking'}>
              {last ? <ArrowClockwise size={22} weight="bold" aria-hidden /> : <Microphone size={22} weight="fill" aria-hidden />}
              {last ? '한 번 더' : `‘${target}’ 소리 내기`}
            </button>
          )}
        </div>
        <div className={css.say} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            {phase === 'none' ? (
              <motion.p key="none" className={css.result} initial={false}>
                <span className={css.resultIcon} aria-hidden><ArrowClockwise size={18} weight="bold" /></span>
                <span className={css.resultText}><b>모음 소리를 찾지 못했어요.</b><span>입에서 한 뼘쯤 떨어져 같은 모음을 길게 이어서 내 주세요.</span></span>
              </motion.p>
            ) : last && words && !busy ? (
              <motion.p key={last.id} className={css.result} data-ok={last.fb.inside || undefined}
                initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.26, ease: EASE_OUT }}>
                <span className={css.resultIcon} aria-hidden>{last.fb.inside ? <Check size={18} weight="bold" /> : <ArrowClockwise size={18} weight="bold" />}</span>
                <span className={css.resultText}>
                  <b>{words.head}</b>
                  {words.tips.map((t) => <span key={t}>{t}</span>)}
                  {last.auto && <span className={v.setLine}>({SET_LABEL[last.set]} 기준)</span>}
                </span>
              </motion.p>
            ) : (
              <motion.p key="hint" className={css.hint} initial={false}>
                {busy ? `‘${target}—’ 하고 2초 동안 이어서 소리 내요.` : <><b>{target}</b>{MOUTH[target]} 2초 동안 길게 내요.</>}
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

      {takes.length > 0 && (
        <section className={css.tries} aria-labelledby="vw-tries">
          <div className={css.triesHead}>
            <h2 id="vw-tries">이번 시도</h2>
            <span>화면을 나가면 지워져요</span>
          </div>
          <ol>
            {takes.map((t) => (
              <li key={t.id} data-ok={t.fb.inside || undefined}>
                <span className={css.tryMark} aria-label={t.fb.inside ? '범위 안' : '다시 해 보기'}>
                  {t.fb.inside ? <Check size={14} weight="bold" /> : <ArrowClockwise size={14} weight="bold" />}
                </span>
                <b>{t.target}</b>
                <span>{t.fb.inside ? '범위 안' : `‘${t.fb.near}’ 쪽`}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <details className={css.how}>
        <summary>처음이라면 이렇게 해요<CaretDown size={18} weight="bold" aria-hidden /></summary>
        <ol className={css.steps}>
          <li>위에서 모음을 골라요. 단추 옆 한 줄이 입 모양 요령이에요.</li>
          <li>단추를 누르고 그 모음을 <b>2초 동안</b> 길게 이어서 내요.</li>
          <li>작은 점들이 소리 나는 동안의 자리, 큰 보라 점 ‘나’가 이번 소리예요. 점선 범위 쪽으로 가 보세요.</li>
          <li>지도에서 아래로 갈수록 입을 더 벌린 소리, 오른쪽으로 갈수록 혀가 뒤로 간 소리예요.</li>
        </ol>
      </details>
    </div>
  );
}

function resultWords(t: Take): { head: string; tips: string[] } {
  if (t.fb.inside) return { head: `‘${t.target}’ 범위 안이에요.`, tips: ['같은 입 모양으로 한 번 더 내 보면 자리가 굳어요.'] };
  if (t.fb.near === t.target) return { head: `‘${t.target}’ 쪽이지만 범위 밖이에요.`, tips: t.fb.tips };
  return { head: `‘${t.fb.near}’에 더 가까웠어요.`, tips: t.fb.tips.length ? t.fb.tips : [MOUTH[t.target]] };
}

// 지도의 창(Bark): 두 기준 목소리의 범위(타원)가 모두 칸 안에 들어오게 잡는다.
// 예전 창(앞 3200~뒤 650, 220~1100)은 낮은 목소리 ㅗ의 오른쪽 끝과 높은 목소리 ㅏ의 아래 끝이 칸 밖으로 잘렸다.
const F1B = [bark(200), bark(1200)] as const;
const F2B = [bark(3500), bark(560)] as const; // 거꾸로: 혀가 앞(F2 높음)인 소리가 왼쪽
// 칸 안 여백(px): 위는 '입을 조금 벌림' 글자 자리
const PAD = { l: 10, r: 10, t: 34, b: 10 };
const clamp01 = (u: number) => Math.max(0, Math.min(1, u));

function Chart({ set, target, live, take }: { set: VoiceSet; target: Vowel; live: F12[]; take: Take | null }) {
  const [ref, { w, h }] = useBox<HTMLDivElement>();
  const pw = w - PAD.l - PAD.r, ph = h - PAD.t - PAD.b;
  // 칸 밖의 소리도 지도 가장자리에 붙여 그린다(점이 무대 밖으로 사라지지 않게)
  const X = (f2: number) => PAD.l + clamp01((bark(f2) - F2B[0]) / (F2B[1] - F2B[0])) * pw;
  const Y = (f1: number) => PAD.t + clamp01((bark(f1) - F1B[0]) / (F1B[1] - F1B[0])) * ph;
  const rx = (0.9 / 0.7 / Math.abs(F2B[1] - F2B[0])) * pw; // the F2 axis runs backwards
  const ry = (0.9 / (F1B[1] - F1B[0])) * ph;
  const big = w >= 600;
  const pts = take ? take.frames : live;
  const tgt = REF[set][target];
  const label = take
    ? `모음 지도. 이번 소리는 ${take.fb.inside ? `${target} 범위 안` : `${take.fb.near}에 가까움`}`
    : `모음 지도. ${target} 범위를 표시했어요`;
  const ticks2 = useMemo(() => [3000, 2000, 1500, 1000, 700], []);
  const ticks1 = useMemo(() => [300, 500, 700, 900], []);
  // 고른 모음을 맨 위에 그려 다른 타원에 가리지 않게 한다
  const order = [...VOWELS.filter((k) => k !== target), target];
  return (
    <div className={v.map}>
      <div ref={ref} className={css.field}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
          {ticks2.map((f) => <line key={f} x1={X(f)} x2={X(f)} y1={PAD.t} y2={h - PAD.b} className={v.grid} />)}
          {ticks1.map((f) => <line key={f} x1={PAD.l} x2={w - PAD.r} y1={Y(f)} y2={Y(f)} className={v.grid} />)}
          {order.map((k) => {
            const c = REF[set][k];
            return (
              <g key={k} className={v.region} data-on={k === target || undefined}>
                <ellipse cx={X(c.f2)} cy={Y(c.f1)} rx={rx} ry={ry} />
                <text x={X(c.f2)} y={Y(c.f1)} dominantBaseline="central" textAnchor="middle" style={{ fontSize: k === target ? (big ? 34 : 26) : (big ? 24 : 20) }}>{k}</text>
              </g>
            );
          })}
          {pts.map((p, i) => <circle key={i} cx={X(p.f2)} cy={Y(p.f1)} r={3.5} className={v.frame} />)}
          {take && (
            <g>
              {!take.fb.inside && <line x1={X(take.at.f2)} y1={Y(take.at.f1)} x2={X(tgt.f2)} y2={Y(tgt.f1)} className={v.toward} />}
              <circle cx={X(take.at.f2)} cy={Y(take.at.f1)} r={11} className={v.me} />
              <text x={X(take.at.f2) + 16} y={Y(take.at.f1) - 12} className={v.meLabel}>나</text>
            </g>
          )}
        </svg>
        <span className={v.axis} data-at="top" aria-hidden>↑ 입을 조금 벌림</span>
        <span className={v.axis} data-at="bottom" aria-hidden>↓ 입을 크게 벌림</span>
      </div>
      <div className={v.axisRow} aria-hidden>
        <span>← 혀가 앞으로</span>
        <span>혀가 뒤로 →</span>
      </div>
    </div>
  );
}
