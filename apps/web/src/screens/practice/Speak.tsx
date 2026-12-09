import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowClockwise, ArrowsHorizontal, Check, DeviceMobile, CaretRight, Microphone, User } from '@phosphor-icons/react';
import { CaretLeft } from '../../components/icons/lite';
import { SPEAK_UNITS, type SpeakUnit } from '../../data/curriculum';
import { SENTENCE_UNIT } from '../../data/speakSentences';
import { useMic, type MicState } from '../../components/practice/useMic';
import { markOpened } from '../../state/opened';
import { markSpeakPass } from '../../state/speakDone';
import { MODELS, TARGET, endMovement, zoneOf, type Contour, type LevelZone } from '../../components/practice/Voice';
import { SPEAK } from '../../learn/core';
import { FOOT_LOCAL, PRIVACY } from '../../speak/copy';
import { Blocked, Foot, Go, How, Listening, Pick, TryMark, goDisabled, goLabel, wrap } from '../../speak/parts';
import ic from '../../speak/instrument.module.css';
import css from './Speak.module.css';

/**
 * 말하기 (결정 0020 단순하고 꽉 찬 화면). 수업 화면은 큰 색 무대 하나가 주인공이다: 마이크를 켜기 전에도 오늘 화면과
 * 같은 '목표 띠 + 본보기 목소리 선'이 보이고, 켜면 그 자리에 내 목소리 선이 그려진다. 작게·알맞게·크게는 띠 옆 눈금.
 * S1은 크기만, S2는 높낮이만. dB·반음·음절/초 같은 단위는 화면에 내지 않고 결과 문장으로 말한다.
 * 다섯 수업의 무대 아래는 같은 구조다(speak/parts.tsx): 주 단추 | 결과 한 줄 → 고지 한 줄 → 이번 시도 →
 * 처음이라면 이렇게 해요 → 다음 수업. 꽉 찬 보라 단추는 '〈무엇〉 말하기 시작' 하나.
 */

// 목록의 수업 설명(수업 화면의 제목 아래 한 줄). data/curriculum.ts는 다른 곳 소유라 여기서 덮어쓴다(결정 0008 후속).
const LEAD: Record<string, string> = {
  S1: '내 목소리가 작게, 알맞게, 크게 중 어디에 있는지 보며 말해요.',
  S2: '질문 ‘네?’는 끝을 올리고, 대답 ‘네.’는 끝을 내려요.',
  // '또박또박 하나씩'은 음절마다 끊는 버릇을 부추긴다(언어재활사 3차 채점) → 칸에 맞춰 이어 말하기
  S3: '켜지는 칸에 맞춰 음절을 이어 말해요.',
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

/** 말소리로 셀 문턱: 기본은 Voice의 -50, S1은 잰 주변 소리보다 6 위(주변 소리가 '작게'로 세어지지 않게) */
const QUIET_DB = -50;
const zoneAt = (db: number | null, gate: number): LevelZone => (db === null || db < gate ? 'quiet' : zoneOf(db));

/** Live voice instrument: loudness + pitch contour. Frames are read and dropped; nothing is recorded. */
function useVoice(state: MicState, read: () => { db: number; hz: number | null; clarity: number } | null, gate = QUIET_DB) {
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
        const z = zoneAt(st.smooth, gate);
        if (z !== 'quiet') setTally((v) => ({ ...v, voiced: v.voiced + 1, [z]: v[z] + 1 }));
      }
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [state, read, gate]);

  const reset = useCallback(() => { setHist([]); setTally(NO_TALLY); setContour([]); setDone(null); }, []);
  return { db, hist, contour, inUtt, done, tally, reset };
}

