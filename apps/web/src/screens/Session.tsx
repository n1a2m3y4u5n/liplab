import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../components/ui/useCalm';
import { ProgressTicks } from '../components/ui/ProgressTicks';
import { contrastPoint, practiceActions, practiceStore, targetPhoneme } from '../state/practice';
import { PHONEMES, bandOf } from '../data/phonemes';
import { profileStore } from '../state/profile';
import { SEGMENT_LABEL, todayPlan } from '../session/plan';
import { buildDeck, deckSeed } from '../session/deck';
import { josa } from '../lib/josa';
import { ArrowClockwise, ArrowRight, Ear, Play, Question, SpeakerHigh, X } from '@phosphor-icons/react';
import { Segmented } from '../components/ui/Segmented';
import { NOT_CARE } from '../listen/notice';
import { sessionPrefs } from '../session/prefs';
import { pauseSignal } from '../session/pause';
import type { WithUnsure } from '../session/unsure';
import { Waveform } from '../components/Waveform';
import { audioContext, envelope, haptic, load, play, unlock, type Playback } from '../audio/engine';
import { mixInNoise } from '../audio/mix';
import { alignPair } from '../audio/align';
import { ssnBuffer } from '../audio/ssn';
import { weightedSnr } from '@liplab/engine';
import { clipUrl, useSession, type Item } from '../session/useSession';
import { AddedNote } from '../components/session/SettingsSheet';
import { LowHighStrip } from '../components/session/LowHighStrip';
import css from './Session.module.css';

/** What the learner can SEE on the speaker's face (they watch, not speak), and plainly when it is not visible. */
const LIP_HINT: Record<string, string> = {
  ㅏ: '입이 위아래로 크게 벌어지는 게 보여요. 턱이 가장 많이 내려가요.',
  ㅣ: '입꼬리가 옆으로 당겨지고 위아래 이가 거의 맞닿아 보여요.',
  ㅜ: '입술이 동그랗고 작게 모여 앞으로 나와요. ㅗ보다 구멍이 작아요.',
  ㅗ: '입술이 동그랗게 모이지만 ㅜ보다 구멍이 조금 커요.',
  ㅅ: '이가 살짝 보이고 입술은 편안해요. 바람이 길게 새는 소리예요.',
  ㅆ: 'ㅅ과 모양이 같아요. 입으로는 구별이 어렵고, 더 짧고 단단한 소리로 알아요.',
  ㅈ: '이가 살짝 보이고 입술이 아주 조금 앞으로 나와요. ㅅ보다 시작이 짧게 끊겨요.',
  ㅉ: 'ㅈ과 모양이 같아요. 입으로는 구별이 어렵고, 더 짧고 단단한 소리로 알아요.',
  ㅊ: 'ㅈ과 모양이 같아요. 입으로는 구별이 어렵고, 시작할 때 바람이 센 소리로 알아요.',
  ㅂ: '두 입술이 닫혔다가 열리는 게 보여요.',
  ㅍ: 'ㅂ처럼 두 입술이 닫혔다 열려요. 모양은 같고, 바람이 센 소리로 구별해요.',
  ㄷ: '입술은 열려 있고, 혀끝이 윗니 뒤에 닿는 게 살짝 보일 수 있어요.',
  ㅌ: 'ㄷ과 모양이 같아요. 입으로는 구별이 어렵고, 바람이 센 소리로 알아요.',
  ㄱ: '입술 모양이 거의 변하지 않아요. 혀 뒤쪽에서 나는 소리라 입으로는 잘 안 보여요.',
  ㄲ: 'ㄱ처럼 입으로는 잘 안 보여요. 짧고 단단한 소리로 알아요.',
  ㅋ: 'ㄱ처럼 입으로는 잘 안 보여요. 바람이 센 소리로 알아요.',
  ㄴ: '입술은 열린 채 혀끝이 윗니 뒤에 붙어요. 입술이 닫히지 않는 게 ㅁ과 달라요.',
  ㄹ: '입술은 열려 있고, 혀끝이 위로 가볍게 튕기는 게 보일 수 있어요.',
  ㅁ: '두 입술이 붙는 게 보여요. 받침이면 소리가 끝날 때 입이 닫혀요.',
  ㅇ: '입술이 열린 채로 끝나요. 입이 닫히지 않는 게 ㅁ과 달라요.',
};

type Clip = { buf: AudioBuffer; env: number[] };

type Band = ReturnType<typeof bandOf>;
const HZ = new Map(PHONEMES.map((p) => [p.id, p.hz]));
const HZ_BY_LABEL = new Map(PHONEMES.map((p) => [p.label, p.hz]));
/**
 * The app's first rule: colour is frequency. An item is coloured by the sound that tells its options apart
 * (ㅗ/ㅜ warm-up → low coral, ㅅ/ㅈ/ㅊ → high iris), not by the day's step (critique r2 P1-1).
 */
