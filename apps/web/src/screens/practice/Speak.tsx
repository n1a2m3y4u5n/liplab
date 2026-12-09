import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowClockwise, Check, LockSimple, Microphone, MicrophoneSlash, CaretRight } from '@phosphor-icons/react';
import { radioKeys, rovingTab } from '../../components/ui/radioKeys';
import { CaretLeft } from '../../components/icons/lite';
import { SPEAK_UNITS, type SpeakUnit } from '../../data/curriculum';
import { SENTENCE_UNIT } from '../../data/speakSentences';
import { useMic, type MicState } from '../../components/practice/useMic';
import { markOpened } from '../../state/opened';
import { MODELS, TARGET, endMovement, zoneOf, type Contour, type LevelZone } from '../../components/practice/Voice';
import { SPEAK } from '../../learn/core';
import css from './Speak.module.css';

/**
 * 말하기 (결정 0020 단순하고 꽉 찬 화면). 단원 화면은 큰 민트 무대 하나가 주인공이다: 마이크를 켜기 전에도 오늘 화면과
 * 같은 '목표 띠 + 본보기 목소리 선'이 보이고, 켜면 그 자리에 내 목소리 선이 그려진다. 작게·알맞게·크게는 띠 옆 눈금.
 * S1은 크기만, S2는 높낮이만. dB·반음·음절/초 같은 단위는 화면에 내지 않고 결과 문장으로 말한다.
 * 녹음 안내는 맨 아래 한 줄, 자세한 기준은 '?' 안에. 꽉 찬 보라 단추는 마이크 켜기 하나.
 */

// 목록의 단원 설명(단원 화면의 제목 아래 한 줄). data/curriculum.ts는 다른 곳 소유라 여기서 덮어쓴다(결정 0008 후속).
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
  quiet: '말해 보세요',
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

