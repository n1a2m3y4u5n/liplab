import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../../../components/ui/useCalm';
import { ArrowCounterClockwise, ArrowRight, Play } from '@phosphor-icons/react';
import { haptic, play, unlock, type Playback } from '../../../audio/engine';
import { PlayStatus } from '../../../components/onboarding/PlayStatus';
import { SilenceHelper } from '../../../components/onboarding/SilenceHelper';
import { SpectralWave } from '../../../components/onboarding/SpectralWave';
import { CHECK_VOICES, audioRunning } from '../../../components/onboarding/checkAudio';
import { checkStore, comfortGainDb } from '../../../components/onboarding/checkStore';
import { josa } from '../../../lib/josa';
import { profileStore } from '../../../state/profile';
import { Pad, StageHead, TrialTicks, finishCheck, sleep, useClips, useSilenceGuard, type StageProps } from './common';
import css from '../Check.module.css';

/** 12 pairs across the contrast ladder (02 §2): length, vowel, manner, place, lax/tense/aspirated; 4 same. */
const PAIRS: { a: string; b: string; cat: string }[] = [
  { a: '배', b: '배추', cat: '길이' },
  { a: '모', b: '모', cat: '같은 소리' },
  { a: '바', b: '비', cat: '모음' },
  { a: '마', b: '바', cat: '자음 방식' },
  { a: '시', b: '시', cat: '같은 소리' },
  { a: '다', b: '가', cat: '자음 위치' },
  { a: '가', b: '까', cat: '평음·경음·격음' },
  { a: '고', b: '구', cat: '모음' },
  { a: '파', b: '파', cat: '같은 소리' },
  { a: '사', b: '다', cat: '자음 방식' },
  { a: '가방', b: '가방', cat: '같은 소리' },
  { a: '자', b: '차', cat: '평음·경음·격음' },
];
const TEXTS = PAIRS.flatMap((p) => [p.a, p.b]);
const MAX_PLAYS = 2;

function Glyph({ same }: { same: boolean }) {
  return (
    <svg viewBox="0 0 56 24" className={css.glyph} aria-hidden>
      <rect x="4" y="4" width="16" height="16" rx="5" />
      {same ? <rect x="36" y="4" width="16" height="16" rx="5" /> : <circle cx="44" cy="12" r="8.5" />}
      <path d={same ? 'M25 10h6M25 14h6' : 'M25 12h6'} />
    </svg>
  );
}

type Result = { cat: string; a: string; b: string; ok: boolean };

