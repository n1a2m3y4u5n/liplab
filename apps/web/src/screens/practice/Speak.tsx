import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowClockwise, Check, LockSimple, Microphone, MicrophoneSlash, CaretRight } from '@phosphor-icons/react';
import { SPEAK_UNITS, type SpeakUnit } from '../../data/curriculum';
import { SENTENCE_UNIT } from '../../data/speakSentences';
import { useMic, type MicState } from '../../components/practice/useMic';
import { markOpened } from '../../state/opened';
import { LevelMeter, PitchPlot, MODELS, endMovement, zoneOf, type Contour, type LevelZone } from '../../components/practice/Voice';
import { SubHead } from '../../components/practice/SubHead';
import { SPEAK } from '../../learn/core';
import sub from '../../components/practice/sub.module.css';
import css from './Speak.module.css';

/**
 * 말하기 (결정 0017 세부 화면 틀). 목록은 줄마다 제목과 한 줄, 그림은 같은 칸에 같은 보라 선.
 * 단원 화면은 할 일 하나: S1은 크기만(작게 / 알맞게 / 크게 세 칸), S2는 높낮이만. dB·dBFS·반음·음절/초 같은 단위는
 * 화면에 내지 않고 결과 문장으로 말한다. '참고 점수'라는 말은 문장 읽기 결과 옆에서 한 번만 쓴다.
 */

// One line for the list (fits a phone row) and one lead for the unit page. data/curriculum.ts is owned elsewhere and
// still lists S3 to S5 as not ready with the older wording; this screen overlays the units (decision 0008 follow-ups).
const LINE: Record<string, string> = {
  S1: '알맞은 크기로 말해요',
  S2: '질문은 올리고, 대답은 내려요',
  S3: '박자에 맞춰 음절을 말해요',
  S4: '여섯 모음을 입으로 만들어요',
  S5: '문장을 읽고 그래프로 봐요',
};
const LEAD: Record<string, string> = {
  S1: '내 목소리가 작게, 알맞게, 크게 중 어디에 있는지 보며 말해요.',
  S2: '질문 ‘네?’는 끝을 올리고, 대답 ‘네.’는 끝을 내려요.',
  S3: '박자에 맞춰 음절을 하나씩 또박또박 말해요.',
  S4: 'ㅏ, ㅣ, ㅜ, ㅗ, ㅓ, ㅡ를 입 벌림과 혀 위치로 만들어요.',
  S5: '짧은 문장을 소리 내어 읽고, 높낮이와 크기 그래프를 봐요.',
};
const UNITS: SpeakUnit[] = SPEAK_UNITS.map((s) => {
  const u = s.id === SENTENCE_UNIT.id ? { ...s, ...SENTENCE_UNIT, ready: true } : s.id === 'S3' || s.id === 'S4' ? { ...s, ready: true } : s;
  return { ...u, what: LEAD[s.id] ?? u.what };
});
const SentenceInstrument = lazy(async () => ({ default: (await import('../../speak/SentenceInstrument')).SentenceInstrument }));
const RhythmInstrument = lazy(async () => ({ default: (await import('../../speak/RhythmInstrument')).RhythmInstrument }));
const VowelInstrument = lazy(async () => ({ default: (await import('../../speak/VowelInstrument')).VowelInstrument }));

const HIST = 90; // ~6 s at one sample every 66 ms
const SILENCE_END = 0.45;
const MAX_UTT = 1.6;
const ZONE_TEXT: Record<LevelZone, string> = {
  quiet: '말하면 칸에 불이 들어와요',
  soft: '조금 더 크게',
  good: '좋은 크기예요',
  loud: '조금 작게',
};

type Attempt = { id: number; model: 'q' | 's'; move: number | null; ok: boolean; contour: Contour };
type Tally = { voiced: number; soft: number; good: number; loud: number };
const NO_TALLY: Tally = { voiced: 0, soft: 0, good: 0, loud: 0 };

function judge(model: 'q' | 's', move: number | null) {
  if (move === null) return false;
  return model === 'q' ? move >= 2 : move <= -1.5;
}

/** the end of the word, in words (the semitone value stays inside) */
const dirOf = (move: number | null) => (move === null ? null : move >= 1 ? '올라갔어요' : move <= -1 ? '내려갔어요' : '거의 평평했어요');

