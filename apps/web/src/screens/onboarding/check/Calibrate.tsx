import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { Bluetooth, DeviceMobileSpeaker, Headphones, Pause, Play, Question, Television } from '@phosphor-icons/react';
import { haptic, unlock, type Playback } from '../../../audio/engine';
import { ChoiceList } from '../../../components/ui/ChoiceList';
import { LevelSlider } from '../../../components/onboarding/LevelSlider';
import { PlayStatus } from '../../../components/onboarding/PlayStatus';
import { SilenceHelper } from '../../../components/onboarding/SilenceHelper';
import { SpectralWave, spectralBars, type SpecBar } from '../../../components/onboarding/SpectralWave';
import { usePlayheadBand } from '../../../components/onboarding/usePlayheadBand';
import { CHECK_VOICES, audioRunning, loadText, playLive, type LivePlayback } from '../../../components/onboarding/checkAudio';
import { DEFAULT_GAIN_DB, checkStore } from '../../../components/onboarding/checkStore';
import { isStreamRoute, profileStore, useProfile, type ListenRoute } from '../../../state/profile';
import { Pad, StageHead, finishCheck, sleep, useSilenceGuard, type StageProps } from './common';
import css from '../Check.module.css';

const REF_TEXT = '안녕하세요 이 정도 크기가 편안한가요?';

export const ROUTE: Record<ListenRoute, { label: string; hint?: string; icon: ReactNode }> = {
  speaker: { label: '휴대폰·태블릿 스피커', icon: <DeviceMobileSpeaker size={26} /> },
  'ha-stream': { label: '보청기로 바로 연결', hint: '블루투스', icon: <Bluetooth size={26} /> },
  'ci-stream': { label: '인공와우로 바로 연결', hint: '블루투스', icon: <Bluetooth size={26} /> },
  wired: { label: '유선 이어폰·헤드폰', icon: <Headphones size={26} /> },
  external: { label: 'TV·외부 연결 장치', hint: '넥루프, TV 커넥터, 리모트 마이크', icon: <Television size={26} /> },
  unknown: { label: '잘 모르겠어요', hint: '스피커라고 생각하고 맞출게요', icon: <Question size={26} /> },
};
const ROUTES = Object.keys(ROUTE) as ListenRoute[];

function RouteStep({ onNext }: { onNext: () => void }) {
  const route = useProfile((p) => p.check.route ?? null);
  const pick = (r: ListenRoute) => profileStore.set((s) => ({ check: { ...s.check, route: r } }));
  return (
    <div className={css.single}>
      <StageHead title="지금 어떻게 듣고 계세요?" why="듣는 길에 따라 알맞은 크기가 달라요. 길마다 따로 기억해 둘게요." />
      <ChoiceList<ListenRoute>
        name="route" legend="듣는 방법" columns={2}
        choices={ROUTES.map((r) => ({ value: r, label: ROUTE[r].label, hint: ROUTE[r].hint, art: ROUTE[r].icon }))}
        value={route} onChange={pick}
      />
      {isStreamRoute(route) && (
        <p className={css.callout}>
          기기로 바로 들으면 기기의 잡음 줄이기가 말소리를 바꿀 수 있어요. 그래서 마지막 ‘소음 속 숫자’는 참고로만 볼게요.
        </p>
      )}
      <div className={css.actions}>
        <button type="button" className={`${css.primary} sq`} disabled={!route} onClick={onNext}>이 방법으로 크기 맞추기</button>
      </div>
    </div>
  );
}

