import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Check, Microphone, MicrophoneSlash, Play, Stop } from '@phosphor-icons/react';
import { Logo } from '../../components/Logo';
import { LiveWave } from '../../components/me/LiveWave';
import { Button } from '../../components/ui/Button';
import { Confirm } from '../../components/ui/Confirm';
import { ProgressTicks } from '../../components/ui/ProgressTicks';
import { EASE_OUT, useCalm } from '../../components/ui/useCalm';
import { useNoIndex } from '../../components/ui/useNoIndex';
import { cardsStore } from '../../state/cards';
import { VOICE_SENTENCES } from './data';
import { CONSENT_VERSION, useVoiceSessions, voiceMemory } from './meStore';
import css from './VoiceRecord.module.css';

type Step = 'intro' | 'consent' | 'asking' | 'record' | 'done' | 'denied' | 'unsupported';
const STEP_INDEX: Record<Step, number> = { intro: 0, consent: 1, asking: 1, denied: 1, unsupported: 1, record: 2, done: 3 };
const STEP_NAME = ['안내', '동의', '녹음', '끝'];
const MAX_SEC = 15;

function fmt(sec: number) {
  const s = Math.max(0, sec);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

/**
 * /v/:token — 가족이 문장 20개를 녹음한다. 로그인 없음, 녹음은 이 탭의 메모리에만(지금은).
 * 결정 0020: 안내·동의·끝 화면은 PC에서 두 칸(왼쪽 글과 단추, 오른쪽 하늘 면에 하는 일 네 줄 또는 녹음한 수), 녹음 화면은 가운데 한 칸.
 */
export function VoiceRecord() {
  const { token = '' } = useParams();
  const [params] = useSearchParams();
  const who = params.get('who') ?? '';
  // the name the learner gave on their together card; never a sample name
  const own = cardsStore.get().together.name;
  const name = own ? `${own} 님` : '보낸 분';
  const calm = useCalm();
  useNoIndex(`${name}의 목소리 부탁`);

  const [step, setStep] = useState<Step>('intro');
  const [agree, setAgree] = useState(false);
  const [i, setI] = useState(0);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [quiet, setQuiet] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const session = useVoiceSessions().find((s) => s.token === token);
  const take = session?.takes.find((t) => t.index === i);

  const stream = useRef<MediaStream | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const started = useRef(0);
  const peak = useRef(0);
  const audio = useRef<HTMLAudioElement | null>(null);

  const release = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    ctx.current?.close().catch(() => {});
    ctx.current = null;
    setAnalyser(null);
  }, []);
  useEffect(() => () => release(), [release]);

  const openMic = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setStep('unsupported'); return; }
    setStep('asking');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
      stream.current = s;
      const c = new AudioContext();
      ctx.current = c;
      const an = c.createAnalyser();
      an.fftSize = 1024;
      an.smoothingTimeConstant = 0.55;
      c.createMediaStreamSource(s).connect(an);
      setAnalyser(an);
      if (!session) voiceMemory.start(token, who || '가족');
      setStep('record');
    } catch {
      setStep('denied');
    }
  };

  const start = () => {
    if (!stream.current) return;
    audio.current?.pause();
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream.current);
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
      const sec = (performance.now() - started.current) / 1000;
      voiceMemory.put(token, { index: i, sentence: VOICE_SENTENCES[i], url: URL.createObjectURL(blob), seconds: sec });
    };
    recorder.current = r;
    started.current = performance.now();
    peak.current = 0;
    setQuiet(false);
    setElapsed(0);
    r.start();
    setRecording(true);
  };
  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    setRecording(false);
  }, []);

  // timer + "too quiet" hint + hard stop at 15 s
  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      const sec = (performance.now() - started.current) / 1000;
      setElapsed(sec);
      if (sec > 2 && peak.current < 0.06) setQuiet(true);
      if (sec >= MAX_SEC) stop();
    }, 100);
    return () => window.clearInterval(id);
  }, [recording, stop]);

  const listen = () => {
    if (!take) return;
    audio.current?.pause();
    const a = new Audio(take.url);
    audio.current = a;
    a.onended = () => setPlaying(false);
    a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };
  const next = () => {
    audio.current?.pause();
    setPlaying(false);
    if (i + 1 >= VOICE_SENTENCES.length) { voiceMemory.finish(token); release(); setStep('done'); }
    else setI(i + 1);
  };

  const stepper = (
    <div className={css.stepper}>
      <span className={css.stepName} aria-hidden>{STEP_NAME[STEP_INDEX[step]]}</span>
      <ProgressTicks total={4} index={STEP_INDEX[step]} unit="단계" label={`진행 단계: ${STEP_NAME[STEP_INDEX[step]]}`} fit="compact" />
    </div>
  );
  /** 무엇을 하는지 네 줄(이름 + 같은 크기 값). 안내와 동의 화면 오른쪽에 같은 면으로 */
  const facts = (
    <dl className={css.facts}>
      <div><dt>하는 일</dt><dd>짧은 문장 <b className="num">20</b>개를 소리 내어 읽어요</dd></div>
      <div><dt>걸리는 시간</dt><dd>약 <b className="num">6</b>분. 중간에 쉬어도 돼요</dd></div>
      <div><dt>쓰이는 곳</dt><dd>{name}의 듣기 연습에만 써요</dd></div>
      <div><dt>지우기</dt><dd>이 링크에서 언제든 바로 지워요</dd></div>
    </dl>
  );
  const fade = calm ? { initial: { opacity: 0 }, animate: { opacity: 1 } } : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 } };

  return (
    <div className={css.page}>
      <header className={css.top}>
        <Logo height={20} />
        {stepper}
      </header>

      <main className={css.main}>
        <AnimatePresence mode="wait" initial={false}>
          {step === 'intro' && (
            <motion.section key="intro" className={css.split} {...fade} exit={{ opacity: 0 }} transition={{ duration: 0.36, ease: EASE_OUT }}>
              <div className={css.card}>
              <p className={css.from}>{name}이 부탁했어요</p>
              <h1 className={css.title}>{who ? `${who}의 목소리로` : '당신의 목소리로'}<br />듣기 연습을 하고 싶어요</h1>
              <p className={css.lead}>매일 듣는 목소리라 실제 대화에 가까워져요.</p>
              {facts}
              <Button variant="primary" onClick={() => setStep('consent')} icon={<ArrowRight size={20} weight="bold" aria-hidden />}>다음: 동의 확인</Button>
              </div>
              {/* 오른쪽(휴대폰은 아래): 읽을 문장 스무 개 전부. PC에서 왼쪽 칸 높이까지 채운다(결정 0020 빈자리 금지) */}
              <div className={`${css.sample} ${css.sampleAll}`}>
                <p className={css.sampleName}>이 문장들을 읽어요 <span className="num">{VOICE_SENTENCES.length}</span></p>
                <ul className={css.lines}>{VOICE_SENTENCES.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            </motion.section>
          )}

          {step === 'consent' && (
            <motion.section key="consent" className={css.split} {...fade} exit={{ opacity: 0 }} transition={{ duration: 0.36, ease: EASE_OUT }}>
              <div className={css.card}>
              <h1 className={css.title}>녹음하기 전에<br />확인해 주세요</h1>
              <label className={`${css.check} sq`} data-on={agree || undefined}>
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="visually-hidden" />
                <span className={css.box} aria-hidden>{agree && <Check size={18} weight="bold" />}</span>
                <span>제 목소리를 {name}의 듣기 연습에만 쓰는 데 동의해요. 언제든 삭제를 요청할 수 있어요.</span>
              </label>
              <p className={css.keep}>녹음은 연습용으로만 보관하고, 삭제하면 바로 지워져요.</p>
              <p className={css.lead}>동의서 <span className="num">{CONSENT_VERSION.voice.replace(/\s*·\s*/g, ', ')}</span>와 동의 시각을 남겨요.</p>
              <p className={css.lead}>마이크를 물어보면 ‘허용’을 눌러 주세요.</p>
              <div className={css.row}>
                <Button variant="primary" disabled={!agree} onClick={openMic} icon={<Microphone size={20} weight="fill" aria-hidden />}>마이크 켜고 시작하기</Button>
                <button type="button" className={css.ghost} onClick={() => setStep('intro')}>안내 다시 보기</button>
              </div>
              </div>
              {facts}
            </motion.section>
          )}

          {step === 'asking' && (
            <motion.section key="asking" className={css.card} {...fade} exit={{ opacity: 0 }}>
              <h1 className={css.titleSm}>마이크 허용을 기다리고 있어요</h1>
              <p className={css.lead}>주소창 근처에 뜬 창에서 ‘허용’을 눌러 주세요.</p>
            </motion.section>
          )}

          {(step === 'denied' || step === 'unsupported') && (
            <motion.section key="denied" className={css.card} {...fade} exit={{ opacity: 0 }}>
              <MicrophoneSlash size={40} aria-hidden className={css.bigIcon} />
              <h1 className={css.titleSm}>{step === 'denied' ? '마이크를 쓸 수 없어요' : '이 브라우저에서는 녹음할 수 없어요'}</h1>
              <p className={css.lead}>
                {step === 'denied'
                  ? '주소창 왼쪽 자물쇠에서 마이크를 ‘허용’으로 바꿔 주세요.'
                  : '휴대폰의 기본 브라우저(크롬, 사파리)로 이 링크를 열어 주세요.'}
              </p>
              {step === 'denied' && <Button variant="primary" onClick={openMic}>다시 시도하기</Button>}
            </motion.section>
          )}

          {step === 'record' && (
            <motion.section key="record" className={css.rec} {...fade} exit={{ opacity: 0 }} transition={{ duration: 0.36, ease: EASE_OUT }}>
              <ProgressTicks
                total={VOICE_SENTENCES.length}
                index={i}
                unit="문장"
                label="녹음한 문장"
                isDone={(k) => !!session?.takes.some((t) => t.index === k)}
              />

              <AnimatePresence mode="wait" initial={false}>
                <motion.h1
                  key={i}
                  className={css.sentence}
                  initial={calm ? { opacity: 0 } : { opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={calm ? { opacity: 0 } : { opacity: 0, x: -12, transition: { duration: 0.16 } }}
                  transition={{ duration: 0.32, ease: EASE_OUT }}
                >
                  {VOICE_SENTENCES[i]}
                </motion.h1>
              </AnimatePresence>
              <p className={css.lead}>평소 말하듯 편하게 읽어 주세요.</p>

              <div className={`${css.well} sq`} data-rec={recording || undefined}>
                <LiveWave analyser={analyser} recording={recording} onLevel={(l) => { if (l > peak.current) peak.current = l; }} />
              </div>
              <p className={css.status} aria-live="polite">
                {recording ? (
                  <><span className={css.dot} aria-hidden />녹음 중 <span className="mono">{fmt(elapsed)}</span><span className={css.max}> / 최대 {MAX_SEC}초</span></>
                ) : take ? (
                  <><Check size={18} weight="bold" aria-hidden className={css.ok} />녹음했어요 <span className="mono">{fmt(take.seconds)}</span></>
                ) : (
                  '버튼을 누르고 문장을 읽어 주세요'
                )}
              </p>
              {recording && quiet && <p className={css.quiet}>소리가 작게 들어와요. 휴대폰을 입에 조금 더 가까이 대 주세요.</p>}

              <div className={css.controls}>
                {recording ? (
                  <Button variant="primary" onClick={stop} icon={<Stop size={20} weight="fill" aria-hidden />}>녹음 끝내기</Button>
                ) : take ? (
                  <>
                    <Button variant="secondary" onClick={listen} icon={<Play size={20} weight="fill" aria-hidden />}>{playing ? '듣는 중' : '들어 보기'}</Button>
                    <button type="button" className={css.ghost} onClick={start}><ArrowClockwise size={20} weight="bold" aria-hidden />다시 녹음</button>
                    <Button variant="primary" onClick={next} icon={<ArrowRight size={20} weight="bold" aria-hidden />}>{i + 1 >= VOICE_SENTENCES.length ? '녹음 마치기' : '다음 문장'}</Button>
                  </>
                ) : (
                  <Button variant="primary" onClick={start} icon={<Microphone size={20} weight="fill" aria-hidden />}>녹음 시작</Button>
                )}
              </div>
              {!recording && !take && (
                <button type="button" className={css.skip} onClick={next}>이 문장은 건너뛸게요</button>
              )}
            </motion.section>
          )}

          {step === 'done' && (
            <motion.section key="done" className={css.split} {...fade} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE_OUT }}>
              <div className={css.card}>
              <h1 className={css.title}>고마워요</h1>
              <p className={css.lead}>
                문장 <b className="mono">{session?.takes.length ?? 0}</b>개를 녹음했어요
                {session && session.takes.length > 0 && <>, 모두 <span className="num">{session.takes.reduce((a, t) => a + t.seconds, 0).toFixed(0)}초</span></>}.
                {' '}{name}이 이 목소리로 듣기 연습을 할 수 있어요.
              </p>
              <p className={css.keep}>녹음은 연습용으로만 보관하고, 삭제하면 바로 지워져요. 지금 이 창을 닫아도 돼요.</p>
              {!askDelete ? (
                <button type="button" className={css.skip} onClick={() => setAskDelete(true)}>내 녹음 지우기</button>
              ) : session ? (
                <Confirm label="녹음 지우기 확인" confirmLabel="모두 지우기" onConfirm={() => { voiceMemory.remove(token); setAskDelete(false); }} onCancel={() => setAskDelete(false)}>
                  <p>녹음 <span className="mono">{session.takes.length}</span>개를 모두 지울까요? <b>되돌릴 수 없어요.</b></p>
                </Confirm>
              ) : (
                <p className={css.keep}>녹음을 모두 지웠어요.</p>
              )}
              </div>
              <div className={css.tally} aria-hidden>
                <p className={css.tallyName}>녹음한 문장</p>
                <p className={css.tallyBig}><span className="num">{session?.takes.length ?? 0}</span><small>/{VOICE_SENTENCES.length}개</small></p>
                <ProgressTicks total={VOICE_SENTENCES.length} index={VOICE_SENTENCES.length} unit="문장" label="녹음한 문장" counter={false} isDone={(k) => !!session?.takes.some((t) => t.index === k)} />
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
