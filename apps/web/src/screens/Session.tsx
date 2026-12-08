import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Ear, Play, SpeakerHigh, X } from '@phosphor-icons/react';
import { Doka, type DokaState } from '../components/Doka';
import { Waveform } from '../components/Waveform';
import { envelope, haptic, load, play, unlock, type Playback } from '../audio/engine';
import { clipUrl, useSession, type Item } from '../session/useSession';
import css from './Session.module.css';

const LIP_HINT: Record<string, string> = {
  ㅅ: '이가 살짝 보이고, 입술은 편하게 둬요. 바람이 이 사이로 길게 새요.',
  ㅆ: 'ㅅ과 같은 모양이지만 더 힘을 주고 짧게 터뜨려요.',
  ㅈ: '혀끝이 잇몸에 닿았다 떨어져요. 입술이 아주 조금 앞으로 나와요.',
  ㅉ: 'ㅈ 모양에서 목에 힘을 주고 바람 없이 단단하게요.',
  ㅊ: 'ㅈ과 같은 모양인데, 떨어질 때 바람이 세게 나와요.',
};
const initial = (syl: string) => {
  const code = syl.charCodeAt(0) - 0xac00;
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  return code >= 0 && code < 11172 ? CHO[Math.floor(code / 588)] : syl;
};

type Clip = { buf: AudioBuffer; env: number[] };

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

function Ticks({ total, index, retests }: { total: number; index: number; retests: Set<number> }) {
  return (
    <div className={css.ticks} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index} aria-label="진행">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-s={i < index ? 'done' : i === index ? 'now' : 'next'} data-retest={retests.has(i) || undefined} />
      ))}
    </div>
  );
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

