import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowClockwise, Check, Microphone, MicrophoneSlash, CaretRight } from '@phosphor-icons/react';
import { SPEAK_UNITS, type SpeakUnit } from '../../data/curriculum';
import { SENTENCE_UNIT } from '../../data/speakSentences';
import { useMic, type MicState } from '../../components/practice/useMic';
import { LevelMeter, PitchPlot, MODELS, TARGET, endMovement, zoneOf, type Contour, type LevelZone } from '../../components/practice/Voice';
import { SubHead } from '../../components/practice/SubHead';
import { MouthPhoto } from '../../components/practice/MouthPhoto';
import sub from '../../components/practice/sub.module.css';
import page from '../../components/practice/page.module.css';
import css from './Speak.module.css';

// S5 '문장 읽기' (참고 점수, decision 0008). data/curriculum.ts is owned elsewhere and still lists S5 as '낱말·문장',
// not ready; this screen overlays the unit until that file is updated (see the decision's follow-ups).
// S3 '길이와 박자' and S4 '모음 만들기' are built here too (speak/RhythmInstrument, speak/VowelInstrument); the same
// overlay opens them until curriculum.ts says ready.
const UNITS: SpeakUnit[] = SPEAK_UNITS.map((s) => (s.id === SENTENCE_UNIT.id ? { ...s, ...SENTENCE_UNIT, ready: true } : s.id === 'S3' || s.id === 'S4' ? { ...s, ready: true } : s));
const SentenceInstrument = lazy(async () => ({ default: (await import('../../speak/SentenceInstrument')).SentenceInstrument }));
const RhythmInstrument = lazy(async () => ({ default: (await import('../../speak/RhythmInstrument')).RhythmInstrument }));
const VowelInstrument = lazy(async () => ({ default: (await import('../../speak/VowelInstrument')).VowelInstrument }));

const HIST = 90; // ~6 s at one sample every 66 ms
const SILENCE_END = 0.45;
const MAX_UTT = 1.6;
const ZONE_TEXT: Record<LevelZone, string> = {
  quiet: '말하면 막대가 움직여요',
  soft: '조금 더 크게',
  good: '좋은 크기예요',
  loud: '조금 작게',
};

type Attempt = { id: number; model: 'q' | 's'; move: number | null; ok: boolean; contour: Contour };

function judge(model: 'q' | 's', move: number | null) {
  if (move === null) return false;
  return model === 'q' ? move >= 2 : move <= -1.5;
}

function fmtSt(v: number) {
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
}