function itemBand(answer: string, options: string[], fallback: Band): Band {
  const id = targetPhoneme(answer, options);
  const hz = id ? HZ.get(id) : undefined;
  return hz ? bandOf(hz) : fallback;
}
const jamoBand = (jamo: string, fallback: Band): Band => {
  const hz = HZ_BY_LABEL.get(jamo);
  return hz ? bandOf(hz) : fallback;
};

/** 보기마다 서로 다른 소리(자모), 음절 수 차이는 뺀다 */
const optionsJamo = (options: string[]) =>
  [...new Set(options.map((o) => contrastPoint(o, options)).filter((p) => p && p.pos !== '음절 수').map((p) => p!.jamo))];

/** The masker for noisy items: speech-shaped noise generated on the device (no file to ship or fetch). */
function useNoise(on: boolean) {
  const [buf, setBuf] = useState<AudioBuffer | null>(null);
  useEffect(() => {
    if (on) setBuf(ssnBuffer(audioContext()));
  }, [on]);
  return buf;
}

function useClip(text: string | undefined, voice: Item['voice'] | undefined) {
  const [clip, setClip] = useState<Clip | null>(null);
  useEffect(() => {
    setClip(null);
    if (!text || !voice) return;
    const url = clipUrl(text, voice);
    if (!url) return;
    let live = true;
    load(url).then((buf) => live && setClip({ buf, env: envelope(buf, 36) })).catch(() => {});
    return () => { live = false; };
  }, [text, voice]);
  return clip;
}

function CheckMark() {
  return (
    <svg viewBox="0 0 24 24" className={css.check} aria-hidden>
      <motion.path
        d="M5 12.5l4.2 4.2L19 7"
        fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
      />
    </svg>
  );
}

/** 잡음 단계 이름: 말소리가 잡음보다 얼마나 큰지(데시벨)를 세 칸으로. 적응형 추적이 움직이는 값을 그대로 따라간다 */
const noiseStep = (snr: number) => (snr >= 10 ? '작게' : snr >= 4 ? '중간' : '크게');

/**
 * 잡음 칩: 말소리·잡음 두 막대를 실제 크기 비율로 그리고(+15면 잡음 막대가 가늘다, 0이면 같다), 단계 이름과 숫자를 한 줄로.
 * 단위는 한국어로 쓴다('데시벨', 결정 0020 영어 금지).
 */
function SnrLabel({ snr }: { snr: number }) {
  const n = Math.abs(Math.round(snr));
  const ratio = Math.pow(10, -Math.abs(snr) / 20); // 작은 쪽의 높이(큰 쪽 대비)
  const speechH = snr >= 0 ? 1 : ratio;
  const noiseH = snr >= 0 ? ratio : 1;
  return (
    <span className={css.chip} data-k="noise">
      <span className={css.snrBars} aria-hidden>
        <i style={{ ['--h' as string]: Math.max(0.12, speechH).toFixed(2) }} />
        <i data-noise style={{ ['--h' as string]: Math.max(0.12, noiseH).toFixed(2) }} />
      </span>
      <span>‘쉬’ 잡음 {noiseStep(snr)}, {n === 0 ? '말소리와 같은 크기' : <>말소리가 <span className="num">{n}</span>데시벨 {snr > 0 ? '더 커요' : '더 작아요'}</>}</span>
    </span>
  );
}

const VOICE_NAME = (v: string) => `${v.startsWith('f') ? '여성' : '남성'} ${v.slice(1)}`;
/** 빠르기: 독화 화면과 같은 고르기, 앱 어디서나 '천천히 | 보통' 순서 */
const RATES = [
  { value: 0.8 as const, label: '천천히' },
  { value: 1 as const, label: '보통' },
];

/** A few words under the compare view for what to look and listen for in the marked stretch. */
function diffCue(pos: '첫소리' | '모음' | '받침' | '음절 수', a: string, b: string): string {
  const pair = [a, b];
  if (pos === '첫소리') {
    if (pair.some((j) => j && 'ㅆㅉㄲㄸㅃ'.includes(j))) return '첫소리, 짧고 단단한 시작';
    if (pair.some((j) => j && 'ㅊㅍㅌㅋ'.includes(j))) return '첫소리, 터지는 바람의 세기';
    if (pair.every((j) => j && 'ㅅㅈ'.includes(j))) return '첫소리, 바람 소리의 길이';
    return '첫소리, 소리가 시작되는 부분';
  }
  if (pos === '모음') return '모음, 가운데 울림의 모양';
  if (pos === '받침') return '받침, 소리가 끝나는 부분';
  return '소리의 수';
}

