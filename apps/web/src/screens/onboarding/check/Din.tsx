import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { ArrowRight, Play } from '@phosphor-icons/react';
import { audioContext, unlock } from '../../../audio/engine';
import { ssnBuffer } from '../../../audio/ssn';
import { NumPad } from '../../../components/onboarding/NumPad';
import { PlayStatus } from '../../../components/onboarding/PlayStatus';
import { SilenceHelper } from '../../../components/onboarding/SilenceHelper';
import { SnrTrack } from '../../../components/onboarding/SnrTrack';
import { SpectralWave, spectralBars, type SpecBar } from '../../../components/onboarding/SpectralWave';
import { usePlayer } from '../../../components/onboarding/usePlayer';
import { DIGIT_VOICES, loadText, mixDin } from '../../../components/onboarding/checkAudio';
import { checkStore, useCheck, type DinTrial } from '../../../components/onboarding/checkStore';
import { isStreamRoute, profileStore, useProfile } from '../../../state/profile';
import { Pad, StageHead, TrialTicks, finishCheck, sleep, useSilenceGuard, type StageProps } from './common';
import css from '../Check.module.css';

/** Sino-Korean digits present in the dev library. 일·육·칠 are missing, so the set is 0 2 3 4 5 8 9. */
const DIGITS: Record<string, string> = { '0': '공', '2': '이', '3': '삼', '4': '사', '5': '오', '8': '팔', '9': '구' };
const POOL = Object.keys(DIGITS);
const TOTAL = 20;
const START_SNR = 6;
const STEP = 2;
const clampSnr = (v: number) => Math.max(-14, Math.min(14, v));

/** Relative SRT: mean SNR of trials 5–20 plus the level the 21st would have used (standard DIN scoring). */
export function srtOf(trials: DinTrial[]): number {
  const lastNext = clampSnr(trials[trials.length - 1].snr + (trials[trials.length - 1].ok ? -STEP : STEP));
  const xs = [...trials.slice(4).map((t) => t.snr), lastNext];
  return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
}

export function srtSentence(srt: number): string {
  const v = Math.abs(srt).toFixed(1).replace(/\.0$/, '');
  return srt < 0
    ? `잡음이 말소리보다 ${v} dB 클 때까지 숫자를 알아들었어요.`
    : srt === 0 ? '잡음과 말소리가 같은 크기일 때 숫자를 알아들었어요.'
      : `말소리가 잡음보다 ${v} dB 클 때 숫자를 알아들었어요.`;
}

function pickDigits(prev: string | null): string {
  for (;;) {
    const s = [...POOL].sort(() => Math.random() - 0.5).slice(0, 3).join('');
    if (s !== prev) return s;
  }
}

