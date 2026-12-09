import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../../../components/ui/useCalm';
import { ArrowRight, Ear, Pause, Play } from '@phosphor-icons/react';
import { haptic, play, unlock } from '../../../audio/engine';
import { LingStrip } from '../../../components/onboarding/LingStrip';
import { SilenceHelper } from '../../../components/onboarding/SilenceHelper';
import { LING, checkStore, comfortGainDb, useCheck, type LingSound } from '../../../components/onboarding/checkStore';
import { LING_VOICES, activeRms, audioRunning, loadText, synthLing } from '../../../components/onboarding/checkAudio';
import { josa } from '../../../lib/josa';
import { profileStore } from '../../../state/profile';
import { Pad, StageHead, TrialTicks, finishCheck, sleep, useSilenceGuard, type StageProps } from './common';
import css from '../Check.module.css';

type Trial = { k: LingSound | 'catch' };
type Result = { k: LingSound | 'catch'; hit: boolean; fa: boolean };
const WINDOW_MS = 2600;
const TOTAL = 14;

/** 6 sounds × 2 + 2 silent catch trials; never the same sound twice in a row, never a catch first. */
function buildTrials(): Trial[] {
  const base: Trial[] = [...LING, ...LING].map((k) => ({ k }) as Trial).concat([{ k: 'catch' }, { k: 'catch' }]);
  for (let a = 0; a < 400; a++) {
    const t = [...base].sort(() => Math.random() - 0.5);
    if (t[0].k !== 'catch' && t.every((x, i) => i === 0 || x.k !== t[i - 1].k)) return t;
  }
  return base;
}

