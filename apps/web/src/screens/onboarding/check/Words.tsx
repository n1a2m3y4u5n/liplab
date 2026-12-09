import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../../../components/ui/useCalm';
import { ArrowCounterClockwise, ArrowRight, Play } from '@phosphor-icons/react';
import { PlayStatus } from '../../../components/onboarding/PlayStatus';
import { SilenceHelper } from '../../../components/onboarding/SilenceHelper';
import { SpectralWave } from '../../../components/onboarding/SpectralWave';
import { usePlayer } from '../../../components/onboarding/usePlayer';
import { CHECK_VOICES } from '../../../components/onboarding/checkAudio';
import { checkStore } from '../../../components/onboarding/checkStore';
import { josa } from '../../../lib/josa';
import { profileStore } from '../../../state/profile';
import { Pad, StageHead, TrialTicks, finishCheck, useClips, useSilenceGuard, type StageProps } from './common';
import css from '../Check.module.css';

/** 10 closed-set items, quiet, 1–2 syllables, all in the old library's test voice. Easy sets first. */
const ITEMS: { target: string; options: string[] }[] = [
  { target: '우산', options: ['모자', '기차', '바다', '우산'] },
  { target: '고기', options: ['감자', '고기', '당근', '두부'] },
  { target: '참외', options: ['참외', '딸기', '포도', '호박'] },
  { target: '컵', options: ['책', '칼', '컵', '콩'] },
  { target: '나무', options: ['나비', '나무', '나물', '누나'] },
  { target: '산', options: ['산', '손', '솥', '술'] },
  { target: '바늘', options: ['바지', '바람', '바다', '바늘'] },
  { target: '이불', options: ['의자', '이불', '이마', '이모'] },
  { target: '오리', options: ['오이', '오리', '오빠', '어깨'] },
  { target: '김밥', options: ['김치', '김밥', '국밥', '국수'] },
];
const MAX_PLAYS = 2; // one listen + one replay (02 §2)