/** 화면의 꽉 찬 단추 하나(마이크 켜기)와 마이크가 지금 하는 일 한 줄 */
function MicBar({ state, start, stop }: { state: MicState; start: () => void; stop: () => void }) {
  const live = state === 'live';
  return (
    <div className={css.micBar} data-state={state}>
      {state !== 'unsupported' && (live ? (
        <button type="button" className={css.lineBtn} onClick={stop}>
          <MicrophoneSlash size={20} weight="bold" aria-hidden />마이크 끄기
        </button>
      ) : (
        <button type="button" className={css.micBtn} onClick={start} disabled={state === 'asking'}>
          <Microphone size={22} weight="fill" aria-hidden />
          {state === 'denied' || state === 'error' ? '다시 시도' : '마이크 켜기'}
        </button>
      ))}
      <span className={css.micText} role="status">
        <span className={css.micDot} aria-hidden />
        {state === 'idle' && '마이크가 꺼져 있어요'}
        {state === 'asking' && '마이크를 써도 되는지 묻고 있어요'}
        {live && '듣고 있어요'}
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

/** 결과 한 줄: 표시, 무엇이었는지, 다음에 할 것(같은 크기, 같은 줄) */
function ResultLine({ id, ok, head, next }: { id: string | number; ok: boolean; head: string; next: string }) {
  const reduce = useCalm();
  return (
    <motion.p
      key={id} className={css.result} data-ok={ok || undefined} /* 알림은 바깥 resultSlot(aria-live)이 맡는다: role="status"를 겹치면 두 번 읽혔다(접근성 채점 2026-12-09) */
      initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className={css.resultIcon} aria-hidden>{ok ? <Check size={18} weight="bold" /> : <ArrowClockwise size={18} weight="bold" />}</span>
      <span className={css.resultText}><b>{head}.</b> {next}</span>
    </motion.p>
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

/* ── S1 무대: 알맞은 크기 띠, 그 옆 눈금(크게·알맞게·작게), 본보기 선 또는 지난 6초의 내 목소리 선 ── */

// 무대 안 세로 자리(위 0, 아래 1). 알맞은 띠는 0.3~0.66, 눈금 글자는 각 구역의 가운데
const BAND: [number, number] = [0.3, 0.66];
const LEVEL_TICKS: { zone: Exclude<LevelZone, 'quiet'>; label: string; at: number }[] = [
  { zone: 'loud', label: '크게', at: 0.17 },
  { zone: 'good', label: '알맞게', at: (BAND[0] + BAND[1]) / 2 },
  { zone: 'soft', label: '작게', at: 0.79 },
];
function lerp(v: number, a: number, b: number, ya: number, yb: number) {
  const c = Math.max(Math.min(a, b), Math.min(Math.max(a, b), v));
  return ya + ((c - a) / (b - a)) * (yb - ya);
}
/** 기기 기준 크기 → 무대 안 세로 자리. 크기 값 자체는 화면에 내지 않는다 */
function levelY(db: number): number {
  if (db >= TARGET[1]) return lerp(db, TARGET[1], 0, BAND[0], 0.05);
  if (db >= TARGET[0]) return lerp(db, TARGET[0], TARGET[1], BAND[1], BAND[0]);
  if (db >= -50) return lerp(db, -50, TARGET[0], 0.92, BAND[1]);
  return lerp(db, -60, -50, 0.98, 0.92);
}
// 오늘 화면 본보기(SpeakLive)와 같은 모양을 이 무대의 띠(0.3~0.66) 안에만 둔다(전문가 채점: 띠 밖 '작게'에서 시작해 목표와 어긋나 보였다)
const MODEL_LINE = 'M1 58 C12 55 18 45 29 43 S47 54 57 43 S77 35 97 40';
/** 읽을 말: 무엇을 말할지 화면에 둔다(전문가 채점 2026-12-09: '보며 말해요'인데 말할 문장이 없었다). 평소 대화에서 쓰는 짧은 말 */
const SAY_LINES = ['오늘 날씨가 참 좋네요', '안녕하세요, 처음 뵙겠습니다', '여기서 내리면 되나요?', '물 한 잔 주시겠어요?'];

function LevelStage({ live, db, hist }: { live: boolean; db: number | null; hist: number[] }) {
  const calm = useCalm();
  const [k, setK] = useState(0);
  const zone = zoneOf(db);
  const n = hist.length;
  const step = 97 / (HIST - 1);
  const mine = n > 1 ? hist.map((v, i) => `${i ? 'L' : 'M'}${(97 - (n - 1 - i) * step).toFixed(2)} ${(levelY(v) * 100).toFixed(2)}`).join('') : '';
  const headY = live && db !== null ? levelY(db) : null;
  return (
    <div className={css.stage} data-live={live || undefined} data-zone={live ? zone : undefined}>
      <div className={css.stageTop}>
        <h2 className="visually-hidden">{live ? '지금 내 목소리' : '본보기'}</h2>
        {/* 읽을 말: 말하는 동안에도 보인다. '다른 말'로 바꾼다 */}
        <div className={css.sayRow}>
          <p className={css.sayLine}><span className="visually-hidden">읽을 말: </span>“{SAY_LINES[k]}”</p>
          <button type="button" className={css.sayNext} onClick={() => setK((x) => (x + 1) % SAY_LINES.length)}>다른 말</button>
        </div>
        {live ? <span className={css.now} data-zone={zone}>{ZONE_TEXT[zone]}</span> : <span className={css.stageNote}>이 띠 안을 지나게 읽어요</span>}
      </div>
      <div
        className={css.scale} role="meter" aria-label="목소리 크기" aria-valuemin={0} aria-valuemax={2}
        aria-valuenow={zone === 'soft' ? 0 : zone === 'good' ? 1 : zone === 'loud' ? 2 : 0}
        aria-valuetext={!live ? '마이크가 꺼져 있어요' : zone === 'quiet' ? '말소리가 들리지 않아요' : `지금 ${LEVEL_TICKS.find((c) => c.zone === zone)!.label}`}
      >
        {LEVEL_TICKS.map((c) => (
          <span key={c.zone} className={css.tick} data-zone={c.zone} data-on={(live && zone === c.zone) || undefined} style={{ top: `${c.at * 100}%` }}>{c.label}</span>
        ))}
      </div>
      <div className={css.plot} aria-hidden>
        <i className={css.band} style={{ top: `${BAND[0] * 100}%`, height: `${(BAND[1] - BAND[0]) * 100}%` }} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {live
            ? mine && <path d={mine} className={css.voice} />
            : <path d={MODEL_LINE} pathLength={1} className={css.voice} data-draw={!calm || undefined} />}
        </svg>
        {live ? headY !== null && n > 1 && <i className={css.dot} style={{ top: `${headY * 100}%` }} /> : <i className={css.dot} data-model style={{ top: '40%' }} />}
        {live && (
          <span className={css.axis}><span>6초 전</span><span>지금</span></span>
        )}
      </div>
    </div>
  );
}

/** S1 목소리 크기: 무대 하나, 그 아래 마이크와 결과 한 줄 */
function LevelInstrument() {
  const mic = useMic();
  const v = useVoice(mic.state, mic.read);
  const live = mic.state === 'live';
  const verdict = levelVerdict(v.tally);
  return (
    <div className={css.body}>
      <LevelStage live={live} db={live ? v.db : null} hist={live ? v.hist : []} />
      <div className={css.act}>
        <MicBar state={mic.state} start={mic.start} stop={mic.stop} />
        <div className={css.resultSlot} aria-live="polite">
          <AnimatePresence mode="wait">
            {verdict ? <ResultLine id={verdict.head} {...verdict} /> : (
              <motion.p key="hint" className={css.hint} initial={false}>
                {live ? '위의 말을 평소처럼 두세 번 읽어 보세요. 말한 크기를 여기에 정리해 드려요.' : '마이크를 켜고 위의 말을 읽으면 무대에 내 목소리 선이 그려져요.'}
              </motion.p>
            )}
          </AnimatePresence>
          {verdict && (
            <button type="button" className={css.textBtn} onClick={v.reset}>
              <ArrowClockwise size={18} weight="bold" aria-hidden />처음부터 다시 보기
            </button>
          )}
        </div>
      </div>
      <Blocked state={mic.state} />
    </div>
  );
}

/* ── S2 무대: 본보기 띠(끝이 오르거나 내리는 말), 다른 말은 점선, 내 목소리는 보라 선 ── */

const T_MAX = 1.2;
const ST_MIN = -8;
const ST_MAX = 10;
const tx = (t: number) => (t / T_MAX) * 100;
const sy = (st: number) => (1 - (Math.max(ST_MIN, Math.min(ST_MAX, st)) - ST_MIN) / (ST_MAX - ST_MIN)) * 100;

function smooth(pts: [number, number][]) {
  if (!pts.length) return '';
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(2)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(2)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(2)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}

function PitchStage({ model, setModel, mine, live }: { model: 'q' | 's'; setModel: (m: 'q' | 's') => void; mine: Contour; live: boolean }) {
  const calm = useCalm();
  const ghost = model === 'q' ? 's' : 'q';
  const mp = MODELS[model].pts;
  const upper = smooth(mp.map((p) => [tx(p.t), sy(p.st + 1.5)]));
  const lower = smooth([...mp].reverse().map((p) => [tx(p.t), sy(p.st - 1.5)]));
  const band = `${upper}L${lower.slice(1)}Z`;
  const gp = MODELS[ghost].pts;
  const ghostD = smooth(gp.map((p) => [tx(p.t), sy(p.st)]));
  // break my line where voicing drops out
  const segs: Contour[] = [];
  mine.forEach((p, i) => {
    if (i === 0 || p.t - mine[i - 1].t > 0.06) segs.push([p]);
    else segs[segs.length - 1].push(p);
  });
  const last = mine[mine.length - 1];
  const mEnd = mp[mp.length - 1];
  const gEnd = gp[gp.length - 1];
  return (
    <div className={css.stage} data-kind="pitch">
      <div className={css.stageTop}>
        <h2 id="pitch-h" className={css.stageName}>본보기와 내 높낮이</h2>
        <div className={css.seg} role="radiogroup" aria-label="본보기" onKeyDown={radioKeys}>
          {(['q', 's'] as const).map((k, i) => (
            <button key={k} type="button" role="radio" aria-checked={model === k} tabIndex={rovingTab(model === k, i, true)} onClick={() => setModel(k)}>
              {MODELS[k].word} <span className={css.segSub}>{MODELS[k].label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className={css.scale} aria-hidden>
        <span className={css.tick} style={{ top: '4%' }}>높게</span>
        <span className={css.tick} data-zone="good" style={{ top: `${sy(0)}%` }}>처음</span>
        <span className={css.tick} style={{ top: '96%' }}>낮게</span>
      </div>
      <div
        className={css.plot} role="img"
        aria-label={`높낮이 그림. 본보기: ${MODELS[model].word} ${model === 'q' ? '끝이 올라감' : '끝이 내려감'}. ${mine.length ? '내 목소리 선이 그려졌어요' : '아직 말하지 않음'}`}
      >
        <i className={css.zero} style={{ top: `${sy(0)}%` }} aria-hidden />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d={ghostD} className={css.ghost} />
          <path d={band} className={css.pitchBand} />
          {/* 마이크를 켜기 전에도 본보기 목소리 선이 띠 가운데를 지나간다(내 선이 그려지면 비킨다) */}
          {!mine.length && <path d={smooth(mp.map((p) => [tx(p.t), sy(p.st)]))} pathLength={1} className={css.modelLine} data-draw={!calm || undefined} />}
          {segs.map((sg, i) => (
            <path key={i} d={smooth(sg.map((p) => [tx(Math.min(T_MAX, p.t)), sy(p.st)]))} className={css.voice} />
          ))}
        </svg>
        <b className={css.word} style={{ left: `${tx(mEnd.t)}%`, top: `${sy(mEnd.st)}%` }} aria-hidden>{MODELS[model].word}</b>
        <span className={css.word} data-ghost style={{ left: `${tx(gEnd.t)}%`, top: `${sy(gEnd.st)}%` }} aria-hidden>{MODELS[ghost].word}</span>
        {last && <i className={css.dot} data-live={live || undefined} style={{ left: `${tx(Math.min(T_MAX, last.t))}%`, top: `${sy(last.st)}%` }} aria-hidden />}
        <span className={css.axis} aria-hidden><span>말 시작</span><span>끝</span></span>
      </div>
    </div>
  );
}

/** S2 높낮이: 본보기와 내 선, 결과 한 줄, 이번 시도 */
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
  const verdict = (a: Attempt) => {
    const dir = dirOf(a.move);
    const want = a.model === 'q' ? '올려' : '내려';
    if (dir === null) return { ok: false, head: '끝을 알아보지 못했어요', next: '조금 더 또렷하게 한 번 더 말해 보세요.' };
    return a.ok
      ? { ok: true, head: `${MODELS[a.model].word} 끝이 ${dir}`, next: `본보기처럼 끝을 ${want} 말했어요.` }
      : { ok: false, head: `끝이 ${dir}`, next: `한 번 더, 끝을 조금 더 ${want} 보세요.` };
  };

  return (
    <div className={css.body}>
      <section aria-labelledby="pitch-h">
        <PitchStage model={model} setModel={setModel} mine={shown} live={v.inUtt} />
        <p className={css.legend} aria-hidden>
          <span><i data-k="model" />본보기 {MODELS[model].word}</span>
          <span><i data-k="mine" />내 목소리</span>
          <span><i data-k="ghost" />{MODELS[model === 'q' ? 's' : 'q'].word}</span>
        </p>
      </section>
      <div className={css.act}>
        <MicBar state={mic.state} start={mic.start} stop={mic.stop} />
        <div className={css.resultSlot} aria-live="polite">
          <AnimatePresence mode="wait">
            {last && !v.inUtt ? <ResultLine id={last.id} {...verdict(last)} /> : (
              <motion.p key="hint" className={css.hint} initial={false}>
                {v.inUtt ? '선을 그리고 있어요…' : live ? `“${MODELS[model].word}” 하고 한 번 말해 보세요. 말이 끝나면 바로 그려져요.` : '마이크를 켜면 내 높낮이가 본보기 위에 그려져요.'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
      <Blocked state={mic.state} />
      {attempts.length > 0 && (
        <section className={css.tries} aria-labelledby="tries-h">
          <div className={css.triesHead}>
            <h2 id="tries-h">이번 시도</h2>
            <span>화면을 나가면 지워져요</span>
          </div>
          <ol>
            {attempts.map((a) => (
              <li key={a.id} data-ok={a.ok || undefined}>
                <span className={css.tryMark} aria-label={a.ok ? '본보기와 같은 방향' : '다시 해 보기'}>{a.ok ? <Check size={14} weight="bold" /> : <ArrowClockwise size={14} weight="bold" />}</span>
                <b>{MODELS[a.model].word}</b>
                <span>{dirOf(a.move) ?? '알아보지 못했어요'}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/**
 * Each unit's instrument drawn small, all in one style: one solid purple line of the same weight on the unit's tile.
 * It is the display the unit shows (the band, a rising line, beats, the vowel triangle, a sentence's line).
 */
function FeedbackGlyph({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 56 32" className={css.glyph} aria-hidden>
      {id === 'S1' && (<>
        <rect x="2" y="10" width="52" height="12" rx="5" className={css.gBand} />
        <path d="M3 27 C12 24 15 17 22 16 S33 19 38 15 S48 10 53 13" className={css.gLine} />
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

/** 한 묶음의 단원 타일: 그 단원이 보여 주는 그림을 민트 면에 크게, 이름은 한 줄 */
function UnitTiles({ ids, label }: { ids: string[]; label: string }) {
  const units = ids.map((id) => (id === 'mirror' ? MIRROR : UNITS.find((s) => s.id === id))).filter((s): s is NonNullable<typeof s> => !!s);
  return (
    <ol className={css.tiles} aria-label={label}>
      {units.map((s) => {
        const body = (
          <>
            <span className={css.tileArt}><FeedbackGlyph id={s.id} /></span>
            <span className={css.tileName}>
              {s.title}
              {s.ready ? <CaretRight size={18} weight="bold" aria-hidden /> : <span className={css.soon}>준비 중</span>}
            </span>
          </>
        );
        return (
          <li key={s.id}>
            {s.ready
              ? <Link to={`/practice/speak/${s.id}`} className={css.tile} viewTransition>{body}</Link>
              : <div className={css.tile} data-off>{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** 화면 머리(결정 0020): 뒤로, 제목, 꼭 필요한 한 줄(17px, 진한 글자) */
function Head({ back, title, lead }: { back: { to: string; label: string }; title: string; lead?: string }) {
  return (
    <header className={css.head}>
      <Link to={back.to} className={css.back} viewTransition>
        <CaretLeft size={18} weight="bold" aria-hidden />
        {back.label}
      </Link>
      <h1 className={css.title}>{title}</h1>
      {lead && <p className={css.lead}>{lead}</p>}
    </header>
  );
}

/** 맨 아래 한 줄: 녹음 안내(반드시 남김), 자세한 기준은 '?'를 눌러야 보인다 */
function Foot({ line, more }: { line: string; more?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={css.foot}>
      <p className={css.footLine}>
        <LockSimple size={18} weight="bold" aria-hidden />
        <span>{line}</span>
        {more && (
          <button type="button" className={css.ask} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
            <span aria-hidden>?</span>
            <span className="visually-hidden">자세히 보기</span>
          </button>
        )}
      </p>
      {more && <p id={id} className={css.footMore} hidden={!open}>{more}</p>}
    </div>
  );
}

const SAFE = '녹음은 저장하지 않고 이 기기 밖으로 보내지 않아요.';
const MORE: Record<string, string> = {
  S1: '크기는 이 기기 마이크를 기준으로 재서 기기마다 조금 달라요. 발음을 평가하지 않아요.',
  S2: '말의 첫 부분을 기준으로 끝이 오르는지 내리는지만 봐요. 발음을 평가하지 않아요.',
  S3: '소리 크기가 높아지는 곳을 음절로 세요. 빠르게 이어진 두 음절은 하나로 잡힐 수 있어요.',
  S4: '모음의 자리는 사람마다 달라요. 범위는 표준어 성인 화자 연구의 평균을 반올림한 대략값이라, 범위 밖이어도 잘 알아듣는 발음일 수 있어요. 어린이 목소리는 범위보다 높게 나와요.',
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
      <div className={css.page}>
        <div className={css.inner}>
          <Head back={{ to: '/practice?track=speak', label: '학습' }} title="말하기" lead="내 목소리의 크기와 높낮이, 입모양을 눈으로 보며 연습해요." />
          <motion.div className={css.groups} {...enter(1, reduce)}>
            {/* 학습 탭 말하기의 단계와 같은 묶음(결정 0018) */}
            {SPEAK.map((g, i) => (
              <section key={g.title} className={css.group} aria-labelledby={`speak-g${i}`}>
                <div className={css.groupHead}>
                  <h2 id={`speak-g${i}`}>{i + 1}단계 {g.title}</h2>
                  <span>{g.what}</span>
                </div>
                <UnitTiles ids={g.units.map((x) => x[0])} label={`${g.title} 단원`} />
              </section>
            ))}
          </motion.div>
          <Foot line="녹음과 영상은 이 기기 안에서만 쓰고 저장하지 않아요." more="목소리와 입모양을 눈으로 보며 연습하는 화면이에요. 발음이나 청력을 판정하지 않아요." />
        </div>
      </div>
    );
  }

  const ready = UNITS.filter((s) => s.ready);
  const next = ready.length > 1 ? ready[(ready.indexOf(u) + 1) % ready.length] : null;
  const built = u.id === SENTENCE_UNIT.id || u.id === 'S3' || u.id === 'S4';
  return (
    <div className={css.page}>
      <div className={css.inner}>
        <Head back={{ to: '/practice?track=speak', label: '말하기' }} title={u.title} lead={u.what} />
        <motion.div {...enter(1, reduce)}>
          {built ? (
            <div className={css.built}>
              <Suspense fallback={<div className={css.loading} aria-busy="true" />}>
                {u.id === 'S3' ? <RhythmInstrument /> : u.id === 'S4' ? <VowelInstrument /> : <SentenceInstrument />}
              </Suspense>
            </div>
          ) : u.id === 'S2' ? <PitchInstrument key={u.id} /> : <LevelInstrument key={u.id} />}
        </motion.div>
        {MORE[u.id] && <Foot line={SAFE} more={MORE[u.id]} />}
        {next && (
          <nav className={css.pager} aria-label="다른 단원">
            <Link to={`/practice/speak/${next.id}`} viewTransition>
              다음 단원 <b>{next.title}</b><CaretRight size={18} weight="bold" aria-hidden />
            </Link>
          </nav>
        )}
      </div>
    </div>
  );
}