export function Discriminate({ onDone, onProgress }: StageProps) {
  const reduce = useCalm();
  const { clips, ready } = useClips(TEXTS, CHECK_VOICES, 28);
  const [phase, setPhase] = useState<'intro' | 'run' | 'done'>('intro');
  const [queue, setQueue] = useState<number[]>(() => PAIRS.map((_, i) => i));
  const results = useRef<Result[]>([]);
  const [count, setCount] = useState(0);
  const [plays, setPlays] = useState(0);
  const [on, setOn] = useState<'a' | 'b' | null>(null);
  const [pb, setPb] = useState<{ a: Playback | null; b: Playback | null }>({ a: null, b: null });
  const [last, setLast] = useState<{ a: string; b: string } | null>(null);
  const stop = useRef<() => void>(() => {});
  const guard = useSilenceGuard();
  useEffect(() => () => stop.current(), []);

  const cur = PAIRS[queue[0]];

  const playPair = useCallback(async () => {
    if (!cur || on || plays >= MAX_PLAYS) return;
    await unlock().catch(() => {});
    if (!audioRunning()) { guard.blocked(); return; }
    const g = comfortGainDb();
    for (const k of ['a', 'b'] as const) {
      haptic('tap');
      const p = play(clips[cur[k]].buf, { gainDb: g });
      stop.current = p.stop;
      setOn(k);
      setPb((s) => ({ ...s, [k]: p }));
      await p.done;
      if (k === 'a') await sleep(450);
    }
    setOn(null);
    setPlays((n) => n + 1);
  }, [cur, on, plays, clips, guard]);

  const answer = useCallback((same: boolean) => {
    if (!cur || plays === 0 || on) return;
    const ok = same === (cur.a === cur.b);
    results.current.push({ cat: cur.cat, a: cur.a, b: cur.b, ok });
    setLast({ a: cur.a, b: cur.b });
    let next = queue.slice(1);
    if (guard.report(!ok)) {
      // three wrong in a row: maybe silence. Put those three back; they are not counted.
      const back = results.current.splice(-3, 3).map((r) => PAIRS.findIndex((p) => p.a === r.a && p.b === r.b && p.cat === r.cat));
      next = [...back, ...next];
    }
    setQueue(next);
    setPlays(0);
    setPb({ a: null, b: null });
    setCount(results.current.length);
    onProgress(results.current.length / PAIRS.length);
    if (!next.length) {
      const acc = results.current.filter((r) => r.ok).length / PAIRS.length;
      checkStore.set({ discrim: results.current });
      profileStore.set((s) => ({ check: { ...s.check, discrimination: acc } }));
      setPhase('done');
    }
  }, [cur, plays, on, queue, guard, onProgress]);

  useEffect(() => {
    if (phase !== 'run') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') { e.preventDefault(); void playPair(); }
      if (e.key === '1') answer(true);
      if (e.key === '2') answer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, playPair, answer]);

  if (phase === 'intro') {
    return (
      <div className={css.split}>
        <StageHead title="두 소리가 같은지 달라요?" why="두 소리를 이어 듣고 같은지 다른지 골라요. 한 쌍은 두 번까지 들을 수 있어요." />
        <div className={css.left}>
          <div className={css.figure}>
            <p className={css.figTitle}>열두 쌍에 섞여 있는 것</p>
            <ul className={css.catList}>
              {['길이', '모음', '자음 방식', '자음 위치', '평음·경음·격음', '같은 소리'].map((c) => (
                <li key={c}><b>{c}</b><span className="mono">{PAIRS.filter((p) => p.cat === c).length}쌍</span></li>
              ))}
            </ul>
          </div>
        </div>
        <div className={css.right}>
          <ol className={css.howto}>
            <li><b>두 소리 듣기</b>를 누르면 소리 두 개가 이어서 나와요.</li>
            <li>같으면 <b>같아요</b>, 다르면 <b>달라요</b>를 눌러요. 숫자 키 1, 2도 돼요.</li>
            <li>소리가 나오는 동안 그 모양이 함께 그려져요.</li>
          </ol>
          <div className={css.actions}>
            <button type="button" className={`${css.primary} sq`} disabled={!ready} onClick={() => { setPhase('run'); unlock().catch(() => {}); }}>
              {ready ? <>구별 시작 <span className={css.btnMeta}>12쌍</span></> : '소리 준비 중'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'done') {
    return (
      <div className={css.split}>
        <StageHead title="두 소리 구별을 마쳤어요" why="어떤 차이가 쉬웠고 어려웠는지는 시작점을 정하는 데만 써요." />
        <div className={css.left}>
          <div className={css.figure}>
            <p className={css.figTitle}>들려 드린 쌍</p>
            <ul className={css.pairList}>
              {PAIRS.map((p, i) => (
                <li key={i}><b>{p.a}</b><span aria-hidden>/</span><b>{p.b}</b><small>{p.cat}</small></li>
              ))}
            </ul>
          </div>
        </div>
        <div className={css.right}>
          <div className={css.figs}>
            <p><b className="num">{Math.round((profileStore.get().check.discrimination ?? 0) * PAIRS.length)}<small>/{PAIRS.length}</small></b>같은지 다른지 맞힌 쌍</p>
          </div>
          <div className={css.actions}>
            <button type="button" className={`${css.primary} sq`} onClick={() => onDone('next')}>
              다음: 낱말 고르기 <ArrowRight size={20} weight="bold" aria-hidden />
            </button>
            <button type="button" className={css.quiet} onClick={() => { finishCheck('user'); onDone('start'); }}>여기까지 하고 시작점 보기</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={css.split}>
      <StageHead title="두 소리가 같은지 달라요?" why={last ? <>방금 들은 두 소리는 <b>{last.a}</b>, <b>{last.b}</b>{josa(last.b, '이에요', '예요')}.</> : '먼저 두 소리를 들어 보세요.'} />
      <div className={css.left}>
        <Pad
          active={!!on}
          status={<PlayStatus playing={!!on} what={on === 'a' ? '첫째 소리' : on === 'b' ? '둘째 소리' : undefined} idle={plays ? `${plays}번 들었어요` : '듣기 전'} />}
          wave={
            <div className={css.pair}>
              {(['a', 'b'] as const).map((k) => (
                <div key={k} className={`${css.slot} sq`} data-on={on === k || undefined}>
                  <span className={css.slotName}>{k === 'a' ? '첫째' : '둘째'}</span>
                  <SpectralWave bars={on === k ? clips[cur[k]]?.bars ?? null : null} playback={on === k ? pb[k] : null} trace height={56} label={`${k === 'a' ? '첫째' : '둘째'} 소리의 모양`} />
                </div>
              ))}
            </div>
          }
          foot={<>기계 생성 음성, 남성 3</>}
        >
          <button type="button" className={`${css.play} sq`} onClick={playPair} disabled={!!on || plays >= MAX_PLAYS}>
            {plays === 0 ? <Play size={24} weight="fill" aria-hidden /> : <ArrowCounterClockwise size={24} weight="bold" aria-hidden />}
            {on ? '듣는 중' : plays === 0 ? '두 소리 듣기' : plays < MAX_PLAYS ? '한 번 더 듣기' : '두 번 들었어요'}
          </button>
        </Pad>
      </div>
      <div className={css.right}>
        <TrialTicks total={PAIRS.length} index={count} label="구별 진행" />
        <div className={css.twoUp} data-testsame={import.meta.env.DEV && cur ? String(cur.a === cur.b) : undefined}>
          {[true, false].map((same, i) => (
            <motion.button
              key={String(same)} type="button" className={`${css.choice} sq`}
              onClick={() => answer(same)} disabled={plays === 0 || !!on}
              whileTap={reduce ? undefined : { scale: 0.96 }} transition={{ type: 'spring', stiffness: 520, damping: 38 }}
            >
              <span className={`${css.key} mono`} aria-hidden>{i + 1}</span>
              <Glyph same={same} />
              <b>{same ? '같아요' : '달라요'}</b>
            </motion.button>
          ))}
        </div>
      </div>
      <AnimatePresence>
        {guard.open && <SilenceHelper reason={guard.open} onRetry={async () => { await guard.retry(); setPlays(0); void playPair(); }} onDismiss={guard.dismiss} />}
      </AnimatePresence>
    </div>
  );
}