/** Live voice instrument: loudness + pitch contour. Frames are read and dropped; nothing is recorded. */
function useVoice(state: MicState, read: () => { db: number; hz: number | null; clarity: number } | null) {
  const [db, setDb] = useState<number | null>(null);
  const [hist, setHist] = useState<number[]>([]);
  const [contour, setContour] = useState<Contour>([]);
  const [inUtt, setInUtt] = useState(false);
  const [done, setDone] = useState<Contour | null>(null);
  const [tally, setTally] = useState<Tally>(NO_TALLY);
  const raf = useRef(0);
  const s = useRef({ last: 0, sample: 0, smooth: -90, utt: null as null | { t0: number; base: number[]; baseHz: number; pts: Contour; lastVoiced: number } });

  useEffect(() => {
    if (state !== 'live') { setDb(null); return; }
    const loop = (now: number) => {
      raf.current = requestAnimationFrame(loop);
      const fr = read();
      if (!fr) return;
      const st = s.current;
      const sec = now / 1000;
      st.smooth = fr.db > st.smooth ? fr.db : st.smooth * 0.82 + fr.db * 0.18;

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
      if (u) setContour([...u.pts]);
      if (now - st.sample > 66) {
        st.sample = now;
        setHist((h) => [...h.slice(-(HIST - 1)), st.smooth]);
        const z = zoneOf(st.smooth);
        if (z !== 'quiet') setTally((v) => ({ ...v, voiced: v.voiced + 1, [z]: v[z] + 1 }));
      }
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [state, read]);

  const reset = useCallback(() => { setHist([]); setTally(NO_TALLY); setContour([]); setDone(null); }, []);
  return { db, hist, contour, inUtt, done, tally, reset };
}

/** 마이크 켜기 (the screen's one button) and what the mic is doing, in one line */
function MicBar({ state, start, stop }: { state: MicState; start: () => void; stop: () => void }) {
  const live = state === 'live';
  return (
    <div className={css.micBar} data-state={state}>
      {state !== 'unsupported' && (live ? (
        <button type="button" className={sub.quietBtn} onClick={stop}>
          <MicrophoneSlash size={18} weight="bold" aria-hidden />마이크 끄기
        </button>
      ) : (
        <button type="button" className={`${sub.cta} ${css.micBtn}`} onClick={start} disabled={state === 'asking'}>
          <Microphone size={20} weight="fill" aria-hidden />
          {state === 'denied' || state === 'error' ? '다시 시도' : '마이크 켜기'}
        </button>
      ))}
      <span className={css.micText} role="status">
        <span className={css.micDot} aria-hidden />
        {state === 'idle' && '마이크가 꺼져 있어요'}
        {state === 'asking' && '마이크를 써도 되는지 묻고 있어요'}
        {live && '듣고 있어요. 녹음은 저장하지 않아요'}
        {state === 'denied' && '마이크를 쓸 수 없어요'}
        {state === 'unsupported' && '이 브라우저는 마이크를 지원하지 않아요'}
        {state === 'error' && '마이크를 찾지 못했어요'}
      </span>
    </div>
  );
}

function Blocked({ state }: { state: MicState }) {
  if (state === 'denied') {
    return <p className={css.blocked}>주소창 왼쪽 자물쇠 모양을 눌러 <b>마이크 허용</b>으로 바꾼 뒤 다시 시도해 주세요. 말하기 연습을 건너뛰어도 듣기 연습은 그대로 할 수 있어요.</p>;
  }
  if (state === 'unsupported') {
    return <p className={css.blocked}>지금 브라우저에서는 마이크를 쓸 수 없어요. 최신 크롬, 사파리, 엣지에서 열어 주세요.</p>;
  }
  if (state === 'error') {
    return <p className={css.blocked}>연결된 마이크가 없거나 다른 앱이 쓰고 있어요. 이어폰 마이크를 꽂거나 다른 앱을 닫고 다시 시도해 주세요.</p>;
  }
  return null;
}

/** one result: a mark, a sentence, and what to do next */
function ResultLine({ id, ok, head, next }: { id: string | number; ok: boolean; head: string; next: string }) {
  const reduce = useCalm();
  return (
    <motion.div
      key={id} className={css.result} data-ok={ok || undefined} role="status"
      initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className={css.resultIcon} aria-hidden>{ok ? <Check size={18} weight="bold" /> : <ArrowClockwise size={18} weight="bold" />}</span>
      <span className={css.resultText}><b>{head}</b><small>{next}</small></span>
    </motion.div>
  );
}

/** S1: what the last few seconds were, as a sentence (no percentages) */
function levelVerdict(t: Tally): { ok: boolean; head: string; next: string } | null {
  if (t.voiced < 15) return null; // about a second of voice
  const good = t.good / t.voiced;
  if (good >= 0.7) return { ok: true, head: '대부분 알맞은 크기로 말했어요', next: '지금 크기를 기억해 두세요.' };
  const quiet = t.soft >= t.loud;
  if (good >= 0.4) return { ok: false, head: `절반쯤 알맞았어요. ${quiet ? '작아질' : '커질'} 때가 있었어요`, next: quiet ? '말끝까지 같은 크기로 이어 가 보세요.' : '처음 소리를 조금 부드럽게 내 보세요.' };
  return { ok: false, head: quiet ? '작게 말한 때가 많았어요' : '크게 말한 때가 많았어요', next: quiet ? '조금 더 크게 말해 보세요.' : '조금 작게 말해 보세요.' };
}

/** S1 목소리 크기: the three cells only. */
function LevelInstrument() {
  const mic = useMic();
  const v = useVoice(mic.state, mic.read);
  const live = mic.state === 'live';
  const zone = zoneOf(v.db);
  const verdict = levelVerdict(v.tally);
  return (
    <div className={sub.stack}>
      <div className={css.top}>
        <MicBar state={mic.state} start={mic.start} stop={mic.stop} />
        <Blocked state={mic.state} />
      </div>
      <section className={sub.section} aria-labelledby="level-h">
        <div className={sub.secHead}>
          <h2 id="level-h">지금 내 목소리</h2>
          {live && <span className={css.now} data-zone={zone}>{ZONE_TEXT[zone]}</span>}
        </div>
        <LevelMeter db={live ? v.db : null} history={v.hist} />
        <div className={css.resultSlot} aria-live="polite">
          <AnimatePresence mode="wait">
            {verdict ? <ResultLine id={verdict.head} {...verdict} /> : (
              <motion.p key="hint" className={css.hint} initial={false}>
                {live ? '평소처럼 몇 초 말해 보세요. 말한 크기를 여기에 정리해 드려요.' : '마이크를 켜면 내 목소리가 세 칸 중 한 곳에 불을 켜요. 그 아래에 지난 6초가 막대로 쌓여요.'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        {verdict && (
          <button type="button" className={`${sub.quietBtn} ${css.again}`} onClick={v.reset}>
            <ArrowClockwise size={16} weight="bold" aria-hidden />처음부터 다시 보기
          </button>
        )}
      </section>
    </div>
  );
}

/** S2 높낮이: the model curve and my line, nothing else. */
function PitchInstrument() {
  const mic = useMic();
  const v = useVoice(mic.state, mic.read);
  const [model, setModel] = useState<'q' | 's'>('q');
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const seq = useRef(0);
  const live = mic.state === 'live';

  useEffect(() => {
    if (!v.done) return;
    const move = endMovement(v.done);
    seq.current += 1;
    setAttempts((xs) => [{ id: seq.current, model, move, ok: judge(model, move), contour: v.done! }, ...xs].slice(0, 6));
  }, [v.done]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = v.inUtt ? v.contour : v.done ?? attempts[0]?.contour ?? [];
  const last = attempts.find((a) => a.model === model);
  const ghost = model === 'q' ? 's' : 'q';
  const verdict = (a: Attempt) => {
    const dir = dirOf(a.move);
    const want = a.model === 'q' ? '올려' : '내려';
    if (dir === null) return { ok: false, head: '끝을 알아보지 못했어요', next: '조금 더 또렷하게 한 번 더 말해 보세요.' };
    return a.ok
      ? { ok: true, head: `${MODELS[a.model].word} 끝이 ${dir}`, next: `본보기처럼 끝을 ${want} 말했어요.` }
      : { ok: false, head: `끝이 ${dir}`, next: `한 번 더, 끝을 조금 더 ${want} 보세요.` };
  };

  return (
    <div className={sub.stack}>
      <div className={css.top}>
        <MicBar state={mic.state} start={mic.start} stop={mic.stop} />
        <Blocked state={mic.state} />
      </div>
      <section className={sub.section} aria-labelledby="pitch-h">
        <div className={sub.secHead}>
          <h2 id="pitch-h">본보기와 내 높낮이</h2>
          <div className={css.seg} role="radiogroup" aria-label="본보기">
            {(['q', 's'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={model === k} onClick={() => setModel(k)}>
                {MODELS[k].word} <span className={css.segSub}>{MODELS[k].label}</span>
              </button>
            ))}
          </div>
        </div>
        <PitchPlot model={model} mine={shown} ghost={ghost} live={v.inUtt} />
        <div className={css.legend} aria-hidden>
          <span><i data-k="model" />본보기 {MODELS[model].word}</span>
          <span><i data-k="mine" />내 목소리</span>
          <span><i data-k="ghost" />{MODELS[ghost].word}</span>
        </div>
        <div className={css.resultSlot} aria-live="polite">
          <AnimatePresence mode="wait">
            {last && !v.inUtt ? <ResultLine id={last.id} {...verdict(last)} /> : (
              <motion.p key="hint" className={css.hint} initial={false}>
                {v.inUtt ? '듣고 있어요…' : live ? `“${MODELS[model].word}” 하고 한 번 말해 보세요. 말이 끝나면 바로 그려져요.` : '마이크를 켜면 내 높낮이가 본보기 위에 그려져요.'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </section>
      {attempts.length > 0 && (
        <section className={sub.section} aria-labelledby="tries-h">
          <div className={sub.secHead}>
            <h2 id="tries-h">이번 시도</h2>
            <span>화면을 나가면 지워져요</span>
          </div>
          <ol className={css.tries}>
            {attempts.map((a) => (
              <li key={a.id} data-ok={a.ok || undefined}>
                <span className={css.tryWord}>{MODELS[a.model].word}</span>
                <span className={css.tryMove}>{dirOf(a.move) ?? '알아보지 못했어요'}</span>
                <span className={css.tryMark} aria-label={a.ok ? '본보기와 같은 방향' : '다시 해 보기'}>{a.ok ? <Check size={14} weight="bold" /> : <ArrowClockwise size={14} weight="bold" />}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/**
 * Each unit's instrument drawn small, all in one style: the same tile, one solid purple line of the same weight.
 * It is the display the unit shows (three cells, a rising line, beats, the vowel triangle, a sentence's line).
 */
function FeedbackGlyph({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 56 32" className={css.glyph} aria-hidden>
      {id === 'S1' && (<>
        <rect x="2" y="9" width="15" height="14" rx="4" className={css.gLine} />
        <rect x="20.5" y="9" width="15" height="14" rx="4" className={css.gFill} />
        <rect x="39" y="9" width="15" height="14" rx="4" className={css.gLine} />
      </>)}
      {id === 'S2' && <path d="M3 22 C14 23 21 23 29 18 S44 8 53 6" className={css.gLine} />}
      {id === 'S3' && [[3, 8], [15, 5], [24, 12], [40, 6], [50, 4]].map(([x, w]) => <rect key={x} x={x} y="12" width={w} height="8" rx="3" className={css.gFill} />)}
      {id === 'S4' && (<>
        <path d="M7 6 L49 6 L28 27 Z" className={css.gLine} />
        <circle cx="21" cy="11" r="3" className={css.gFill} />
      </>)}
      {id === 'S5' && <path d="M3 18 C9 12 14 11 20 15 S30 22 36 15 S46 8 53 12" className={css.gLine} />}
      {id === 'mirror' && (<>
        <path d="M12 9 V5 H17 M39 5 H44 V9 M44 23 V27 H39 M17 27 H12 V23" className={css.gLine} />
        <path d="M19 16 C23 12.5 33 12.5 37 16 C33 20.5 23 20.5 19 16 Z" className={css.gFill} />
      </>)}
    </svg>
  );
}

const MIRROR = { id: 'mirror', title: '입모양 거울', what: '카메라로 내 입을 보며 따라 해요', ready: true };

/** 한 묶음의 단원 줄: 그 단원이 보여 주는 화면을 작게 그린 칸 + 이름 + 한 줄 */
function UnitList({ ids, label }: { ids: string[]; label: string }) {
  const units = ids.map((id) => (id === 'mirror' ? MIRROR : UNITS.find((s) => s.id === id))).filter((s): s is NonNullable<typeof s> => !!s);
  return (
    <ol className={sub.list} aria-label={label}>
      {units.map((s) => {
        const body = (
          <>
            <span className={css.tile}><FeedbackGlyph id={s.id} /></span>
            <span className={sub.rowText}>
              <b>{s.title}</b>
              <small>{(LINE as Record<string, string>)[s.id] ?? s.what}</small>
            </span>
            {s.ready ? <CaretRight size={16} weight="bold" aria-hidden className={sub.chev} /> : <span className={css.soon}>준비 중</span>}
          </>
        );
        return (
          <li key={s.id}>
            {s.ready
              ? <Link to={`/practice/speak/${s.id}`} className={`${sub.row} ${css.unitRow}`} viewTransition>{body}</Link>
              : <div className={`${sub.row} ${css.unitRow}`} data-off>{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}

const FOOT: Record<string, string> = {
  S1: '크기는 이 기기 마이크를 기준으로 재서 기기마다 조금 달라요. 녹음은 저장하지 않고, 발음을 평가하지 않아요.',
  S2: '말의 첫 부분을 기준으로 끝이 오르는지 내리는지만 봐요. 녹음은 저장하지 않고, 발음을 평가하지 않아요.',
  S3: '소리 크기가 높아지는 곳을 음절로 세요. 빠르게 이어진 두 음절은 하나로 잡힐 수 있어요. 녹음은 저장하지 않고, 이 기기 밖으로 보내지 않아요.',
  S4: '모음의 자리는 사람마다 달라요. 범위는 표준어 성인 화자 연구의 평균을 반올림한 대략값이라, 범위 밖이어도 잘 알아듣는 발음일 수 있어요. 어린이 목소리는 범위보다 높게 나와요. 녹음은 저장하지 않아요.',
};

export function Speak() {
  const { unit } = useParams();
  const reduce = useCalm();
  const u = UNITS.find((s) => s.id === unit && s.ready);
  // 학습 탭의 '해 봤어요'(결정 0018): 말하기는 녹음을 남기지 않아 열어 본 것만 적는다
  useEffect(() => {
    if (u) markOpened(`speak:${u.id}`);
  }, [u]);
  if (!u) {
    return (
      <div className={sub.page}>
        <div className={sub.inner}>
          <SubHead
            back={{ to: '/practice?track=speak', label: '학습' }} title="말하기" lead="내 목소리의 크기와 높낮이, 입모양을 눈으로 보며 연습해요."
            tag={<><LockSimple size={14} weight="bold" aria-hidden />녹음과 영상은 이 기기 안에서만 쓰고 저장하지 않아요</>}
          />
          <motion.div className={sub.stack} {...enter(1, reduce)}>
            {/* 학습 탭 말하기의 단계와 같은 묶음(결정 0018) */}
            {SPEAK.map((g, i) => (
              <section key={g.title} className={sub.section} aria-labelledby={`speak-g${i}`}>
                <div className={sub.secHead}>
                  <h2 id={`speak-g${i}`}>{i + 1}단계 {g.title}</h2>
                  <span>{g.what}</span>
                </div>
                <UnitList ids={g.units.map((u) => u[0])} label={`${g.title} 단원`} />
              </section>
            ))}
          </motion.div>
          <p className={sub.footnote}>목소리와 입모양을 눈으로 보며 연습하는 화면이에요. 발음이나 청력을 판정하지 않아요.</p>
        </div>
      </div>
    );
  }

  const ready = UNITS.filter((s) => s.ready);
  const next = ready.length > 1 ? ready[(ready.indexOf(u) + 1) % ready.length] : null;
  const built = u.id === SENTENCE_UNIT.id || u.id === 'S3' || u.id === 'S4';
  return (
    <div className={sub.page}>
      <div className={sub.inner}>
        <SubHead back={{ to: '/practice?track=speak', label: '말하기' }} title={u.title} lead={u.what} />
        <motion.div {...enter(1, reduce)}>
          {built ? (
            <Suspense fallback={<div className={css.loading} aria-busy="true" />}>
              {u.id === 'S3' ? <RhythmInstrument /> : u.id === 'S4' ? <VowelInstrument /> : <SentenceInstrument />}
            </Suspense>
          ) : u.id === 'S2' ? <PitchInstrument key={u.id} /> : <LevelInstrument key={u.id} />}
        </motion.div>
        {FOOT[u.id] && <p className={sub.footnote}>{FOOT[u.id]}</p>}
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