/** Live voice instrument: loudness ruler + pitch contour. Frames are read and dropped; nothing is recorded. */
function useVoice(state: MicState, read: () => { db: number; hz: number | null; clarity: number } | null) {
  const [db, setDb] = useState<number | null>(null);
  const [peak, setPeak] = useState<number | null>(null);
  const [hist, setHist] = useState<number[]>([]);
  const [contour, setContour] = useState<Contour>([]);
  const [inUtt, setInUtt] = useState(false);
  const [done, setDone] = useState<Contour | null>(null);
  const [voicedStats, setVoicedStats] = useState({ voiced: 0, good: 0 });
  const raf = useRef(0);
  const s = useRef({ last: 0, sample: 0, peak: -90, peakAt: 0, smooth: -90, utt: null as null | { t0: number; base: number[]; baseHz: number; pts: Contour; lastVoiced: number } });

  useEffect(() => {
    if (state !== 'live') { setDb(null); return; }
    const loop = (now: number) => {
      raf.current = requestAnimationFrame(loop);
      const fr = read();
      if (!fr) return;
      const st = s.current;
      const sec = now / 1000;
      st.smooth = fr.db > st.smooth ? fr.db : st.smooth * 0.82 + fr.db * 0.18;
      if (st.smooth > st.peak || sec - st.peakAt > 1.4) { st.peak = st.smooth; st.peakAt = sec; }

      // utterance tracking for pitch
      const voiced = fr.hz !== null && fr.clarity > 0.82 && fr.db > -48;
      let u = st.utt;
      if (voiced && !u) {
        u = st.utt = { t0: sec, base: [], baseHz: 0, pts: [], lastVoiced: sec };
        setInUtt(true);
        setDone(null);
      }
      if (u) {
        const t = sec - u.t0;
        if (voiced && fr.hz) {
          if (u.base.length < 3) { u.base.push(fr.hz); u.baseHz = [...u.base].sort((a, b) => a - b)[Math.floor(u.base.length / 2)]; }
          const stv = 12 * Math.log2(fr.hz / u.baseHz);
          if (Math.abs(stv) < 14) u.pts.push({ t, st: stv });
          u.lastVoiced = sec;
        }
        if (sec - u.lastVoiced > SILENCE_END || t > MAX_UTT) {
          const pts = u.pts;
          st.utt = null;
          setInUtt(false);
          if (pts.length >= 6) setDone(pts);
        }
      }

      if (now - st.last < 33) return; // ~30 fps paint
      st.last = now;
      setDb(st.smooth);
      setPeak(st.peak > -60 ? st.peak : null);
      if (u) setContour([...u.pts]);
      if (now - st.sample > 66) {
        st.sample = now;
        setHist((h) => [...h.slice(-(HIST - 1)), st.smooth]);
        if (st.smooth > -50) setVoicedStats((v) => ({ voiced: v.voiced + 1, good: v.good + (zoneOf(st.smooth) === 'good' ? 1 : 0) }));
      }
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [state, read]);

  const reset = useCallback(() => { setHist([]); setVoicedStats({ voiced: 0, good: 0 }); setContour([]); setDone(null); }, []);
  return { db, peak, hist, contour, inUtt, done, voicedStats, reset };
}

function MicBar({ state, start, stop }: { state: MicState; start: () => void; stop: () => void }) {
  const reduce = useCalm();
  const live = state === 'live';
  return (
    <div className={css.micBar} data-state={state}>
      <span className={css.micDot} aria-hidden />
      <span className={css.micText} role="status">
        {state === 'idle' && '마이크가 꺼져 있어요'}
        {state === 'asking' && '마이크를 써도 되는지 묻고 있어요'}
        {live && '듣고 있어요. 녹음은 저장하지 않아요'}
        {state === 'denied' && '마이크를 쓸 수 없어요'}
        {state === 'unsupported' && '이 브라우저는 마이크를 지원하지 않아요'}
        {state === 'error' && '마이크를 찾지 못했어요'}
      </span>
      {state !== 'unsupported' && (
        <motion.button
          type="button" className={live ? page.secondary : page.primary} onClick={live ? stop : start} disabled={state === 'asking'}
          whileTap={reduce ? undefined : { scale: 0.97 }} transition={{ type: 'spring', stiffness: 520, damping: 38 }}
        >
          {live ? <MicrophoneSlash size={20} weight="bold" aria-hidden /> : <Microphone size={20} weight="fill" aria-hidden />}
          {live ? '마이크 끄기' : state === 'denied' || state === 'error' ? '다시 시도' : '마이크 켜기'}
        </motion.button>
      )}
    </div>
  );
}

function Blocked({ state }: { state: MicState }) {
  if (state === 'denied') {
    return <p className={`${css.blocked} sq`}>주소창 왼쪽 자물쇠 모양을 눌러 <b>마이크 허용</b>으로 바꾼 뒤 다시 시도해 주세요. 말하기 연습을 건너뛰어도 듣기 연습은 그대로 할 수 있어요.</p>;
  }
  if (state === 'unsupported') {
    return <p className={`${css.blocked} sq`}>지금 브라우저에서는 마이크를 쓸 수 없어요. 최신 크롬, 사파리, 엣지에서 열어 주세요.</p>;
  }
  if (state === 'error') {
    return <p className={`${css.blocked} sq`}>연결된 마이크가 없거나 다른 앱이 쓰고 있어요. 이어폰 마이크를 꽂거나 다른 앱을 닫고 다시 시도해 주세요.</p>;
  }
  return null;
}

function Result({ a }: { a: Attempt }) {
  const reduce = useCalm();
  const m = MODELS[a.model];
  const dir = a.move === null ? '' : a.move >= 1 ? '올라갔어요' : a.move <= -1 ? '내려갔어요' : '거의 평평했어요';
  const want = a.model === 'q' ? '올리기' : '내리기';
  return (
    <motion.div
      key={a.id}
      className={css.result} data-ok={a.ok || undefined} role="status"
      initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className={css.resultIcon} aria-hidden>{a.ok ? <Check size={18} weight="bold" /> : <ArrowClockwise size={18} weight="bold" />}</span>
      <span className={css.resultText}>
        <b>{a.ok ? `${m.word} 끝이 ${dir}` : `끝이 ${dir}. 한 번 더 ${want}`}</b>
        <small>끝부분 높낮이 <span className="mono">{a.move === null ? '—' : `${fmtSt(a.move)} 반음`}</span>, 본보기 {a.model === 'q' ? '+2 반음 이상' : '−1.5 반음 이하'}</small>
      </span>
    </motion.div>
  );
}

function Instrument({ u }: { u: SpeakUnit }) {
  const mic = useMic();
  const v = useVoice(mic.state, mic.read);
  const [model, setModel] = useState<'q' | 's'>('q');
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const seq = useRef(0);
  const live = mic.state === 'live';
  const pitchFirst = u.id === 'S2';

  useEffect(() => {
    if (!v.done) return;
    const move = endMovement(v.done);
    seq.current += 1;
    setAttempts((xs) => [{ id: seq.current, model, move, ok: judge(model, move), contour: v.done! }, ...xs].slice(0, 6));
  }, [v.done]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = v.inUtt ? v.contour : v.done ?? attempts[0]?.contour ?? [];
  const lastForModel = attempts.find((a) => a.model === model);
  const zone = zoneOf(v.db);
  const share = v.voicedStats.voiced ? Math.round((v.voicedStats.good / v.voicedStats.voiced) * 100) : null;

  const pitch = (
    <section className={css.panel} aria-labelledby="pitch-h">
      <div className={css.panelHead}>
        <h2 id="pitch-h">높낮이</h2>
        <div className={page.seg} role="radiogroup" aria-label="본보기">
          {(['q', 's'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={model === k} onClick={() => setModel(k)}>
              {MODELS[k].word} <span className={css.segSub}>{MODELS[k].label}</span>
            </button>
          ))}
        </div>
      </div>
      <PitchPlot model={model} mine={shown} ghost={model === 'q' ? 's' : 'q'} live={v.inUtt} />
      <div className={css.legend} aria-hidden>
        <span><i data-k="model" />본보기 {MODELS[model].word}</span>
        <span><i data-k="mine" />내 목소리</span>
        <span><i data-k="ghost" />{MODELS[model === 'q' ? 's' : 'q'].word}</span>
      </div>
      <div className={css.resultSlot} aria-live="polite">
        <AnimatePresence mode="wait">
          {lastForModel && !v.inUtt ? <Result a={lastForModel} /> : (
            <motion.p key="hint" className={css.hint} initial={false}>
              {v.inUtt ? '듣고 있어요…' : live ? `“${MODELS[model].word}” 하고 한 번 말해 보세요. 말이 끝나면 바로 그려져요.` : '마이크를 켜면 내 높낮이가 본보기 위에 그려져요.'}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </section>
  );

  const level = (
    <section className={css.panel} aria-labelledby="level-h">
      <div className={css.panelHead}>
        <h2 id="level-h">크기</h2>
        <span className={css.levelNow} data-zone={live ? zone : undefined}>
          {live ? ZONE_TEXT[zone] : '—'}
          {live && v.db !== null && v.db > -60 && <span className="mono">{Math.round(v.db)} dB</span>}
        </span>
      </div>
      <LevelMeter db={live ? v.db : null} peak={live ? v.peak : null} history={v.hist} />
      <dl className={css.levelStats}>
        <div><dt>목표 띠 (dB)</dt><dd className="mono">{TARGET[0]}~{TARGET[1]}</dd></div>
        <div><dt>목표 안에 있던 비율</dt><dd className="mono">{share === null ? '—' : `${share}%`}</dd></div>
        <div><dt>최근</dt><dd className="mono">{v.hist.length ? `${(v.hist.length * 0.066).toFixed(1)}초` : '—'}</dd></div>
      </dl>
    </section>
  );

  return (
    <div className={css.grid}>
      <div className={css.instrument}>
        <MicBar state={mic.state} start={mic.start} stop={mic.stop} />
        <Blocked state={mic.state} />
        {pitchFirst ? <>{pitch}{level}</> : <>{level}{pitch}</>}
      </div>
      <aside className={css.side}>
        <section className={page.block} aria-labelledby="how-h">
          <h2 id="how-h" className={css.sideH}>이렇게 해요</h2>
          <ol className={css.steps}>
            {pitchFirst ? (
              <>
                <li><span>위에서 <b>네?</b> 또는 <b>네.</b>를 골라요.</span></li>
                <li><span>평소 목소리로 한 번 말해요.</span></li>
                <li><span>굵은 선이 내 높낮이예요. 끝이 본보기 띠 쪽으로 가면 돼요.</span></li>
              </>
            ) : (
              <>
                <li><span>입에서 한 뼘쯤 떨어져 말해요.</span></li>
                <li><span>막대가 빗금 친 목표 띠 안에 머물게 해요.</span></li>
                <li><span>아래 줄은 지난 6초예요. 점선 사이 막대가 많을수록 좋아요.</span></li>
              </>
            )}
          </ol>
        </section>
        <section className={page.block} aria-labelledby="tries-h">
          <div className={page.blockHead}>
            <h2 id="tries-h" className={css.sideH}>이번 시도</h2>
            <span className={page.meta}>화면을 나가면 지워져요</span>
          </div>
          {attempts.length === 0 ? <p className={page.note}>아직 없어요.</p> : (
            <ol className={css.tries}>
              {attempts.map((a) => (
                <li key={a.id} data-ok={a.ok || undefined}>
                  <span className={css.tryWord}>{MODELS[a.model].word}</span>
                  <span className={`${css.tryMove} mono`}>{a.move === null ? '—' : `${fmtSt(a.move)}`}<small>반음</small></span>
                  <span className={css.tryMark} aria-label={a.ok ? '본보기와 같은 방향' : '다시 해 보기'}>{a.ok ? <Check size={14} weight="bold" /> : '↺'}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <p className={`${page.note} ${css.honest}`}>
          <b>참고용이에요.</b> 크기는 이 기기 마이크 기준(dBFS)이라 기기마다 달라요. 높낮이는 말의 첫 부분을 0으로 놓고 반음 단위로 비교해요. 발음 점수나 평가가 아니에요.
        </p>
      </aside>
    </div>
  );
}

/** Preview of each unit's feedback instrument (drawn, not decoration: it is the actual display type the unit shows). */
function FeedbackGlyph({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 56 28" width="56" height="28" className={css.glyph} aria-hidden>
      {id === 'S1' && (<>
        <rect x="1" y="9" width="54" height="10" rx="3" className={css.gTrack} />
        <rect x="30" y="9" width="15" height="10" className={css.gBand} />
        <rect x="1" y="11.5" width="38" height="5" rx="2" className={css.gInk} />
      </>)}
      {id === 'S2' && (<>
        <path d="M2 18 C14 19 20 19 28 15 S44 6 54 4" className={css.gModel} />
        <path d="M2 18 C14 18.5 22 18 30 13.5 S44 7 50 5.5" className={css.gLine} />
      </>)}
      {id === 'S3' && [4, 14, 30, 38].map((x, i) => <rect key={x} x={x} y="10" width={[8, 14, 6, 14][i]} height="8" rx="2" className={css.gOff} />)}
      {id === 'S4' && (<>
        <path d="M6 4 L50 4 L28 25 Z" className={css.gTri} />
        <circle cx="20" cy="9" r="2.6" className={css.gOffDot} /><circle cx="38" cy="12" r="2.6" className={css.gOffDot} />
      </>)}
      {id === 'S5' && (<>
        {[3, 9, 15, 21, 27, 33, 39, 45, 51].map((x, i) => <rect key={x} x={x} y={27 - [5, 8, 4, 9, 7, 3, 8, 6, 4][i]} width="3" height={[5, 8, 4, 9, 7, 3, 8, 6, 4][i]} rx="1" className={css.gBar} />)}
        <path d="M2 11 C10 8 16 7 24 10 S38 15 46 9 S52 6 54 7" className={css.gLine} />
      </>)}
    </svg>
  );
}

function UnitList({ current }: { current?: string }) {
  return (
    <ol className={css.units} aria-label="말하기 단원">
      {UNITS.map((s) => {
        const body = (
          <>
            {/* the instrument this unit shows, drawn small: what you will see while you speak */}
            <span className={css.unitArt}><FeedbackGlyph id={s.id} /></span>
            <span className={css.unitText}>
              <b>{s.title}</b>
              <small>{s.what}</small>
              <small className={css.unitFb}>{s.feedback}</small>
            </span>
            <span className={css.unitEnd}>{s.ready ? <CaretRight size={16} weight="bold" aria-hidden className={sub.chev} /> : <span className={css.soon}>준비 중</span>}</span>
          </>
        );
        return (
          <li key={s.id}>
            {s.ready
              ? <Link to={`/practice/speak/${s.id}`} className={css.unit} aria-current={current === s.id ? 'page' : undefined} viewTransition>{body}</Link>
              : <div className={css.unit} data-off>{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}

export function Speak() {
  const { unit } = useParams();
  const reduce = useCalm();
  const u = UNITS.find((s) => s.id === unit && s.ready);
  if (!u) {
    return (
      <div className={sub.page}>
        <div className={`${sub.inner} ${css.indexInner}`}>
          <SubHead back={{ to: '/practice', label: '연습' }} title="말하기" lead="내 목소리의 크기와 높낮이를 눈으로 보며 연습해요. 녹음은 저장하지 않아요." tag="참고용이에요" />
          <motion.div className={css.indexWrap} {...enter(1, reduce)}>
            <UnitList />
            <Link to="/practice/speak/mirror" className={css.mirrorRow} viewTransition>
              <MouthPhoto jamo="ㅏ" size="sm" chip={false} className={css.mirrorPic} />
              <span className={css.unitText}>
                <b>입모양 거울</b>
                <small>카메라로 내 입을 보며 입 벌림을 재요.</small>
              </span>
              <CaretRight size={16} weight="bold" aria-hidden className={sub.chev} />
            </Link>
            <p className={sub.note}>모든 단원이 참고용이에요. 문장 읽기의 <b>참고 점수</b>는 앱이 문장을 얼마나 알아들었는지 보여 주는 참고값이고, 발음이나 청력을 판정하지 않아요.</p>
          </motion.div>
        </div>
      </div>
    );
  }

  const ready = UNITS.filter((s) => s.ready);
  const next = ready.length > 1 ? ready[(ready.indexOf(u) + 1) % ready.length] : null;
  return (
    <div className={sub.page}>
      <div className={sub.inner}>
      <SubHead back={{ to: '/practice/speak', label: '말하기' }} title={u.title} lead={u.what} tag="참고용이에요" />
      <motion.div {...enter(1, reduce)}>
        {u.id === SENTENCE_UNIT.id || u.id === 'S3' || u.id === 'S4' ? (
          <Suspense fallback={<div className={css.loading} aria-busy="true" />}>
            {u.id === 'S3' ? <RhythmInstrument /> : u.id === 'S4' ? <VowelInstrument /> : <SentenceInstrument />}
          </Suspense>
        ) : <Instrument key={u.id} u={u} />}
      </motion.div>
      {next && (
        <nav className={sub.pager} aria-label="다른 단원">
          <Link to={`/practice/speak/${next.id}`} viewTransition>
            다음 단원: {next.title}<CaretRight size={16} weight="bold" aria-hidden />
          </Link>
        </nav>
      )}
      </div>
    </div>
  );
}