function LevelStep({ onDone, onBackToRoute }: { onDone: StageProps['onDone']; onBackToRoute: () => void }) {
  const route = useProfile((p) => p.check.route ?? 'unknown');
  const saved = checkStore.get().gainByRoute[route];
  const [gain, setGain] = useState(saved ?? DEFAULT_GAIN_DB);
  const [ref, setRef] = useState<{ buf: AudioBuffer; bars: SpecBar[] } | null>(null);
  const [looping, setLooping] = useState(false);
  const [played, setPlayed] = useState(false);
  const [pb, setPb] = useState<Playback | null>(null);
  const [none, setNone] = useState(false);
  const live = useRef<LivePlayback | null>(null);
  const gainRef = useRef(gain);
  const guard = useSilenceGuard();
  const { blocked } = guard;
  const band = usePlayheadBand(pb, ref?.bars ?? null);

  useEffect(() => {
    let alive = true;
    loadText(REF_TEXT, CHECK_VOICES).then((buf) => alive && setRef({ buf, bars: spectralBars(buf, 60) })).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => { gainRef.current = gain; live.current?.setGain(gain); }, [gain]);

  // loop the reference sentence while "틀기" is on; the slider changes the gain live
  useEffect(() => {
    if (!looping || !ref) return;
    let alive = true;
    (async () => {
      await unlock().catch(() => {});
      if (!audioRunning()) { blocked(); setLooping(false); return; }
      while (alive) {
        haptic('tap');
        const p = playLive(ref.buf, gainRef.current);
        live.current = p;
        setPb(p);
        setPlayed(true);
        await p.done;
        if (!alive) break;
        await sleep(600);
      }
    })();
    return () => { alive = false; live.current?.stop(); live.current = null; };
  }, [looping, ref, blocked]);

  const confirm = () => {
    setLooping(false);
    checkStore.set((s) => ({ gainByRoute: { ...s.gainByRoute, [route]: gain } }));
    onDone('next');
  };

  return (
    <div className={css.split}>
      <div className={css.left}>
        <StageHead
          title="편하게 들리는 크기로 맞춰요"
          why="기기 볼륨은 절반쯤에 두고 여기서 조절해 주세요. 크게 해도 편하면 그게 맞는 크기예요."
          extra={
            <p className={css.routeLine}>
              듣는 방법 <b>{ROUTE[route].label}</b>
              <button type="button" onClick={onBackToRoute}>바꾸기</button>
            </p>
          }
        />
        <Pad
          doka={looping ? 'listening' : 'idle'}
          band={band}
          active={looping}
          status={<PlayStatus playing={looping} what="기준 문장" idle={played ? '멈춤' : '틀기 전'} />}
          wave={<SpectralWave bars={ref?.bars ?? null} playback={looping ? pb : null} height={88} label={`기준 문장 ‘${REF_TEXT}’의 소리 모양`} />}
          foot={<>기계 생성 음성 · 남성 3 · “{REF_TEXT}”</>}
        >
          <button type="button" className={`${css.play} sq`} onClick={() => setLooping((v) => !v)} disabled={!ref} aria-pressed={looping}>
            {looping ? <Pause size={24} weight="fill" aria-hidden /> : <Play size={24} weight="fill" aria-hidden />}
            {!ref ? '준비 중' : looping ? '멈추기' : '기준 소리 틀기'}
          </button>
        </Pad>
      </div>

      <div className={css.right}>
        <div className={css.levelHead}>
          <span>재생 크기</span>
          <b className="mono">{gain === 0 ? '0' : `−${Math.abs(gain)}`}<small> dB</small></b>
        </div>
        <LevelSlider value={gain} onChange={setGain} label="재생 크기" />
        <p className={css.small}>소리를 튼 채로 움직이면 바로 바뀌어요. 이 크기가 앞으로 모든 소리의 기준이 돼요.</p>
        <div className={css.actions}>
          <button type="button" className={`${css.primary} sq`} onClick={confirm} disabled={!played}>이 크기로 할게요</button>
          <button type="button" className={css.quiet} onClick={() => { setLooping(false); setNone(true); }}>소리가 전혀 안 들려요</button>
        </div>
        {none && (
          <div className={css.noneBox} role="region" aria-label="소리가 안 들릴 때">
            <p>기기 볼륨, 무음 모드, 연결을 한 번 더 확인해 주세요. 그래도 안 들리면 지금은 <b>눈으로 먼저</b> 시작해요. 소리 체크는 언제든 다시 할 수 있어요.</p>
            <div className={css.actionsRow}>
              <button type="button" className={css.secondary} onClick={() => { setNone(false); setGain(Math.min(0, gain + 6)); setLooping(true); }}>더 크게 다시 들어 볼게요</button>
              <button
                type="button" className={css.quiet}
                onClick={() => {
                  profileStore.set((s) => ({ check: { ...s.check, detected: 0, discrimination: null, words: null, dinSrt: null } }));
                  finishCheck('no-sound');
                  onDone('start');
                }}
              >
                이대로 시작점 보기
              </button>
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {guard.open && (
          <SilenceHelper reason={guard.open} onRetry={async () => { await guard.retry(); setLooping(true); }} onDismiss={guard.dismiss} />
        )}
      </AnimatePresence>
    </div>
  );
}

export function Calibrate({ onDone, onProgress }: StageProps) {
  const route = useProfile((p) => p.check.route ?? null);
  const [phase, setPhase] = useState<'route' | 'level'>(route ? 'level' : 'route');
  useEffect(() => { onProgress(phase === 'route' ? 0.1 : 0.6); }, [phase, onProgress]);
  return phase === 'route'
    ? <RouteStep onNext={() => setPhase('level')} />
    : <LevelStep onDone={onDone} onBackToRoute={() => setPhase('route')} />;
}