export function Words({ onDone, onProgress }: StageProps) {
  const reduce = useCalm();
  const { clips, ready } = useClips(ITEMS.map((i) => i.target), CHECK_VOICES, 32);
  const [phase, setPhase] = useState<'intro' | 'run' | 'done'>('intro');
  const [queue, setQueue] = useState<number[]>(() => ITEMS.map((_, i) => i));
  const [results, setResults] = useState<{ target: string; picked: string | null; i: number }[]>([]);
  const [plays, setPlays] = useState(0);
  const [last, setLast] = useState<string | null>(null);
  const player = usePlayer();
  const guard = useSilenceGuard();
  const cur = ITEMS[queue[0]];
  const clip = cur ? clips[cur.target] : null;

  const listen = useCallback(async () => {
    if (!clip || player.playing || plays >= MAX_PLAYS) return;
    const p = await player.play(clip.buf);
    if (!p) { guard.blocked(); return; }
    setPlays((n) => n + 1);
  }, [clip, player, plays, guard]);

  const pick = useCallback((w: string | null) => {
    if (!cur || (plays === 0 && w !== null) || player.playing) return;
    const ok = w === cur.target;
    let next = queue.slice(1);
    let res = [...results, { target: cur.target, picked: w, i: queue[0] }];
    setLast(cur.target);
    if (guard.report(!ok)) {
      const back = res.slice(-3);
      res = res.slice(0, -3);
      next = [...back.map((r) => r.i), ...next];
    }
    setResults(res);
    setQueue(next);
    setPlays(0);
    onProgress(res.length / ITEMS.length);
    if (!next.length) {
      const acc = res.filter((r) => r.picked === r.target).length / ITEMS.length;
      checkStore.set({ words: res.map(({ target, picked }) => ({ target, picked })) });
      profileStore.set((s) => ({ check: { ...s.check, words: acc } }));
      setPhase('done');
    }
  }, [cur, plays, player.playing, queue, results, guard, onProgress]);

  useEffect(() => {
    if (phase !== 'run' || !cur) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') { e.preventDefault(); void listen(); }
      const n = Number(e.key);
      if (n >= 1 && n <= cur.options.length) pick(cur.options[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, cur, listen, pick]);

  if (phase === 'intro') {
    return (
      <div className={css.split}>
        <StageHead title="들린 낱말을 골라 주세요" why="낱말 하나를 듣고 보기 넷 중에서 골라요. 한 번 더 들을 수 있어요." />
        <div className={css.left}>
          <div className={css.figure}>
            <p className={css.figTitle}>이런 보기가 나와요</p>
            <div className={css.sample} aria-hidden>
              {ITEMS[0].options.map((w) => <span key={w} className="sq">{w}</span>)}
            </div>
          </div>
        </div>
        <div className={css.right}>
          <ol className={css.howto}>
            <li><b>낱말 듣기</b>를 누르면 낱말 하나가 나와요.</li>
            <li>보기 넷 중에서 들린 낱말을 눌러요. 숫자 키 1~4도 돼요.</li>
            <li>모르겠으면 <b>잘 모르겠어요</b>를 눌러도 돼요.</li>
          </ol>
          <div className={css.actions}>
            <button type="button" className={`${css.primary} sq`} disabled={!ready} onClick={() => setPhase('run')}>
              {ready ? <>낱말 고르기 시작 <span className={css.btnMeta}>10개</span></> : '소리 준비 중'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'done') {
    const words = profileStore.get().check.words ?? 0;
    const stop = words < 0.5;
    return (
      <div className={css.split}>
        <StageHead
          title={stop ? '오늘 체크는 여기까지 할게요' : '낱말 고르기를 마쳤어요'}
          why={stop ? '소음 속 숫자는 건너뛸게요. 조용한 곳 낱말부터 차근차근 연습해요.' : '마지막은 잡음 속 숫자 세 개예요. 2분쯤 걸려요.'}
        />
        <div className={css.left}>
          <div className={css.figure}>
            <p className={css.figTitle}>들려 드린 낱말</p>
            <div className={css.sample}>
              {ITEMS.map((it) => <span key={it.target} className="sq">{it.target}</span>)}
            </div>
          </div>
        </div>
        <div className={css.right}>
          <div className={css.figs}>
            <p><b className="num">{Math.round(words * ITEMS.length)}<small>/{ITEMS.length}</small></b>맞힌 낱말</p>
          </div>
          <div className={css.actions}>
            {stop ? (
              <button type="button" className={`${css.primary} sq`} onClick={() => { finishCheck('words'); onDone('start'); }}>시작점 보기</button>
            ) : (
              <>
                <button type="button" className={`${css.primary} sq`} onClick={() => onDone('next')}>
                  다음: 소음 속 숫자 <ArrowRight size={20} weight="bold" aria-hidden />
                </button>
                <button type="button" className={css.quiet} onClick={() => { finishCheck('user'); onDone('start'); }}>여기까지 하고 시작점 보기</button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={css.split}>
      <StageHead title="들린 낱말을 골라 주세요" why={last ? <>방금 들은 낱말은 <b>{last}</b>{josa(last, '이에요', '예요')}.</> : '먼저 낱말을 들어 보세요.'} />
      <div className={css.left}>
        <Pad
          active={player.playing}
          status={<PlayStatus playing={player.playing} what="낱말" idle={plays ? `${plays}번 들었어요` : '듣기 전'} />}
          wave={<SpectralWave bars={plays || player.playing ? clip?.bars ?? null : null} playback={player.pb} height={80} label="지금 들은 낱말의 모양" />}
          foot={<>기계 생성 음성, 남성 3</>}
        >
          <button type="button" className={`${css.play} sq`} onClick={listen} disabled={!clip || player.playing || plays >= MAX_PLAYS}>
            {plays === 0 ? <Play size={24} weight="fill" aria-hidden /> : <ArrowCounterClockwise size={24} weight="bold" aria-hidden />}
            {plays === 0 ? '낱말 듣기' : plays < MAX_PLAYS ? '한 번 더 듣기' : '두 번 들었어요'}
          </button>
        </Pad>
      </div>
      <div className={css.right}>
        <TrialTicks total={ITEMS.length} index={results.length} label="낱말 진행" />
        <div className={css.fourUp}>
          {cur.options.map((w, i) => (
            <motion.button
              key={`${queue[0]}-${w}`} type="button" className={`${css.choice} sq`}
              data-testanswer={import.meta.env.DEV && w === cur.target ? '1' : undefined}
              onClick={() => pick(w)} disabled={plays === 0 || player.playing}
              whileTap={reduce ? undefined : { scale: 0.96 }} transition={{ type: 'spring', stiffness: 520, damping: 38 }}
            >
              <span className={`${css.key} mono`} aria-hidden>{i + 1}</span>
              <b className={css.word}>{w}</b>
            </motion.button>
          ))}
        </div>
        <button type="button" className={css.quiet} onClick={() => pick(null)} disabled={plays === 0 || player.playing}>잘 모르겠어요</button>
      </div>
      <AnimatePresence>
        {guard.open && <SilenceHelper reason={guard.open} onRetry={async () => { await guard.retry(); void listen(); }} onDismiss={guard.dismiss} />}
      </AnimatePresence>
    </div>
  );
}