/** 결과 한 줄: 표시, 무엇이었는지, 다음에 할 것(같은 크기, 같은 줄) */
function ResultLine({ id, ok, head, next }: { id: string | number; ok: boolean; head: string; next: string }) {
  const reduce = useCalm();
  return (
    <motion.p
      key={id} className={ic.result} data-ok={ok || undefined} /* 알림은 바깥 say(aria-live)가 맡는다: role="status"를 겹치면 두 번 읽혔다(접근성 채점 2026-12-09) */
      initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className={ic.resultIcon} aria-hidden>{ok ? <Check size={18} weight="bold" /> : <ArrowClockwise size={18} weight="bold" />}</span>
      <span className={ic.resultText}><b>{head}.</b><span>{next}</span></span>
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

// 무대 안 세로 자리(위 0, 아래 1). 알맞은 띠는 판 높이의 45%(디자이너 3차 채점: 26%라 위아래가 빈 초록 면이었다),
// 눈금 글자는 각 구역의 가운데
const BAND: [number, number] = [0.27, 0.72];
const LEVEL_TICKS: { zone: Exclude<LevelZone, 'quiet'>; label: string; at: number }[] = [
  { zone: 'loud', label: '크게', at: 0.15 },
  { zone: 'good', label: '알맞게', at: (BAND[0] + BAND[1]) / 2 },
  { zone: 'soft', label: '작게', at: 0.84 },
];
function lerp(v: number, a: number, b: number, ya: number, yb: number) {
  const c = Math.max(Math.min(a, b), Math.min(Math.max(a, b), v));
  return ya + ((c - a) / (b - a)) * (yb - ya);
}
/** 기기 기준 크기 → 무대 안 세로 자리. 크기 값 자체는 화면에 내지 않는다 */
function levelY(db: number): number {
  if (db >= TARGET[1]) return lerp(db, TARGET[1], 0, BAND[0], 0.05);
  if (db >= TARGET[0]) return lerp(db, TARGET[0], TARGET[1], BAND[1], BAND[0]);
  if (db >= -50) return lerp(db, -50, TARGET[0], 0.94, BAND[1]);
  return lerp(db, -60, -50, 0.98, 0.94);
}
// 오늘 화면 본보기(SpeakLive)와 같은 모양을 이 무대의 띠(0.27~0.72) 안에만 둔다(전문가 채점: 띠 밖 '작게'에서 시작해 목표와 어긋나 보였다)
const MODEL_LINE = 'M1 62 C12 58 18 45 29 42 S47 56 57 42 S77 33 97 39';
/** 읽을 말: 무엇을 말할지 화면에 둔다(전문가 채점 2026-12-09: '보며 말해요'인데 말할 문장이 없었다). 평소 대화에서 쓰는 짧은 말 */
const SAY_LINES = ['오늘 날씨가 참 좋네요', '안녕하세요, 처음 뵙겠습니다', '여기서 내리면 되나요?', '물 한 잔 주시겠어요?'];

function LevelStage({ live, db, hist, gate, measuring }: { live: boolean; db: number | null; hist: number[]; gate: number; measuring: number }) {
  const calm = useCalm();
  const [k, setK] = useState(0);
  const zone = zoneAt(db, gate);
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
        {live ? <span className={css.now} data-zone={zone}>{ZONE_TEXT[zone]}</span>
          : <span className={css.stageNote}>{measuring ? '3초만 조용히 기다려요' : '이 띠 안을 지나게 읽어요'}</span>}
      </div>
      <div
        className={css.scale} role="meter" aria-label="목소리 크기" aria-valuemin={0} aria-valuemax={2}
        aria-valuenow={zone === 'soft' ? 0 : zone === 'good' ? 1 : zone === 'loud' ? 2 : 0}
        aria-valuetext={measuring ? '주변 소리를 재고 있어요' : !live ? '마이크가 꺼져 있어요' : zone === 'quiet' ? '말소리가 들리지 않아요' : `지금 ${LEVEL_TICKS.find((c) => c.zone === zone)!.label}`}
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
        {/* 바닥 재기: 마이크를 켜면 3초 동안 주변 소리를 잰다(언어재활사 3차 채점) */}
        {measuring > 0 && (
          <div className={css.cal}><b>{measuring}</b><span>주변 소리를 재고 있어요</span></div>
        )}
      </div>
    </div>
  );
}

/** 마이크 거리 그림: 사람 ⟷ 기기, '한 뼘(약 30cm)'(언어재활사 3차 채점: 켜기 전에 거리를 보인다) */
function Reach() {
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return (
    <p className={css.reach}>
      <span className={css.reachArt} aria-hidden>
        <User size={26} weight="bold" />
        <ArrowsHorizontal size={26} weight="bold" />
        {phone ? <DeviceMobile size={26} weight="bold" /> : <Microphone size={26} weight="bold" />}
      </span>
      <span><span className="visually-hidden">{phone ? '휴대폰을 ' : '마이크를 '}</span>입에서 <b>한 뼘(약 30cm)</b> 떼요</span>
    </p>
  );
}

const CAL_MS = 3000;
/** 잰 주변 소리가 이보다 크면 말소리와 잘 갈리지 않는다(알맞은 크기의 아래 끝보다 10 낮은 곳) */
const NOISY_DB = TARGET[0] - 10;

/** S1 목소리 크기: 무대 하나, 그 아래 주 단추와 결과 한 줄. 처음 켤 때 3초 동안 주변 소리를 재서 바닥을 맞춘다 */
function LevelInstrument() {
  const mic = useMic();
  const [cal, setCal] = useState<{ phase: 'none' | 'measuring' | 'done'; floor: number | null; left: number }>({ phase: 'none', floor: null, left: 0 });
  const raf = useRef(0);
  const measuring = cal.phase === 'measuring';
  const gate = cal.floor === null ? QUIET_DB : Math.max(QUIET_DB, cal.floor + 6);
  const v = useVoice(measuring ? 'idle' : mic.state, mic.read, gate);
  const live = mic.state === 'live' && !measuring;
  const verdict = levelVerdict(v.tally);
  const noisy = cal.floor !== null && cal.floor > NOISY_DB;
  const { reset } = v;

  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  // 학습 탭 진도(state/speakDone): 대부분 알맞은 크기로 말한 날만 센다
  useEffect(() => { if (verdict?.ok) markSpeakPass('S1'); }, [verdict?.ok]);

  const begin = useCallback(async () => {
    reset();
    if (!(await mic.start())) return;
    if (cal.phase === 'done') return; // 이 화면에서는 한 번만 잰다
    const t0 = performance.now();
    const xs: number[] = [];
    let shown = 0;
    setCal({ phase: 'measuring', floor: null, left: 3 });
    const tick = (now: number) => {
      const f = mic.read();
      if (f) xs.push(f.db);
      const el = now - t0;
      if (el < CAL_MS) {
        const left = Math.ceil((CAL_MS - el) / 1000);
        if (left !== shown) { shown = left; setCal((c) => ({ ...c, left })); }
        raf.current = requestAnimationFrame(tick);
        return;
      }
      const sorted = xs.sort((a, b) => a - b);
      setCal({ phase: 'done', floor: sorted.length ? sorted[Math.floor(sorted.length / 2)]! : null, left: 0 });
    };
    raf.current = requestAnimationFrame(tick);
  }, [cal.phase, mic, reset]);

  const end = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setCal((c) => (c.phase === 'measuring' ? { phase: 'none', floor: null, left: 0 } : c));
    mic.stop();
  }, [mic]);

  const on = mic.state === 'live';
  return (
    <div className={ic.body}>
      <LevelStage live={live} db={live ? v.db : null} hist={live ? v.hist : []} gate={gate} measuring={measuring ? cal.left : 0} />
      <div className={ic.act}>
        <div className={ic.btns}>
          {on ? <Listening onClick={end} /> : (
            <Go again={!!verdict} onClick={() => void begin()} disabled={goDisabled(mic.state)}
              label={goLabel(mic.state, verdict ? '한 번 더' : '문장 말하기 시작')} />
          )}
        </div>
        <div className={ic.say} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            {verdict ? <ResultLine key={verdict.head} id={verdict.head} {...verdict} />
              : measuring ? <motion.p key="cal" className={ic.hint} initial={false}>3초 동안 조용히 기다려요. 주변 소리에 맞춰요.</motion.p>
              : live && noisy ? <ResultLine key="noisy" id="noisy" ok={false} head="주변 소리가 커요" next="조용한 곳에서 해 주세요." />
              : live ? <motion.p key="go" className={ic.hint} initial={false}>위의 말을 평소처럼 두세 번 읽어요.</motion.p>
              : <motion.div key="reach" initial={false}><Reach /></motion.div>}
          </AnimatePresence>
          {verdict && on && (
            <button type="button" className={ic.textBtn} onClick={reset}>
              <ArrowClockwise size={18} weight="bold" aria-hidden />한 번 더
            </button>
          )}
        </div>
      </div>
      <Blocked state={mic.state} />
      <Foot line={FOOT_LOCAL} />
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
        <Pick label="본보기" value={model} onChange={setModel}
          options={(['q', 's'] as const).map((k) => ({ value: k, label: wrap(`${MODELS[k].word} ${MODELS[k].label}`) }))} />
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

  // 학습 탭 진도(state/speakDone): 본보기와 같은 방향으로 끝을 낸 날만 센다
  useEffect(() => { if (attempts[0]?.ok) markSpeakPass('S2'); }, [attempts]);

  return (
    <div className={ic.body}>
      <section aria-labelledby="pitch-h">
        <PitchStage model={model} setModel={setModel} mine={shown} live={v.inUtt} />
        <p className={css.legend} aria-hidden>
          <span><i data-k="model" />본보기 {MODELS[model].word}</span>
          <span><i data-k="mine" />내 목소리</span>
          <span><i data-k="ghost" />{MODELS[model === 'q' ? 's' : 'q'].word}</span>
        </p>
      </section>
      <div className={ic.act}>
        <div className={ic.btns}>
          {live ? <Listening onClick={mic.stop} /> : (
            <Go again={attempts.length > 0} onClick={() => void mic.start()} disabled={goDisabled(mic.state)}
              label={goLabel(mic.state, attempts.length ? '한 번 더' : `‘${MODELS[model].word}’ 말하기 시작`)} />
          )}
        </div>
        <div className={ic.say} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            {last && !v.inUtt ? <ResultLine id={last.id} {...verdict(last)} /> : (
              <motion.p key="hint" className={ic.hint} initial={false}>
                {v.inUtt ? '선을 그리고 있어요…' : live ? `“${MODELS[model].word}” 하고 한 번 말해요. 끝나면 바로 그려져요.` : '고른 말을 한 번 말하면 내 선이 그려져요.'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
      <Blocked state={mic.state} />
      <Foot line={FOOT_LOCAL} />
      {attempts.length > 0 && (
        <section className={ic.tries} aria-labelledby="tries-h">
          <div className={ic.triesHead}>
            <h2 id="tries-h">이번 시도</h2>
          </div>
          <ol>
            {attempts.map((a) => (
              <li key={a.id} data-ok={a.ok || undefined}>
                <TryMark ok={a.ok} okText="본보기와 같은 방향" />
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

/** 한 묶음의 수업 타일: 그 수업이 보여 주는 그림을 민트 면에 크게, 이름은 한 줄 */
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

/**
 * 처음이라면 이렇게 해요(다섯 수업 모두, 같은 자리). 예전에 '?' 안에 숨어 있던 기준 설명도 마지막 줄로 옮겼다.
 * 판정이 아니라는 고지와 녹음 안내는 결과 바로 아래 고지 한 줄(Foot)이 늘 말한다.
 */
const HOW: Record<string, ReactNode[]> = {
  S1: [
    <>휴대폰이나 마이크를 입에서 <b>한 뼘(약 30cm)</b> 떼요.</>,
    <>단추를 누르면 <b>3초 동안</b> 주변 소리를 재요. 그동안 조용히 기다려요.</>,
    '위의 말을 평소처럼 두세 번 읽어요. 내 목소리 선이 띠 안을 지나면 알맞은 크기예요.',
    '크기는 이 기기 마이크로 재서 기기마다 조금 달라요. 주변이 시끄러우면 조용한 곳에서 해 주세요.',
  ],
  S2: [
    <>본보기에서 <b>네? 질문</b>이나 <b>네. 대답</b>을 골라요.</>,
    '단추를 누르고 고른 말을 한 번 말해요. 말이 끝나면 내 선이 본보기 위에 그려져요.',
    '질문은 끝을 올리고, 대답은 끝을 내려요. 내 선의 끝이 띠를 따라가면 돼요.',
    '말의 첫 부분을 기준으로 끝이 오르는지 내리는지만 봐요.',
  ],
  S3: [
    <>문장을 고르고, 처음에는 <b>천천히 고르게</b>로 해요.</>,
    '숫자 3, 2, 1 뒤에 칸이 하나씩 켜질 때 그 음절을 말해요.',
    '옅은 보라 막대가 본보기 박자, 진한 보라 막대가 내 음절이에요.',
    <>익숙해지면 <b>자연 리듬</b>으로 바꿔요. 낱말 끝 음절을 조금 길게, 끊지 않고 이어 말해요.</>,
    '소리 크기가 높아지는 곳을 음절로 세요. 빠르게 이어진 두 음절은 하나로 잡힐 수 있어요.',
  ],
  S4: [
    '위에서 모음을 골라요. 단추 옆 한 줄이 입 모양 요령이에요.',
    <>단추를 누르고 그 모음을 <b>2초 동안</b> 길게 이어서 내요.</>,
    '작은 점들이 소리 나는 동안의 자리, 큰 보라 점 ‘나’가 이번 소리예요. 점선 범위 쪽으로 가 보세요.',
    '지도에서 아래로 갈수록 입을 더 벌린 소리, 오른쪽으로 갈수록 혀가 뒤로 간 소리예요.',
    '모음의 자리는 사람마다 달라요. 범위는 표준어 성인 화자 연구의 평균을 반올림한 대략값이라, 범위 밖이어도 잘 알아듣는 발음일 수 있어요. 어린이 목소리는 범위보다 높게 나와요.',
  ],
  S5: [
    '위에서 묶음을 고르고, 문장을 넘겨 가며 읽어요.',
    '단추를 누르고 문장을 끝까지 읽어요. 말이 끝나면 저절로 멈춰요.',
    '선은 내 높낮이, 막대는 내 크기예요. 막대가 띠 안에 들면 알맞은 크기예요.',
    '참고 점수는 앱이 문장을 알아들은 만큼 칸이 차요. 사람은 앱보다 더 잘 알아들을 수 있어요.',
    PRIVACY,
  ],
};

/** 학습 탭 말하기 단계와 같은 순서(S1, S2, S3, S4, 입모양 거울, S5). '다음 수업'은 이 순서의 다음 줄이다 */
const ORDER = SPEAK.flatMap((g) => g.units.map(([id, title, , to]) => ({ id, title, to })));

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
                <h2 id={`speak-g${i}`} className={css.groupHead}>{i + 1}단계 {g.title}</h2>
                <UnitTiles ids={g.units.map((x) => x[0])} label={`${g.title} 수업`} />
              </section>
            ))}
          </motion.div>
          <div className={css.listFoot}><Foot line="발음을 평가하지 않아요. 녹음과 영상은 저장하지 않아요." /></div>
        </div>
      </div>
    );
  }

  // 다음 수업: 학습 탭과 같은 순서의 다음 줄(예전에는 S5 다음이 첫 수업으로 돌아갔다, UX 연구자 3차 채점)
  const next = ORDER[ORDER.findIndex((o) => o.id === u.id) + 1] ?? null;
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
        {HOW[u.id] && <div className={css.how}><How steps={HOW[u.id]!} /></div>}
        <nav className={css.pager} aria-label="다음 수업">
          {next ? (
            <Link to={next.to} viewTransition>
              다음 수업 <b>{next.title}</b><CaretRight size={18} weight="bold" aria-hidden />
            </Link>
          ) : (
            // 마지막 수업: 처음으로 돌아가지 않고 단계 목록으로
            <Link to="/practice?track=speak" viewTransition>
              <b>말하기 단계 보기</b><CaretRight size={18} weight="bold" aria-hidden />
            </Link>
          )}
        </nav>
      </div>
    </div>
  );
}