export function Detect({ onDone, onProgress }: StageProps) {
  const reduce = useCalm();
  const [phase, setPhase] = useState<'intro' | 'run' | 'done'>('intro');
  const [count, setCount] = useState(0);
  const [win, setWin] = useState<number | null>(null); // window id while open
  const [pressed, setPressed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const ling = useCheck((s) => s.ling);
  const fa = useCheck((s) => s.falseAlarms);

  const bufs = useRef<Partial<Record<LingSound, AudioBuffer>>>({});
  const queue = useRef<Trial[]>([]);
  const results = useRef<Result[]>([]);
  const t0 = useRef(0);
  const pressAt = useRef<number | null>(null);
  const hold = useRef(false); // paused or helper open
  const alive = useRef(true);
  const guard = useSilenceGuard();
  const { report, blocked } = guard;

  useEffect(() => { hold.current = paused || !!guard.open; }, [paused, guard.open]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []); // re-arm: StrictMode mounts twice

  // load 아·우·이 (recorded) and build 쉬·스·음 (synthesized, see checkAudio.ts)
  useEffect(() => {
    let live = true;
    Promise.all((['아', '우', '이'] as const).map((s) => loadText(s, LING_VOICES).then((b) => [s, b] as const)))
      .then((pairs) => {
        if (!live) return;
        for (const [s, b] of pairs) bufs.current[s] = b;
        const ref = activeRms(bufs.current['아']!);
        bufs.current['쉬'] = synthLing('쉬', ref);
        bufs.current['스'] = synthLing('스', ref);
        bufs.current['음'] = synthLing('음', ref);
        setReady(true);
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  const finishStage = useCallback(() => {
    const hits = Object.fromEntries(LING.map((s) => [s, 0])) as Record<LingSound, number>;
    let falseAlarms = 0;
    for (const r of results.current) {
      if (r.k === 'catch') falseAlarms += r.fa ? 1 : 0;
      else if (r.hit) hits[r.k] += 1;
    }
    // with any false alarm, a sound only counts as noticed if it was noticed both times
    const need = falseAlarms > 0 ? 2 : 1;
    const detected = LING.filter((s) => hits[s] >= need).length;
    checkStore.set({ ling: hits, falseAlarms });
    profileStore.set((s) => ({ check: { ...s.check, detected } }));
    setPhase('done');
  }, []);

  const run = useCallback(async () => {
    const gainDb = comfortGainDb();
    while (queue.current.length && alive.current) {
      if (hold.current) { await sleep(150); continue; }
      setWin(null);
      await sleep(1000 + Math.random() * 900);
      if (hold.current || !alive.current) continue;
      await unlock().catch(() => {});
      if (!audioRunning()) { hold.current = true; blocked(); continue; }

      const t = queue.current[0];
      const onset = t.k === 'catch' ? null : 250 + Math.random() * 650;
      pressAt.current = null;
      setPressed(false);
      t0.current = performance.now();
      setWin(t0.current);
      haptic('tap'); // same cue for sound and silent trials: the window, not the sound
      if (onset !== null) {
        await sleep(onset);
        if (!alive.current) return;
        play(bufs.current[t.k as LingSound]!, { gainDb });
      }
      await sleep(Math.max(0, WINDOW_MS - (performance.now() - t0.current)));
      if (!alive.current) return;
      setWin(null);
      queue.current.shift();
      const pt = pressAt.current;
      if (t.k === 'catch') {
        results.current.push({ k: 'catch', hit: false, fa: pt !== null });
      } else {
        const hit = pt !== null && pt >= onset!;
        results.current.push({ k: t.k, hit, fa: false });
        if (report(!hit)) {
          // three misses in a row: put those three back, untouched, and wait for the helper
          hold.current = true;
          const back: Trial[] = [];
          for (let i = results.current.length - 1; i >= 0 && back.length < 3; i--) {
            if (results.current[i].k !== 'catch') back.unshift({ k: results.current.splice(i, 1)[0].k });
          }
          queue.current.unshift(...back);
        }
      }
      setCount(results.current.length);
      onProgress(results.current.length / TOTAL);
    }
    if (alive.current && !queue.current.length) finishStage();
  }, [blocked, report, onProgress, finishStage]);

  const start = () => {
    queue.current = buildTrials();
    results.current = [];
    setCount(0);
    setPhase('run');
    unlock().catch(() => {});
    void run();
  };

  const press = useCallback(() => {
    if (win === null || pressAt.current !== null) return;
    pressAt.current = performance.now() - t0.current;
    setPressed(true);
    haptic('tap');
  }, [win]);

  useEffect(() => {
    if (phase !== 'run') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); press(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, press]);

  if (phase === 'intro') {
    return (
      <div className={css.split}>
        <StageHead
          title="소리가 나면 바로 눌러 주세요"
          why="여섯 소리가 두 번씩 나오고, 소리 없는 때도 두 번 섞여 있어요."
        />
        <div className={css.left}>
          <div className={css.figure}>
            <p className={css.figTitle}>나올 소리와 대략의 높낮이</p>
            <LingStrip />
            <p className={css.small}>아, 우, 이는 기계 생성 음성(여성 1)이고, 쉬, 스, 음은 합성 소리예요.</p>
          </div>
        </div>
        <div className={css.right}>
          <ol className={css.howto}>
            <li>‘듣는 시간’이 시작되면 귀를 기울여요.</li>
            <li>소리가 들리면 <b>들렸어요</b>를 눌러요. 스페이스 키도 돼요.</li>
            <li>소리가 나는 동안에는 파형을 보여 주지 않아요. 눈이 아니라 귀로 찾는 단계라서요. 끝나면 모두 보여 드려요.</li>
          </ol>
          <div className={css.actions}>
            <button type="button" className={`${css.primary} sq`} onClick={start} disabled={!ready}>
              {ready ? <>알아차리기 시작 <span className={css.btnMeta}>약 1분</span></> : '소리 준비 중'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'done') {
    const detected = profileStore.get().check.detected ?? 0;
    const noticed = LING.filter((s) => (ling?.[s] ?? 0) > 0);
    const low = detected <= 2;
    return (
      <div className={css.split}>
        <StageHead
          title={low ? '지금은 소리 알아차리기부터 시작할게요' : '들린 소리를 지도에 옮겼어요'}
          why={low
            ? '오늘은 여기까지 해요. 연습하면서 앱이 시작점을 계속 맞춰 가요.'
            : `${noticed.length ? `알아차린 소리는 ${noticed.join(', ')}${josa(noticed[noticed.length - 1], '이에요', '예요')}` : '알아차린 소리가 없어요'}. 소리가 없을 때 누른 건 2번 중 ${fa ?? 0}번이에요.`}
        />
        <div className={css.left}>
          <div className={css.figure}>
            <LingStrip hits={ling} reveal />
            <div className={css.legendRow}>
              <span><i data-k="on" />들렸어요</span><span><i data-k="off" />이번엔 놓쳤어요</span><span><i data-k="pip" />누른 횟수(2번 중)</span>
            </div>
          </div>
        </div>
        <div className={css.right}>
          <div className={css.figs}>
            <p><b className="num">{detected}<small>/6</small></b>알아차린 소리</p>
            <p><b className="num">{fa ?? 0}<small>/2</small></b>소리 없을 때 누름</p>
          </div>
          <div className={css.actions}>
            {low ? (
              <button type="button" className={`${css.primary} sq`} onClick={() => {
                profileStore.set((s) => ({ check: { ...s.check, discrimination: null, words: null, dinSrt: null } }));
                finishCheck('detect');
                onDone('start');
              }}>시작점 보기</button>
            ) : (
              <>
                <button type="button" className={`${css.primary} sq`} onClick={() => onDone('next')}>
                  다음: 두 소리 구별 <ArrowRight size={20} weight="bold" aria-hidden />
                </button>
                <button type="button" className={css.quiet} onClick={() => { finishCheck('user'); onDone('start'); }}>여기까지 하고 시작점 보기</button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // running
  return (
    <div className={css.split}>
      <StageHead title="소리가 나면 바로 눌러 주세요" why="소리가 날 수도, 안 날 수도 있어요." />
      <div className={css.left}>
        <Pad
          active={win !== null}
          status={<span className={css.listenStatus} data-on={win !== null || undefined} role="status" aria-live="polite">
            {win !== null ? '듣는 시간' : paused ? '멈춤' : '다음을 기다려요'}
          </span>}
          wave={
            // The window is shown identically for sound and silent trials; the sound's shape is revealed after the stage.
            <div className={css.window} data-open={win !== null || undefined} data-testkind={import.meta.env.DEV && win !== null ? queue.current[0]?.k : undefined} aria-hidden>
              <div className={css.windowTicks}>{Array.from({ length: 27 }, (_, i) => <i key={i} data-major={i % 13 === 0 || undefined} />)}</div>
              {win !== null && <div key={win} className={css.windowFill} style={{ animationDuration: `${WINDOW_MS}ms` }} />}
              <span className={`${css.windowLabel} mono`}>{(WINDOW_MS / 1000).toFixed(1)}초</span>
            </div>
          }
          foot={<>아, 우, 이는 기계 생성 음성, 쉬, 스, 음은 합성 소리</>}
        />
      </div>
      <div className={css.right}>
        <TrialTicks total={TOTAL} index={count} label="알아차리기 진행" />
        <motion.button
          type="button"
          className={`${css.heard} sq`}
          data-pressed={pressed || undefined}
          data-open={win !== null || undefined}
          onClick={press}
          whileTap={reduce ? undefined : { scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 520, damping: 38 }}
          aria-label="들렸어요"
        >
          <Ear size={40} weight={pressed ? 'fill' : 'regular'} aria-hidden />
          <span>{pressed ? '눌렀어요' : '들렸어요'}</span>
        </motion.button>
        <button type="button" className={css.quiet} onClick={() => setPaused((v) => !v)}>
          {paused ? <><Play size={18} weight="fill" aria-hidden /> 이어서 하기</> : <><Pause size={18} weight="fill" aria-hidden /> 잠깐 멈추기</>}
        </button>
      </div>
      <AnimatePresence>
        {guard.open && (
          <SilenceHelper reason={guard.open} onRetry={async () => { await guard.retry(); }} onDismiss={guard.dismiss} />
        )}
      </AnimatePresence>
    </div>
  );
}