/** The plan is fixed when the screen opens, so recording the finished session can't reshuffle the deck. */
function useTodayDeck() {
  // ?step=<사다리 id>: 학습 탭에서 고른 듣기 단계(결정 0018)
  const [params] = useSearchParams();
  const pick = params.get('step');
  // ?min=5: 목표를 채운 날의 '5분 더'는 설정 길이와 상관없이 5분(12문항)
  const extra = params.get('min') === '5';
  return useState(() => {
    const sessions = practiceStore.get().sessions;
    const profile = profileStore.get();
    const plan = todayPlan(extra ? { ...profile, minutes: 5 } : profile, sessions, Date.now(), pick);
    return { plan, deck: buildDeck(plan, sessions, deckSeed(Date.now(), sessions)) };
  })[0];
}

/** The shared tick ruler: a wider gap after the warm-up and before the close; sound-only retests carry a hole. */
const SEG_GROUP: Record<string, number> = { warm: 0, core: 1, review: 1, close: 2 };
function Ticks({ deck, index }: { deck: { key: string; seg: string; retest?: boolean }[]; index: number }) {
  return (
    <ProgressTicks
      total={deck.length}
      index={index}
      label="연습 진행"
      groups={deck.map((d) => SEG_GROUP[d.seg] ?? 1)}
      marked={(i) => !!deck[i]?.retest}
      keys={deck.map((d) => d.key)}
      addedText={(n) => `놓친 소리 ${n}개가 조금 뒤에 소리만으로 다시 나와요`}
      addedPill={false}
    />
  );
}

/** A link to /session/today can reach someone who never set up (critique r2 P2). Practice is built from their
 *  answers, so they go to the welcome screen first, which says why in one line. */
export function Session() {
  const onboarded = profileStore.use((s) => s.onboarded);
  if (!onboarded) return <Navigate to="/welcome?from=practice" replace />;
  return <SessionRun />;
}