export function Session() {
  const s = useSession(12);
  const nav = useNavigate();
  const reduce = useReducedMotion();
  const [rate, setRate] = useState<1 | 0.8>(1);
  const [pb, setPb] = useState<Playback | null>(null);
  const [playing, setPlaying] = useState(false);
  const [plays, setPlays] = useState(0);
  const [panel, setPanel] = useState<'none' | 'compare' | 'lips'>('none');
  const [cmp, setCmp] = useState<{ a: Playback | null; b: Playback | null; on: 'a' | 'b' | null }>({ a: null, b: null, on: null });
  const stopRef = useRef<() => void>(() => {});

  const item = s.item;
  const clip = useClip(item?.answer, item?.voice);
  const pickedClip = useClip(s.phase === 'answered-retry' ? s.picked ?? undefined : undefined, item?.voice);

  useEffect(() => { setPlays(0); setPanel('none'); setPb(null); setCmp({ a: null, b: null, on: null }); }, [item?.key]);
  useEffect(() => { if (s.done) nav('/session/demo/done', { state: { stats: s.stats, outcomes: s.outcomes }, viewTransition: true }); }, [s.done, nav, s.stats, s.outcomes]);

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
    if (!clip || !pickedClip) return;
    await unlock();
    setPanel('compare');
    for (const k of ['a', 'b', 'a', 'b'] as const) {
      const buf = k === 'a' ? clip.buf : pickedClip.buf;
      const p = play(buf, { rate: 0.9 });
      stopRef.current = p.stop;
      setCmp((c) => ({ ...c, [k]: p, on: k }));
      await p.done;
      await new Promise((r) => setTimeout(r, 380));
    }
    setCmp((c) => ({ ...c, on: null }));
  }, [clip, pickedClip]);

  const choose = useCallback((opt: string) => {
    if (s.phase !== 'ready') return;
    if (plays === 0) return;
    stopRef.current();
    s.answer(opt);
    haptic(opt === item?.answer ? 'success' : 'retry');
  }, [s, plays, item]);

  // keyboard: space = play, 1..n = choose, enter = next
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!item) return;
      if (e.key === ' ' && s.phase === 'ready') { e.preventDefault(); playTarget(); }
      const n = Number(e.key);
      if (n >= 1 && n <= item.options.length) choose(item.options[n - 1]);
      if (e.key === 'Enter' && s.phase !== 'ready') s.next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, s, playTarget, choose]);

  if (!item) return null;

  const retests = new Set(s.deck.map((d, i) => (d.retest ? i : -1)).filter((i) => i >= 0));
  const doka: DokaState = playing || cmp.on ? 'listening' : s.phase === 'answered-correct' ? 'correct' : s.phase === 'answered-retry' ? 'retry' : plays > 0 ? 'watching' : 'idle';
  const target = initial(item.answer);
  const pickedInitial = s.picked ? initial(s.picked) : '';

  return (
    <div className={css.page} data-sheet={s.phase !== 'ready' || undefined}>
      <header className={css.top}>
        <Link to="/" className={css.close} aria-label="연습 그만하기 (지금까지 한 건 저장돼요)"><X size={24} weight="bold" /></Link>
        <Ticks total={s.total} index={s.index} retests={retests} />
        <span className={`${css.counter} mono`}>{s.index + 1}<i>/</i>{s.total}</span>
      </header>

      <main className={css.main}>
        <section className={css.stage}>
          <div className={css.prompt}>
            {item.retest ? <span className={css.badge}><ArrowClockwise size={16} weight="bold" aria-hidden />다시 들어 봐요 · 소리만</span> : <span className={css.contrast}>{item.contrast} 구별</span>}
            <h1>들리는 소리를 골라 주세요</h1>
          </div>

          <div className={`${css.pad} sq`} data-playing={playing || undefined}>
            <div className={css.dokaSpot}><Doka state={doka} size={64} band="high" /></div>
            <div className={css.waveWrap}>
              <Waveform env={s.phase === 'ready' && plays === 0 ? null : clip?.env ?? null} playback={pb} band="high" height={84} label="지금 들은 소리의 모양" />
            </div>
            <div className={css.padControls}>
              <motion.button
                type="button"
                className={`${css.play} sq`}
                onClick={playTarget}
                disabled={!clip}
                whileTap={reduce ? undefined : { scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                aria-label={plays === 0 ? '소리 듣기' : '다시 듣기'}
              >
                {plays === 0 ? <Play size={30} weight="fill" /> : <ArrowClockwise size={28} weight="bold" />}
                <span>{!clip ? '준비 중' : plays === 0 ? '소리 듣기' : '다시 듣기'}</span>
              </motion.button>
              <div className={css.rate} role="radiogroup" aria-label="빠르기">
                {([1, 0.8] as const).map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={rate === r} onClick={() => setRate(r)} className="mono">
                    {r === 1 ? '1×' : '0.8×'}
                  </button>
                ))}
              </div>
            </div>
            <p className={css.voice}><SpeakerHigh size={16} aria-hidden /> 기계 생성 음성 · {item.voice.startsWith('f') ? '여성' : '남성'} {item.voice.slice(1)}</p>
          </div>
        </section>

        <section className={css.answers} aria-label="보기">
          <div className={css.options} data-n={item.options.length}>
            {item.options.map((opt, i) => {
              const isPicked = s.picked === opt;
              const isAnswer = opt === item.answer;
              const state = s.phase === 'ready' ? 'idle'
                : isPicked && isAnswer ? 'correct'
                : isPicked ? 'retry'
                : isAnswer && s.phase === 'answered-retry' ? 'reveal' : 'dim';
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
          {plays === 0 && <p className={css.hint}><Ear size={18} aria-hidden /> 먼저 소리를 들어 보세요</p>}
        </section>
      </main>

      <AnimatePresence>
        {s.phase !== 'ready' && (
          <motion.aside
            key={item.key}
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
                <p className={css.sheetTitle}>맞았어요. <b>‘{item.answer}’</b>예요.</p>
                <p className={css.sheetSub}>{item.retest ? '소리만으로 다시 알아들었어요.' : `첫소리 ${target}을 들었어요.`}</p>
              </div>
            ) : (
              <div className={css.sheetBody}>
                <p className={css.sheetTitle}><b>‘{item.answer}’</b>와 <b>‘{s.picked}’</b>가 헷갈렸어요.</p>
                <p className={css.sheetSub}>두 소리를 비교해 볼게요. 이 문제는 조금 뒤에 소리만으로 다시 나와요.</p>

                <AnimatePresence initial={false}>
                  {panel === 'compare' && (
                    <motion.div className={css.compare} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>
                      {(['a', 'b'] as const).map((k) => (
                        <div key={k} className={`${css.cmpCard} sq`} data-on={cmp.on === k || undefined} data-k={k}>
                          <span className={css.cmpSyl}>{k === 'a' ? item.answer : s.picked}</span>
                          <span className={css.cmpTag}>{k === 'a' ? '정답' : '고른 답'}</span>
                          <Waveform env={(k === 'a' ? clip : pickedClip)?.env ?? null} playback={cmp[k]} band={k === 'a' ? 'high' : 'mid'} height={44} />
                        </div>
                      ))}
                    </motion.div>
                  )}
                  {panel === 'lips' && (
                    <motion.div className={css.lips} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                      <p><b className={css.jamo}>{target}</b>{LIP_HINT[target] ?? '입 모양으로는 구별이 어려운 소리예요. 앞뒤 말과 소리로 알아요.'}</p>
                      {pickedInitial && pickedInitial !== target && <p><b className={css.jamo}>{pickedInitial}</b>{LIP_HINT[pickedInitial] ?? ''}</p>}
                      <small>3D 입모양은 언어재활사 검수 뒤에 열려요.</small>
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
  );
}
