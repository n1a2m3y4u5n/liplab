import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { useCalm } from '../../components/ui/useCalm';
import { ArrowRight, Check, Minus, Play, SpeakerHigh } from '@phosphor-icons/react';
import { Doka } from '../../components/Doka';
import { Logo } from '../../components/Logo';
import { loadText } from '../../components/onboarding/checkAudio';
import { SpectralWave, spectralBars, type SpecBar } from '../../components/onboarding/SpectralWave';
import { PlayStatus } from '../../components/onboarding/PlayStatus';
import { usePlayer } from '../../components/onboarding/usePlayer';
import { usePlayheadBand } from '../../components/onboarding/usePlayheadBand';
import css from './Welcome.module.css';

const GREETING = '안녕하세요 반가워요';
const EASE = [0.22, 1, 0.36, 1] as const;
const MIN = 180;
const MAX = 9000;
const pos = (hz: number) => ((Math.log10(hz) - Math.log10(MIN)) / (Math.log10(MAX) - Math.log10(MIN))) * 100;
const RULER = [250, 500, 1000, 2000, 4000, 8000];

function Specimen() {
  const [clip, setClip] = useState<{ buf: AudioBuffer; bars: SpecBar[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const { pb, playing, play } = usePlayer();
  const band = usePlayheadBand(pb, clip?.bars ?? null);
  const [w, setW] = useState(0);

  useEffect(() => {
    let live = true;
    loadText(GREETING, ['f1', 'm1'])
      .then((buf) => live && setClip({ buf, bars: spectralBars(buf, 52) }))
      .catch(() => live && setFailed(true));
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setW(mq.matches ? 1 : 0);
    on();
    mq.addEventListener('change', on);
    return () => { live = false; mq.removeEventListener('change', on); };
  }, []);

  return (
    <figure className={`${css.specimen} sq`} data-playing={playing || undefined}>
      <div className={css.specHead}>
        <Doka state={playing ? 'listening' : 'idle'} band={band} size={w ? 92 : 64} title="DOKA" />
        <PlayStatus playing={playing} what="인사말" idle={failed ? '소리를 불러오지 못했어요' : '들어 보기 전'} />
      </div>
      <div className={css.waveWell}>
        <SpectralWave bars={clip?.bars ?? null} playback={pb} height={w ? 148 : 92} label={`‘${GREETING}’의 소리 모양`} />
      </div>
      <div className={css.ruler} aria-hidden>
        <div className={css.rulerTicks}>
          {RULER.map((hz) => (
            <span key={hz} style={{ left: `${pos(hz)}%` }}><em className="mono">{hz >= 1000 ? `${hz / 1000}k` : hz}</em></span>
          ))}
          <b className="mono">Hz</b>
        </div>
        <div className={css.bands}>
          {([['low', 180, 900, '낮은 소리'], ['mid', 900, 3500, '중간 소리'], ['high', 3500, 9000, '높은 소리']] as const).map(([b, lo, hi, name]) => (
            <div key={b} data-b={b} style={{ width: `${pos(hi) - pos(lo)}%` }}><i /><span>{name}</span></div>
          ))}
        </div>
      </div>
      <figcaption className={css.caption}>
        <p>막대 색은 그 순간 소리가 <b>쇳소리처럼 높은 쪽</b>인지 <b>울림처럼 낮은 쪽</b>인지 보여 줘요. 모음은 대부분 낮은 쪽이라 주황으로, ‘세’의 쉬익 하는 ㅅ은 높은 쪽이라 보라로 보여요.</p>
        <div className={css.specActions}>
          <motion.button
            type="button"
            className={`${css.play} sq`}
            onClick={() => clip && play(clip.buf, -8)}
            disabled={!clip}
            whileTap={{ scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 520, damping: 38 }}
          >
            <Play size={20} weight="fill" aria-hidden />
            {playing ? '듣는 중' : '인사 들어 보기'}
          </motion.button>
          <span className={css.voice}><SpeakerHigh size={14} aria-hidden /> 기계 생성 음성 · 여성 1</span>
        </div>
      </figcaption>
    </figure>
  );
}

export function Welcome() {
  const reduce = useCalm();
  const fromPractice = useSearchParams()[0].get('from') === 'practice'; // sent here by Session: not set up yet
  const enter = (i: number) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: 0.06 * i, duration: 0.56, ease: EASE },
  });

  // phone dock: shown until the in-page call to action is on screen (then one button, not two)
  const ctaRef = useRef<HTMLElement>(null);
  const [ctaSeen, setCtaSeen] = useState(false);
  useEffect(() => {
    const el = ctaRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setCtaSeen(!!e?.isIntersecting), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className={css.page}>
      <header className={css.top}>
        <Logo height={26} />
        <Link to="/me/account?mode=login" className={css.account}>이미 계정이 있어요</Link>
      </header>

      <main className={css.main}>
        <motion.section className={css.intro} {...enter(0)}>
          <h1 className={css.title}>소리가 보이는<br />연습실</h1>
          <p className={css.lede}>
            립랩은 말소리를 모양과 색으로 보여 주면서, 귀가 소리에 천천히 익숙해지도록 함께 연습하는 곳이에요.
          </p>
        </motion.section>

        <motion.div className={css.specWrap} {...enter(1)}>
          <Specimen />
        </motion.div>

        <motion.section className={css.promise} aria-label="립랩이 하는 일과 하지 않는 일" {...enter(2)}>
          <div>
            <h2>이런 곳이에요</h2>
            <ul>
              <li><Check size={18} weight="bold" aria-hidden />소리를 파형과 색으로 보여 줘요</li>
              <li><Check size={18} weight="bold" aria-hidden />내 속도에 맞춰 연습 순서를 정해요</li>
              <li><Check size={18} weight="bold" aria-hidden />대화할 때 꺼내 보일 카드를 준비해요</li>
            </ul>
          </div>
          <div>
            <h2>이런 곳은 아니에요</h2>
            <ul>
              <li><Minus size={18} weight="bold" aria-hidden />청력검사가 아니에요</li>
              <li><Minus size={18} weight="bold" aria-hidden />의료 기기나 병원 진료를 대신하지 않아요</li>
              <li><Minus size={18} weight="bold" aria-hidden />수어를 낮추거나 대신하지 않아요</li>
            </ul>
          </div>
        </motion.section>

        <motion.section ref={ctaRef} className={css.cta} {...enter(3)}>
          <p className={css.ask}>{fromPractice ? '연습은 답에 맞춰 골라요. 먼저 2분만 물어볼게요' : '시작하기 전에 몇 가지 물어볼게요'}</p>
          <p className={css.meta}>
            질문 <span className="mono">11</span>개 · 약 <span className="mono">2</span>분 · 언제든 건너뛸 수 있어요
          </p>
          <Link to="/onboarding/name" className={`${css.go} sq`} viewTransition>
            내 연습 시작점 찾기 <ArrowRight size={20} weight="bold" aria-hidden />
          </Link>
          <p className={css.local}>답은 이 기기에만 저장돼요. 계정은 첫 연습을 마친 뒤에 만들어도 돼요.</p>
        </motion.section>
      </main>
      <footer className={css.dock} data-hide={ctaSeen || undefined} aria-hidden={ctaSeen || undefined}>
        <Link to="/onboarding/name" className={`${css.go} sq`} viewTransition tabIndex={ctaSeen ? -1 : undefined}>
          내 연습 시작점 찾기 <ArrowRight size={20} weight="bold" aria-hidden />
        </Link>
        <p className={css.dockMeta}>질문 <span className="mono">11</span>개 · 약 <span className="mono">2</span>분</p>
      </footer>
    </div>
  );
}