function SessionRun() {
  const { plan, deck } = useTodayDeck();
  const s = useSession(deck);
  const nav = useNavigate();
  const reduce = useCalm();
  const [rate, setRate] = useState<1 | 0.8>(1);
  // 잡음 끄기(이번 연습만): 적응형 잡음 추적과 부딪히지 않게, 끈 동안은 조용히 들려주고 잡음 단계를 움직이지 않는다
  const [quietOnly, setQuietOnly] = useState(false);
  // 쉬어 가기 신호(session/pause, 학습과학 3차 채점 8번): 'ask' 묻는 중, 'on' 보고도 이어 함. 한 연습에 한 번만 묻는다.
  // 이어 한 때(pausedAt) 뒤의 오답은 학습자 모델이 절반만 믿는다(session/unsure, listen/learner TIRED_WEIGHT)
  const [pause, setPause] = useState<'none' | 'ask' | 'on'>('none');
  const pausedAt = useRef<number | null>(null);
  const numberKeys = sessionPrefs.use((p) => p.numberKeys);
  const playRef = useRef<HTMLButtonElement>(null);
  const [pb, setPb] = useState<Playback | null>(null);
  const [playing, setPlaying] = useState(false);
  const [plays, setPlays] = useState(0);
  const [panel, setPanel] = useState<'none' | 'compare' | 'lips'>('none');
  const [cmp, setCmp] = useState<{ a: Playback | null; b: Playback | null; on: 'a' | 'b' | null }>({ a: null, b: null, on: null });
  const stopRef = useRef<() => void>(() => {});
  const cmpRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  const item = s.item;
  // 쉬어 가는 짝의 복습 문항: 보기가 모두 쉬어 가는 묶음 안에 있다
  const restingNow = !!item && item.seg === 'review' && !item.retest && (plan.resting ?? []).some((r) => item.options.every((o) => r.set.includes(o)));
  const setHinted = s.setHinted;
  useEffect(() => { if (restingNow) setHinted(true); }, [item?.key, restingNow, setHinted]);
  const quiet = useClip(item?.answer, item?.voice);
  const noiseBuf = useNoise(!!plan.noise);
  // noise level: the engine's weighted up-down, carried through the session from the plan's start point
  const snrRef = useRef(plan.noise?.state ?? null);
  const [mixed, setMixed] = useState<(Clip & { key: string; snr: number; floor: number[] }) | null>(null);
  useEffect(() => {
    if (!item?.noisy || !quiet || !noiseBuf || !snrRef.current) return;
    const snr = snrRef.current.level;
    const m = mixInNoise(audioContext(), quiet.buf, noiseBuf, snr);
    setMixed({ buf: m.buf, env: m.env, floor: m.floor, key: item.key, snr });
  }, [item?.key, item?.noisy, quiet, noiseBuf]);
  const noisyNow = !!item?.noisy && !!plan.noise && !quietOnly;
  const clip = noisyNow ? (mixed?.key === item?.key ? mixed : null) : quiet;
  // 견줄 소리: 틀렸으면 고른 답, '모르겠어요'면 정답 곁의 다른 보기(보기가 둘이면 바로 그 짝)
  const other = s.phase === 'answered-retry' ? s.picked : s.phase === 'answered-unsure' && item ? item.options.find((o) => o !== item.answer) ?? null : null;
  const pickedClip = useClip(other ?? undefined, item?.voice);
  // compare view: both clean clips on one time axis, aligned where the vowel starts, with the stretch that differs
  const diffPos = item && other ? contrastPoint(item.answer, item.options)?.pos ?? null : null;
  const aligned = useMemo(
    () => (quiet && pickedClip ? alignPair(quiet.buf.getChannelData(0), quiet.buf.sampleRate, pickedClip.buf.getChannelData(0), pickedClip.buf.sampleRate, diffPos, 40) : null),
    [quiet, pickedClip, diffPos],
  );

  useEffect(() => { setPlays(0); setPanel('none'); setPb(null); setCmp({ a: null, b: null, on: null }); }, [item?.key]);
  // 새 문항이 뜨면 포커스를 재생 단추로(접근성 2차 채점: '다음' 뒤 포커스가 BODY로 떨어졌다, WCAG 2.4.3).
  // 단추는 소리를 받는 동안에도 disabled가 아니라 aria-disabled라서 포커스를 잃지 않는다
  useEffect(() => { playRef.current?.focus({ preventScroll: true }); }, [item?.key]);
  // 휴대폰: 아래에 뜬 시트의 실제 높이만큼만 쪽 아래를 비워, 보기 칸이 시트 바로 위까지 차게 한다(빈 띠 없이)
  const answeredNow = s.phase !== 'ready';
  useEffect(() => {
    const el = sheetRef.current;
    const page = pageRef.current;
    if (!answeredNow || !el || !page) return;
    const ro = new ResizeObserver(() => page.style.setProperty('--sheet-h', `${Math.round(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      page.style.removeProperty('--sheet-h');
    };
  }, [answeredNow, item?.key]);
  /**
   * 지금까지 한 것을 연습 기록에 남긴다: 끝까지 했을 때, '여기서 끝내기', 닫기(×의 '지금까지 한 건 저장돼요'가 참이
   * 되게). `partial`이면 고른 답이 하나도 없을 때 남기지 않는다(서버 기록은 고른 답이 하나 이상이어야 받는다).
   */
  const save = useCallback((partial: boolean): string | null => {
    if (partial && !s.outcomes.some((o) => !o.unsure)) return null;
    // the session goes into the local practice log first; Done reads it back by id (survives reload)
    const id = `s${s.startedAt.toString(36)}`;
    const entry: WithUnsure = {
      id,
      unit: plan.step.id,
      title: plan.step.title,
      focus: plan.step.focus,
      startedAt: s.startedAt,
      endedAt: Date.now(),
      effort: null,
      trials: s.outcomes.filter((o) => !o.unsure).map((o) => ({ at: o.at, contrast: o.contrast, options: o.options, answer: o.answer, picked: o.picked, correct: o.picked === o.answer, retest: o.retest, hinted: o.hinted, ms: Math.round(o.ms), voice: o.voice, ...(o.snr !== undefined ? { snr: o.snr } : {}) })),
      // '모르겠어요'는 오답과 따로, 이 기기에만 남긴다(session/unsure)
      unsure: s.outcomes.filter((o) => o.unsure).map((o) => ({ at: o.at, answer: o.answer, options: o.options, voice: o.voice, contrast: o.contrast, ...(o.snr !== undefined ? { snr: o.snr } : {}) })),
      ...(pausedAt.current !== null ? { pausedAt: pausedAt.current } : {}),
    };
    practiceActions.record(entry);
    return id;
  }, [s.outcomes, s.startedAt, plan]);
  useEffect(() => {
    if (!s.done) return;
    const id = save(false)!;
    nav('/session/today/done', { state: { logId: id }, viewTransition: true, replace: true });
  }, [s.done, nav, save]);
  const endHere = useCallback(() => {
    const id = save(true);
    if (id) nav('/session/today/done', { state: { logId: id }, viewTransition: true, replace: true });
    else nav('/', { viewTransition: true });
  }, [save, nav]);
  // 최근 문항이 앞보다 크게 떨어지고 느려지면 한 번 묻는다(답한 뒤 '다음'을 누르면 질문 위에 뜬다)
  useEffect(() => {
    if (pause === 'none' && pauseSignal(s.outcomes)) setPause('ask');
  }, [s.outcomes, pause]);
  const keepGoing = useCallback(() => {
    pausedAt.current ??= Date.now();
    setPause('on');
    playRef.current?.focus({ preventScroll: true });
  }, []);

  const playTarget = useCallback(async () => {
    if (!clip) return;
    await unlock();
    stopRef.current();
    const p = play(clip.buf, { rate });
    stopRef.current = p.stop;
    setPb(p); setPlaying(true); setPlays((n) => n + 1);
    haptic('tap');
    await p.done;
    setPlaying(false);
  }, [clip, rate]);

  const compare = useCallback(async () => {
    if (!quiet || !pickedClip) return;
    await unlock();
    setPanel('compare');
    // comparison always plays the clean recordings: the difference is learned in quiet, then tried in noise
    for (const k of ['a', 'b', 'a', 'b'] as const) {
      const buf = k === 'a' ? quiet.buf : pickedClip.buf;
      const p = play(buf, { rate: 0.9 });
      stopRef.current = p.stop;
      setCmp((c) => ({ ...c, [k]: p, on: k }));
      await p.done;
      await new Promise((r) => setTimeout(r, 380));
    }
    setCmp((c) => ({ ...c, on: null }));
  }, [quiet, pickedClip]);

  /**
   * `opt` null = '모르겠어요'. 잡음 단계는 모르겠어요도 못 맞힘으로 움직인다: 어려운 잡음에서 모르겠어요만 누르면 잡음이
   * 그대로였다(언어재활사 3차 채점 1번). 쉬어 가기를 묻는 중에 답하면 이어 하는 것으로 읽는다.
   */
  const choose = useCallback((opt: string | null) => {
    if (s.phase !== 'ready') return;
    if (plays === 0) return;
    stopRef.current();
    const snr = noisyNow && mixed ? mixed.snr : undefined;
    s.answer(opt, snr);
    if (snr !== undefined && !item?.retest && snrRef.current) snrRef.current = weightedSnr(snrRef.current, opt !== null && opt === item?.answer ? 1 : 0);
    if (pause === 'ask') {
      pausedAt.current ??= Date.now();
      setPause('on');
    }
    haptic(opt === item?.answer ? 'success' : 'retry');
  }, [s, plays, item, noisyNow, mixed, pause]);

  // keyboard: space = play, 1..n = choose, enter = next
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!item || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      // 단추·입력에 포커스가 있으면 Space·Enter는 그 단추가 맡는다(접근성 검토 2026-12-09: '다음'에서 Enter 한 번에
      // 두 문항이 넘어가고, Space가 눌린 단추 대신 소리를 재생했다. WCAG 2.1.1)
      const target = e.target as HTMLElement | null;
      const own = target?.closest?.('button, a, input, textarea, select, [role="button"], [role="radio"], [role="tab"], [role="switch"], [contenteditable="true"]');
      if (own && (e.key === ' ' || e.key === 'Enter')) return;
      if (e.key === ' ' && s.phase === 'ready') { e.preventDefault(); playTarget(); }
      // 숫자 키: 켜 두었을 때만. 글자 칸·고르기(빠르기 등)·스위치·링크에 포커스가 있으면 그쪽이 먼저(WCAG 2.1.4)
      const busy = target?.closest?.('a, input, textarea, select, [role="radio"], [role="tab"], [role="switch"], [contenteditable="true"]');
      const n = Number(e.key);
      if (numberKeys && !busy && n >= 1 && n <= item.options.length) choose(item.options[n - 1]!);
      if (e.key === 'Enter' && s.phase !== 'ready') s.next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, s, playTarget, choose, numberKeys]);

  if (!item) return null;

  const band = itemBand(item.answer, item.options, plan.step.freq);
  const pickedBand = other ? itemBand(other, item.options, band) : band;
  const point = contrastPoint(item.answer, item.options);
  const target = point?.pos === '음절 수' ? '' : point?.jamo ?? '';
  const pickedPoint = other ? contrastPoint(other, item.options) : null;
  const pickedJamo = pickedPoint?.pos === '음절 수' ? '' : pickedPoint?.jamo ?? '';
  // the sounds that tell this item's options apart, for the ruler by the answers
  const optionJamo = [...new Set(item.options.map((o) => contrastPoint(o, item.options)).filter((p) => p && p.pos !== '음절 수').map((p) => p!.jamo).filter((j) => HZ_BY_LABEL.has(j)))];

  // the two sounds of a miss on the low-to-high strip: on a phone the strip lives only here (critique 2026-12-09)
  // 쉬어 가는 짝 힌트에 보일 글자: 보기마다 다른 소리
  const restJamo = restingNow ? optionsJamo(item.options) : [];
  const missJamo = [target, pickedJamo].filter((j, i, a) => j && HZ_BY_LABEL.has(j) && a.indexOf(j) === i);
  const answered = answeredNow;
  const unsureNow = s.phase === 'answered-unsure';
  // 오늘 이 연습에서 번갈아 쓰는 목소리 수(덱 전체)
  const voices = new Set(s.deck.map((d) => d.voice)).size;
  const lay = reduce ? false : true;
  const layT = { duration: 0.34, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div ref={pageRef} className={css.page} data-sheet={answered || undefined} data-keys={numberKeys ? undefined : 'off'}>
      <header className={css.top}>
        {/* 닫아도 지금까지 고른 답은 기록에 남는다(단원·독화 연습과 같다). 이름의 '저장돼요'가 참이 되게 */}
        <Link to="/" className={css.close} aria-label="연습 그만하기 (지금까지 한 건 저장돼요)" onClick={() => save(true)}><X size={24} weight="bold" /></Link>
        <Ticks deck={s.deck} index={s.index} />
        <span className={css.seg}>{SEGMENT_LABEL[item.seg]}</span>
        <AddedNote total={s.deck.length} text="놓친 소리가 조금 뒤에 소리만으로 다시 나와요" />
      </header>

      <main className={css.main} data-answered={answered || undefined}>
        <div className={css.colPad}>
          <motion.div layout={lay} transition={layT} className={css.pad} data-playing={playing || undefined}>
            <div className={css.playSpot}>
              <motion.button
                ref={playRef}
                type="button"
                layout={lay}
                className={css.play}
                onClick={playTarget}
                aria-disabled={!clip || undefined}
                whileTap={reduce ? undefined : { scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 520, damping: 38, layout: layT }}
                aria-label={plays === 0 ? '소리 듣기' : '다시 듣기'}
              >
                {plays === 0 ? <Play size={54} weight="fill" /> : <ArrowClockwise size={50} weight="bold" />}
              </motion.button>
              <motion.div layout={lay ? 'position' : false} transition={layT} className={css.playText}>
                <p className={css.playCap} aria-hidden>{!clip ? '소리 준비 중' : plays === 0 ? '눌러서 들어요' : '한 번 더 듣기'}</p>
                {/* 지금 목소리와 잡음을 한 줄로: '여성 1'만 보여서 목소리 하나, 잡음 없음으로 읽혔다(인공와우 사용자 2차 채점) */}
                <p className={css.voice}>
                  <span className={css.chip}><SpeakerHigh size={18} aria-hidden /><span>기계 생성 음성, {VOICE_NAME(item.voice)}</span></span>
                  {voices > 1 && <span className={css.chip}><span>목소리 <span className="num">{voices}</span>명 번갈아</span></span>}
                  {noisyNow && mixed ? <SnrLabel snr={mixed.snr} /> : <span className={css.chip}>{plan.noise && item.noisy && quietOnly ? '조용한 곳, 잡음 끔' : '조용한 곳'}</span>}
                </p>
              </motion.div>
            </div>
            {/* 소리 모양은 한 번 들은 뒤에만: 듣기 전의 빈 점줄은 고장처럼 보였다(결정 0020) */}
            {(plays > 0 || answered) && (
              <div className={css.waveWrap}>
                <Waveform env={clip?.env ?? null} noise={noisyNow && clip === mixed ? mixed?.floor : null} playback={pb} band={band} height={84} label={noisyNow ? '지금 들은 소리의 모양. 빗금은 함께 깔린 잡음이에요' : '지금 들은 소리의 모양'} />
              </div>
            )}
            {/* 빠르기는 독화 화면과 같은 고르기(회색 홈, 흰 칩). 잡음 단계(시작점 4)는 '잡음 끄기'로 이번 연습만 끌 수 있다 */}
            <div className={css.controls}>
              <Segmented label="빠르기" value={rate} options={RATES} onChange={setRate} />
              {plan.noise && (
                <button type="button" className={css.quietBtn} aria-pressed={quietOnly} onClick={() => setQuietOnly((q) => !q)}>
                  잡음 끄기
                </button>
              )}
            </div>
          </motion.div>
        </div>

        <div className={css.colAsk}>
          {/* 쉬어 가기(session/pause): 최근 문항이 앞보다 크게 떨어지고 느려졌을 때 한 번만. 다음 문항이 뜬 자리에서 묻는다 */}
          {pause === 'ask' && s.phase === 'ready' && (
            <section className={css.rest} aria-live="polite" aria-label="쉬어 가기">
              <p className={css.restLine}>잠깐 쉬어 갈까요? 여기서 끝내도 지금까지 한 것은 저장돼요.</p>
              <div className={css.restActions}>
                <button type="button" className={css.secondary} onClick={keepGoing}>이어 하기</button>
                <button type="button" className={css.secondary} onClick={endHere}>여기서 끝내기</button>
              </div>
            </section>
          )}
          <motion.div layout={lay ? 'position' : false} transition={layT} className={css.prompt}>
            {item.retest && <span className={css.badge}><ArrowClockwise size={16} weight="bold" aria-hidden />다시 들어 봐요, 소리만</span>}
            <p className={css.ask}>잘 듣고 고르세요</p>
            <h1>어느 소리였어요?</h1>
          </motion.div>
          {/* 쉬어 가는 짝(session/plan restingSets)은 본 연습에서 빠지고, 섞인 복습에서만 입 모양 힌트를 켠 채로 나온다.
              힌트를 본 답이라 익숙해짐 셈에는 절반만 든다(언어재활사 3차 채점 2번) */}
          {restingNow && s.phase === 'ready' && (
            <div className={css.restHint}>
              <p className={css.restWhy}>‘{item.options.join('/')}’{josa(item.options.at(-1)!, '은', '는')} 지금 소리만으로 어려운 짝이라 입 모양과 함께 나와요.</p>
              {restJamo.map((j) => (
                <p key={j}><b className={css.jamo} data-band={jamoBand(j, band)}>{j}</b>{LIP_HINT[j] ?? '입 모양으로는 구별이 어려운 소리예요. 앞뒤 말과 소리로 알아요.'}</p>
              ))}
            </div>
          )}

          <motion.section layout={lay ? 'position' : false} transition={layT} className={css.answers} aria-label="보기">
            <div className={css.options} data-n={item.options.length}>
              {item.options.map((opt, i) => {
                const isPicked = s.picked === opt;
                const isAnswer = opt === item.answer;
                const state = s.phase === 'ready' ? 'idle'
                  : isPicked && isAnswer ? 'correct'
                  : isPicked ? 'retry'
                  : isAnswer && (s.phase === 'answered-retry' || s.phase === 'answered-unsure') ? 'reveal' : 'dim';
                return (
                  <motion.button
                    key={opt}
                    type="button"
                    className={`${css.opt} sq`}
                    data-state={state}
                    data-testanswer={import.meta.env.DEV && isAnswer ? '1' : undefined}
                    disabled={s.phase !== 'ready' || plays === 0}
                    onClick={() => choose(opt)}
                    whileTap={reduce || s.phase !== 'ready' ? undefined : { scale: 0.96 }}
                    data-key={i + 1}
                    aria-keyshortcuts={String(i + 1)}
                  >
                    <span className={css.syl}>{opt}</span>
                    {state !== 'idle' && state !== 'dim' && <span className="visually-hidden">{state === 'correct' ? ', 맞았어요' : state === 'retry' ? ', 고른 답' : ', 정답'}</span>}
                    {state === 'correct' && <CheckMark />}
                    {state === 'retry' && <ArrowClockwise className={css.retryIcon} size={22} weight="bold" aria-hidden />}
                    {state === 'reveal' && <span className={css.revealTag}>정답</span>}
                  </motion.button>
                );
              })}
            </div>
            {/* 모르겠어요: 찍지 않게. 오답이 아니라 '들어 봄'으로 남고, 정답과 다른 보기를 들려준 뒤 소리만으로 다시 나온다.
                다시 듣기 문항에는 없다(그때는 이미 정답을 들었다) */}
            {!item.retest && (s.phase === 'ready' || unsureNow) && (
              <button type="button" className={css.unsure} data-on={unsureNow || undefined} onClick={() => choose(null)} disabled={s.phase !== 'ready' || plays === 0}>
                <Question size={20} weight="bold" aria-hidden /> 모르겠어요
              </button>
            )}
            {plays === 0 && <p className={css.hint}><Ear size={18} aria-hidden /> 먼저 소리를 들어 보세요</p>}
            {optionJamo.length > 1 && <div className={css.freq}><LowHighStrip focus={optionJamo} label={`이 문제의 소리 ${optionJamo.join(', ')}의 높낮이 위치`} /></div>}
            <div className={css.foot}>
              <p className={css.notice}>{NOT_CARE}</p>
              <button type="button" role="switch" aria-checked={numberKeys} className={css.keys} onClick={() => sessionPrefs.set({ numberKeys: !numberKeys })}>
                숫자 키로 고르기 <span className={css.keysState} aria-hidden>{numberKeys ? '켬' : '끔'}</span>
              </button>
            </div>
          </motion.section>

          <AnimatePresence>
            {answered && (
              <motion.aside
                key={item.key}
                ref={sheetRef}
                className={css.sheet}
                data-tone={s.phase === 'answered-correct' ? 'correct' : 'retry'}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 28 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: 16, transition: { duration: 0.16 } }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                aria-live="polite"
              >
                {s.phase === 'answered-correct' ? (
                  <div className={css.sheetBody}>
                    <p className={css.sheetTitle}>맞았어요. <b>‘{item.answer}’</b>{josa(item.answer, '이에요', '예요')}.</p>
                    <p className={css.sheetSub}>{item.retest ? '소리만으로 다시 알아들었어요.' : point?.pos === '음절 수' ? `${point.jamo}을 들었어요.` : point ? `${point.pos} ${point.jamo}${josa(point.jamo, '을', '를')} 들었어요.` : '잘 들었어요.'}</p>
                  </div>
                ) : (
                  <div className={css.sheetBody}>
                    <p className={`${css.sheetTitle} ${css.pickRow}`}>
                      <span className={css.pick} data-k="picked"><small>고른 답</small><b>{unsureNow ? '모르겠어요' : s.picked}</b></span>
                      <span className={css.pick} data-k="answer"><small>정답</small><b>{item.answer}</b></span>
                    </p>
                    <p className={css.sheetSub}>{unsureNow ? '찍지 않아서 좋아요. 정답과 다른 보기를 견줘 듣고, 조금 뒤 소리만으로 한 번 더 나와요.' : '이 문제는 조금 뒤에 소리만으로 한 번 더 나와요.'}</p>

                    <AnimatePresence initial={false}>
                      {panel === 'compare' && (
                        <motion.div className={css.compare} onAnimationComplete={(d) => { if ((d as { height?: unknown }).height === 'auto') cmpRef.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }); }} ref={cmpRef} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>
                          {(['a', 'b'] as const).map((k) => (
                            <div key={k} className={`${css.cmpCard} sq`} data-on={cmp.on === k || undefined} data-k={k}>
                              <span className={css.cmpSyl}>{k === 'a' ? item.answer : other}</span>
                              <span className={css.cmpTag}>{k === 'a' ? '정답' : unsureNow ? '다른 보기' : '고른 답'}</span>
                              <Waveform env={aligned ? aligned[k].env : (k === 'a' ? quiet : pickedClip)?.env ?? null} span={aligned?.[k].span} mark={aligned?.mark} markOn={cmp.on === k} playback={cmp[k]} band={k === 'a' ? band : pickedBand} height={44} />
                            </div>
                          ))}
                          {aligned?.mark && point && (
                            <p className={css.diffCue}><i aria-hidden />여기가 달라요: {diffCue(point.pos, target, pickedJamo)}</p>
                          )}
                          {missJamo.length > 1 && (
                            <div className={css.cmpFreq}><LowHighStrip focus={missJamo} label={`${missJamo.join(', ')}의 높낮이 위치`} /></div>
                          )}
                        </motion.div>
                      )}
                      {panel === 'lips' && (
                        <motion.div className={css.lips} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                          {target ? (
                            <p><b className={css.jamo} data-band={jamoBand(target, band)}>{target}</b>{LIP_HINT[target] ?? '입 모양으로는 구별이 어려운 소리예요. 앞뒤 말과 소리로 알아요.'}</p>
                          ) : (
                            <p>소리가 몇 번 나는지 입이 열리고 닫히는 횟수로 세어 보세요. ‘{item.answer}’{josa(item.answer, '은', '는')} {item.answer.length}번이에요.</p>
                          )}
                          {pickedJamo && pickedJamo !== target && LIP_HINT[pickedJamo] && <p><b className={css.jamo} data-band={jamoBand(pickedJamo, band)}>{pickedJamo}</b>{LIP_HINT[pickedJamo]}</p>}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className={css.sheetActions}>
                      <button type="button" className={css.secondary} onClick={compare} disabled={!pickedClip || cmp.on !== null}>
                        <Ear size={20} aria-hidden /> 두 소리 비교하기
                      </button>
                      <button type="button" className={css.secondary} onClick={() => { s.setHinted(true); setPanel('lips'); }}>
                        입모양 힌트
                      </button>
                    </div>
                  </div>
                )}
                <button type="button" className={`${css.next} sq`} onClick={s.next} autoFocus>
                  다음 <ArrowRight size={20} weight="bold" aria-hidden />
                </button>
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