export function Din({ onDone, onProgress }: StageProps) {
  const route = useProfile((p) => p.check.route ?? null);
  const stream = isStreamRoute(route);
  const saved = useCheck((s) => s.din);
  const [phase, setPhase] = useState<'intro' | 'run' | 'done'>('intro');
  const [ready, setReady] = useState(false);
  const [trials, setTrials] = useState<DinTrial[]>([]);
  const [snr, setSnr] = useState(START_SNR);
  const [typed, setTyped] = useState('');
  const [cur, setCur] = useState<{ digits: string; bars: SpecBar[] } | null>(null);
  const [heard, setHeard] = useState(false);
  const bufs = useRef<{ noise: AudioBuffer | null; d: Record<string, AudioBuffer> }>({ noise: null, d: {} });
  const alive = useRef(true);
  const player = usePlayer();
  const guard = useSilenceGuard();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []); // re-arm: StrictMode mounts twice

  useEffect(() => {
    let live = true;
    Promise.all(POOL.map((d) => loadText(DIGITS[d], DIGIT_VOICES).then((b) => [d, b] as const))).then((ds) => {
      if (!live) return;
      bufs.current = { noise: ssnBuffer(audioContext()), d: Object.fromEntries(ds) };
      setReady(true);
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  const present = useCallback(async (level: number, prev: string | null) => {
    const { noise, d } = bufs.current;
    if (!noise) return;
    const digits = pickDigits(prev);
    const buf = mixDin(digits.split('').map((x) => d[x]), noise, level);
    setCur({ digits, bars: spectralBars(buf, 56) });
    setTyped('');
    setHeard(false);
    const p = await player.play(buf);
    if (!alive.current) return;
    if (!p) { guard.blocked(); return; }
    setHeard(true);
  }, [player, guard]);

  const submit = useCallback(async (answer: string) => {
    if (!cur || player.playing) return;
    const ok = answer === cur.digits;
    let list = [...trials, { snr, digits: cur.digits, typed: answer, ok }];
    let level = clampSnr(snr + (ok ? -STEP : STEP));
    // "잘 안 들렸어요" three times running looks like silence: drop those three and return to their level
    const tripped = guard.report(answer === '');
    if (tripped) {
      level = list[list.length - 3].snr;
      list = list.slice(0, -3);
    }
    setTrials(list);
    setSnr(level);
    setCur(null);
    onProgress(list.length / TOTAL);
    if (list.length >= TOTAL) {
      const srt = srtOf(list);
      checkStore.set({ din: list });
      profileStore.set((s) => ({ check: { ...s.check, dinSrt: srt } }));
      setPhase('done');
      return;
    }
    if (tripped) return; // the helper decides when to play again
    await sleep(650);
    if (alive.current) void present(level, cur.digits);
  }, [cur, player.playing, trials, snr, guard, onProgress, present]);

  useEffect(() => {
    if (phase !== 'run') return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) setTyped((t) => (t.length < 3 ? t + e.key : t));
      if (e.key === 'Backspace') setTyped((t) => t.slice(0, -1));
      if (e.key === 'Enter' && typed.length === 3) void submit(typed);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, typed, submit]);

  if (phase === 'intro') {
    return (
      <div className={css.split}>
        <StageHead title="잡음 속에서 숫자 세 개를 들어요" why="맞히면 잡음이 조금 커지고, 어려우면 작아져요." />
        <div className={css.left}>
          {stream && (
            <p className={css.callout}><b>참고용</b> 보청기·인공와우로 바로 들으면 기기의 잡음 줄이기가 말소리를 바꿔서, 이 결과는 시작점을 올리는 데 쓰지 않아요.</p>
          )}
          <div className={css.figure}>
            <p className={css.figTitle}>나오는 숫자</p>
            <div className={css.digitSet} aria-label="나오는 숫자 0, 2, 3, 4, 5, 8, 9">
              {POOL.map((x) => <span key={x}><b className="num">{x}</b><small>{DIGITS[x]}</small></span>)}
            </div>
            <p className={css.small}>기계 생성 음성(남성 1)과 말소리 모양 잡음이에요. 20번, 2분쯤 걸려요.</p>
          </div>
        </div>
        <div className={css.right}>
          <ol className={css.howto}>
            <li>잡음 속에서 숫자 세 개가 이어서 나와요.</li>
            <li>들린 숫자를 숫자판으로 누르고 확인을 눌러요. 키보드 숫자도 돼요.</li>
            <li>잘 안 들리면 짐작해서 누르거나 <b>잘 안 들렸어요</b>를 눌러요.</li>
          </ol>
          <div className={css.actions}>
            <button type="button" className={`${css.primary} sq`} disabled={!ready} onClick={() => { setPhase('run'); unlock().catch(() => {}); void present(START_SNR, null); }}>
              {ready ? <><Play size={20} weight="fill" aria-hidden /> 첫 숫자 듣기</> : '소리 준비 중'}
            </button>
            <button type="button" className={css.quiet} onClick={() => { finishCheck('user'); onDone('start'); }}>이 단계는 건너뛰고 시작점 보기</button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'done') {
    const list = saved ?? trials;
    const srt = list.length ? srtOf(list) : null;
    return (
      <div className={css.split}>
        <StageHead title="소음 속 숫자를 마쳤어요" why={srt !== null ? srtSentence(srt) : ''} />
        <div className={css.left}>
          {stream && <p className={css.callout}><b>참고용</b> 기기로 바로 연결해서 들은 결과라 시작점에는 쓰지 않아요.</p>}
          <div className={css.figure}>
            <p className={css.figTitle}>잡음 크기가 움직인 길 <span>위로 갈수록 말소리가 커요</span></p>
            <SnrTrack trials={list} total={TOTAL} srt={srt} dimmed={stream} />
            <p className={css.small}>기기마다 소리 크기가 달라서 다른 사람과 견주는 값이 아니에요. 다음 체크 때 내 기록과만 비교해요.</p>
          </div>
        </div>
        <div className={css.right}>
          <div className={css.figs}>
            <p><b className="num">{list.filter((t) => t.ok).length}<small>/{list.length}</small></b>맞힌 숫자 묶음</p>
          </div>
          <div className={css.actions}>
            <button type="button" className={`${css.primary} sq`} onClick={() => { finishCheck(null); onDone('start'); }}>
              내 시작점 보기 <ArrowRight size={20} weight="bold" aria-hidden />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={css.split}>
      <StageHead title="들린 숫자 세 개를 눌러 주세요" why={stream ? '참고용으로 진행해요. 잘 안 들려도 괜찮아요.' : '잘 안 들려도 짐작해서 눌러도 돼요.'} />
      <div className={css.left}>
        <Pad
          active={player.playing}
          status={<PlayStatus playing={player.playing} what="숫자 + 잡음" idle={heard ? '입력해 주세요' : '준비 중'} />}
          wave={<SpectralWave bars={cur?.bars ?? null} playback={player.pb} height={72} label="잡음과 숫자의 소리 모양" />}
          foot={<>기계 생성 음성(남성 1)과 말소리 모양 잡음</>}
        >
          <div className={css.entry} data-testdigits={import.meta.env.DEV ? cur?.digits ?? '' : undefined} data-testsnr={import.meta.env.DEV ? snr : undefined} aria-live="polite" aria-label={`입력한 숫자 ${typed.split('').join(' ') || '없음'}`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className="sq" data-cur={i === typed.length || undefined}>
                <b className="num">{typed[i] ?? ''}</b>
              </span>
            ))}
          </div>
        </Pad>
      </div>
      <div className={css.right}>
        <TrialTicks total={TOTAL} index={trials.length} label="소음 속 숫자 진행" />
        <NumPad
          onDigit={(d) => setTyped((t) => (t.length < 3 ? t + d : t))}
          onBack={() => setTyped((t) => t.slice(0, -1))}
          onSubmit={() => submit(typed)}
          canSubmit={typed.length === 3}
          disabled={!heard || player.playing}
        />
        <button type="button" className={css.quiet} onClick={() => submit('')} disabled={!heard || player.playing}>잘 안 들렸어요</button>
      </div>
      <AnimatePresence>
        {guard.open && (
          <SilenceHelper
            reason={guard.open}
            onRetry={async () => { await guard.retry(); void present(snr, null); }}
            onDismiss={() => { guard.dismiss(); void present(snr, null); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
