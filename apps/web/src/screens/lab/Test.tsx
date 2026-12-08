import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m as motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowCounterClockwise, Pause, Play, SpeakerHigh, Check } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { Waveform } from '../../components/Waveform';
import { envelope, load, play, unlock, type Playback } from '../../audio/engine';
import { loadBlob, matchGainDb } from '../../components/lab/audioProc';
import { clipUrl, type Voice } from '../../components/lab/sets';
import { hashSeed } from '../../components/lab/stats';
import { putSession, putTrial, useLabSettings, type LabData, type Session } from '../../components/lab/store';
import { buildItems, planTrials, speakerLabel, type Item } from '../../components/lab/plan';
import { genderPref } from '../../components/lab/sets';
import css from './Test.module.css';

type Step = 'intro' | 'code' | 'route' | 'volume' | 'trial' | 'done';
type Props = { data: LabData; onImmersive: (on: boolean) => void; goPrepare: () => void; goResults: () => void };

const ROUTES = [
  { value: 'speaker', label: '휴대폰·태블릿 스피커' },
  { value: 'hearing-aid', label: '보청기로 바로 연결' },
  { value: 'ci', label: '인공와우로 바로 연결' },
  { value: 'wired', label: '유선 이어폰·헤드폰' },
  { value: 'external', label: 'TV·외부 연결 장치' },
  { value: 'unknown', label: '잘 모르겠어요' },
];
const ROUTE_LABEL = Object.fromEntries(ROUTES.map((r) => [r.value, r.label]));

const GAIN_STEPS = 11; // 0..10  ->  -24 .. +6 dB
const stepToDb = (s: number) => -24 + s * 3;

type Entry = { buf: AudioBuffer; match: number };
const keyOf = (it: Item) => (it.source === 'A' ? `A:${it.syllable}:${it.voiceKey}` : `B:${it.syllable}`);

export function Test({ data, onImmersive, goPrepare, goResults }: Props) {
  const s = useLabSettings();
  const reduce = useReducedMotion();
  const [step, setStep] = useState<Step>('intro');
  const [code, setCode] = useState('');
  const [route, setRoute] = useState<string | null>(null);
  const [gainStep, setGainStep] = useState(7);
  const [quit, setQuit] = useState(false);
  const [answered, setAnswered] = useState(0);
  const [run, setRun] = useState<{ items: Item[]; session: Session } | null>(null);
  const [bufs, setBufs] = useState<Map<string, Entry>>(new Map());
  const [ready, setReady] = useState(false);
  const [preErr, setPreErr] = useState(false);
  const [samplePb, setSamplePb] = useState<Playback | null>(null);
  const sampleStop = useRef<Playback | null>(null);

  const base = useMemo(() => buildItems(s, data.recs), [s, data.recs]);
  const recBlobs = useMemo(() => new Map(data.recs.filter((r) => r.speaker === s.testSpeaker).map((r) => [r.syllable, r.blob])), [data.recs, s.testSpeaker]);

  useEffect(() => { onImmersive(step !== 'intro' && step !== 'done'); }, [step, onImmersive]);
  useEffect(() => () => onImmersive(false), [onImmersive]);

  // 소리 미리 읽기
  useEffect(() => {
    let off = false;
    setReady(false); setPreErr(false);
    const uniq = new Map<string, Item>();
    base.forEach((it) => uniq.set(keyOf(it), it));
    (async () => {
      const m = new Map<string, Entry>();
      let failed = false;
      await Promise.all([...uniq.entries()].map(async ([k, it]) => {
        try {
          const buf = it.source === 'A' ? await load(clipUrl(it.syllable, it.voiceKey as Voice)) : await loadBlob(recBlobs.get(it.syllable)!);
          m.set(k, { buf, match: matchGainDb(buf) });
        } catch { failed = true; }
      }));
      if (off) return;
      setBufs(m); setPreErr(failed); setReady(true);
    })();
    return () => { off = true; };
  }, [base, recBlobs]);

  const usable = useMemo(() => base.filter((it) => bufs.has(keyOf(it))), [base, bufs]);
  const nextCode = () => `P${String(new Set(data.sessions.map((x) => x.participant)).size + 1).padStart(2, '0')}`;

  const begin = () => { setCode(nextCode()); setStep('code'); };
  const codeOk = /^[A-Za-z0-9_-]{1,12}$/.test(code.trim());

  const stopSample = () => { sampleStop.current?.stop(); sampleStop.current = null; };
  useEffect(() => stopSample, []);
  const sample = async (db = stepToDb(gainStep)) => {
    const it = usable.find((x) => x.source === 'A') ?? usable[0];
    if (!it) return;
    const e = bufs.get(keyOf(it))!;
    await unlock();
    stopSample();
    const p = play(e.buf, { gainDb: db + e.match });
    sampleStop.current = p; setSamplePb(p);
  };

  const startTrials = async () => {
    stopSample();
    await unlock();
    const startedAt = Date.now();
    const seed = hashSeed(`${code.trim()}:${startedAt}`);
    const items = planTrials(s, data.recs, seed).filter((it) => bufs.has(keyOf(it)));
    const session: Session = {
      id: `${code.trim()}-${startedAt.toString(36)}`, participant: code.trim(), route: route ?? 'unknown',
      gainDb: stepToDb(gainStep), startedAt, seed, speakerId: s.testSpeaker, speakerLabel: speakerLabel(s, s.testSpeaker),
      voicePref: genderPref(speakerLabel(s, s.testSpeaker)), sets: s.sets, total: items.length,
    };
    await putSession(session);
    setRun({ items, session }); setAnswered(0); setQuit(false);
    setStep('trial');
  };

  const slide = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.16 } }
    : { initial: { opacity: 0, x: 28 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -20 }, transition: { duration: 0.36, ease: [0.22, 1, 0.36, 1] as const } };

  const back = () => { stopSample(); setStep(step === 'code' ? 'intro' : step === 'route' ? 'code' : 'route'); };
  const setupIdx = { intro: 0, code: 1, route: 2, volume: 3 } as Record<string, number>;

  if (step === 'trial' && run) {
    return (
      <Runner
        run={run} bufs={bufs} onAnswered={setAnswered}
        onFinish={(q) => { setQuit(q); setStep('done'); }}
      />
    );
  }

  return (
    <div className={css.wrap}>
      {step !== 'intro' && step !== 'done' && (
        <div className={css.setupTop}>
          <button type="button" className={css.iconBtn} onClick={back} aria-label="이전 단계"><ArrowLeft size={24} weight="bold" /></button>
          <ol className={css.ticks} aria-label={`4단계 중 ${setupIdx[step] + 1}단계`}>
            {[0, 1, 2, 3].map((i) => <li key={i} data-on={i <= setupIdx[step] || undefined} />)}
          </ol>
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
        {step === 'intro' && (
          <motion.section key="intro" className={css.step} {...slide}>
            <h2 className={css.h1}>청력검사가 아니에요</h2>
            <p className={css.bigLead}>
              어떤 소리를 사람 목소리로 다시 녹음해야 하는지 알아보는 연구용 확인이에요. 결과는 이 기기에만 저장돼요.
            </p>
            <p className={css.lead}>소리를 듣고, 세 글자 중 들린 것을 눌러요. 정답은 알려 주지 않아요. 맞고 틀리는 건 중요하지 않으니 편하게 해 주세요. 힘들면 언제든 멈출 수 있어요.</p>
            {data.error && <p className={css.warn}>이 브라우저에서는 저장할 수 없어요. 시크릿 창이 아닌지 확인해 주세요.</p>}
            {!data.ready || !ready ? (
              <p className={css.small} role="status">소리를 준비하고 있어요</p>
            ) : usable.length === 0 ? (
              <div className={css.block}>
                <p className={css.warn}>들려줄 소리가 아직 없어요. 준비 화면에서 묶음을 고르고 사람 녹음을 채워 주세요.</p>
                <Button variant="secondary" onClick={goPrepare}>준비 화면으로</Button>
              </div>
            ) : (
              <>
                <p className={`${css.meta} mono`}>소리 {usable.length}개 · 약 {Math.max(1, Math.round((usable.length * 6) / 60))}분</p>
                {preErr && <p className={css.warn}>일부 소리를 읽지 못해서 뺐어요.</p>}
                <Button block onClick={begin}>알겠어요, 시작할게요</Button>
              </>
            )}
          </motion.section>
        )}

        {step === 'code' && (
          <motion.section key="code" className={css.step} {...slide}>
            <h2 className={css.h1}>참여 코드</h2>
            <p className={css.lead}>이름은 쓰지 않아요. 연구하시는 분이 알려 준 코드를 넣어 주세요.</p>
            <label htmlFor="pcode" className="visually-hidden">참여 코드</label>
            <input id="pcode" className={`${css.code} mono sq`} value={code} maxLength={12} autoComplete="off" spellCheck={false}
              onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <Button block disabled={!codeOk} onClick={() => setStep('route')}>다음</Button>
          </motion.section>
        )}

        {step === 'route' && (
          <motion.section key="route" className={css.step} {...slide}>
            <h2 className={css.h1}>지금 소리를 어떻게 듣고 있나요?</h2>
            <ChoiceList<string> name="route" legend="듣는 방법" value={route} onChange={setRoute} choices={ROUTES} />
            <Button block disabled={!route} onClick={() => setStep('volume')}>다음</Button>
          </motion.section>
        )}

        {step === 'volume' && (
          <motion.section key="volume" className={css.step} {...slide}>
            <h2 className={css.h1}>편한 크기로 맞춰요</h2>
            <p className={css.lead}>소리를 들어 보고, 크지도 작지도 않게 맞춰 주세요. 기기 자체 음량도 함께 써도 돼요.</p>
            <div className={css.sample}>
              <Waveform env={usable.length ? envelope(bufs.get(keyOf(usable.find((x) => x.source === 'A') ?? usable[0]))!.buf) : null} playback={samplePb} band="mid" height={72} label="들어 보는 소리의 모양" />
              <Button variant="secondary" icon={<Play size={22} weight="fill" />} onClick={() => void sample()}>소리 들어 보기</Button>
            </div>
            <div className={css.slider}>
              <label htmlFor="gain" className={css.sliderLabel}><span>작게</span><span>크게</span></label>
              <input
                id="gain" type="range" min={0} max={GAIN_STEPS - 1} step={1} value={gainStep}
                aria-valuetext={`${gainStep + 1} / ${GAIN_STEPS}단계`}
                onChange={(e) => setGainStep(Number(e.target.value))}
                onPointerUp={() => void sample()} onKeyUp={() => void sample()}
              />
              <div className={css.sliderTicks} aria-hidden>{Array.from({ length: GAIN_STEPS }, (_, i) => <i key={i} data-on={i === gainStep || undefined} />)}</div>
            </div>
            <Button block icon={<Check size={22} weight="bold" />} disabled={!ready} onClick={() => void startTrials()}>이 크기가 편해요</Button>
          </motion.section>
        )}

        {step === 'done' && (
          <motion.section key="done" className={css.step} {...slide}>
            <h2 className={css.h1}>{quit ? '여기까지 저장했어요' : '끝났어요. 고맙습니다'}</h2>
            <p className={css.bigLead}>{answered}개를 답했어요. 결과는 이 기기에만 저장돼요.</p>
            <p className={css.lead}>여기서는 점수를 보여 주지 않아요. 맞고 틀린 것과 상관없이 큰 도움이 됐어요.</p>
            <div className={css.row}>
              <Button variant="ink" onClick={() => { setRoute(null); setStep('intro'); }}>다음 참여자</Button>
              <Button variant="quiet" onClick={goResults}>결과 보기 (연구자)</Button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

/* 문제 진행 */
type RunnerProps = {
  run: { items: Item[]; session: Session };
  bufs: Map<string, Entry>;
  onAnswered: (n: number) => void;
  onFinish: (quit: boolean) => void;
};

function Runner({ run, bufs, onAnswered, onFinish }: RunnerProps) {
  const reduce = useReducedMotion();
  const { items, session } = run;
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<'wait' | 'playing' | 'ready'>('wait');
  const [replays, setReplays] = useState(0);
  const [pb, setPb] = useState<Playback | null>(null);
  const [paused, setPaused] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const cur = useRef<Playback | null>(null);
  const endAt = useRef(0);
  const replayed = useRef(false);
  const lock = useRef(false);
  const done = useRef(0);

  const item = items[i];
  const entry = bufs.get(keyOf(item))!;
  const env = useMemo(() => envelope(entry.buf), [entry]);

  const stop = useCallback(() => { const p = cur.current; cur.current = null; p?.stop(); }, []);
  const start = useCallback(() => {
    stop();
    const p = play(entry.buf, { gainDb: session.gainDb + entry.match });
    cur.current = p; setPb(p); setPhase('playing');
    void p.done.then(() => {
      if (cur.current !== p) return;
      endAt.current = performance.now();
      setPhase('ready');
    });
  }, [entry, session.gainDb, stop]);

  // 문제가 바뀔 때마다 잠깐 쉬었다가 자동 재생
  useEffect(() => {
    setReplays(0); replayed.current = false; lock.current = false; setPhase('wait'); setPb(null);
  }, [i]);
  useEffect(() => {
    if (paused) { stop(); return; }
    setPhase('wait');
    const t = window.setTimeout(start, 450);
    return () => { window.clearTimeout(t); stop(); };
  }, [i, paused, start, stop]);

  const replay = useCallback(() => {
    if (paused || phase === 'playing' || phase === 'wait' || replays >= 1) return;
    replayed.current = true; setReplays((n) => n + 1);
    start();
  }, [paused, phase, replays, start]);

  const answer = useCallback((choice: string) => {
    if (paused || phase !== 'ready' || lock.current) return;
    lock.current = true;
    const rt = Math.round(performance.now() - endAt.current);
    void putTrial({
      id: `${session.id}-${String(i).padStart(3, '0')}`, sessionId: session.id, participant: session.participant, order: i,
      set: item.set, syllable: item.syllable, options: item.options.join(''), source: item.source, voice: item.voice, rep: item.rep,
      choice, correct: choice === item.syllable, rtMs: rt, replayed: replayed.current, at: Date.now(),
    });
    done.current += 1; onAnswered(done.current);
    if (i + 1 >= items.length) { stop(); onFinish(false); } else setI(i + 1);
  }, [paused, phase, session, i, item, items.length, onAnswered, onFinish, stop]);

  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space') { e.preventDefault(); replay(); return; }
      if (e.key >= '1' && e.key <= '3') { e.preventDefault(); const c = item.options[Number(e.key) - 1]; if (c) answer(c); }
    };
    const ku = (e: KeyboardEvent) => { if (e.code === 'Space') e.preventDefault(); };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
  }, [replay, answer, item]);

  const label = phase === 'playing' ? '재생 중' : phase === 'ready' ? '들은 소리를 골라 주세요' : '곧 들려 드려요';

  if (paused) {
    return (
      <div className={css.trialPage}>
        <div className={css.pauseBox}>
          <h2 className={css.h1}>잠시 쉬어요</h2>
          <p className={css.bigLead}>{done.current}개 답했어요. 편할 때 이어서 해요.</p>
          {!confirmQuit ? (
            <div className={css.col}>
              <Button block autoFocus icon={<Play size={22} weight="fill" />} onClick={() => setPaused(false)}>이어서 하기</Button>
              <Button block variant="quiet" onClick={() => setConfirmQuit(true)}>여기서 그만하기</Button>
            </div>
          ) : (
            <div className={css.col}>
              <p className={css.lead}>그만해도 지금까지 답한 {done.current}개는 저장돼요.</p>
              <Button block variant="ink" onClick={() => onFinish(true)}>그만하기</Button>
              <Button block autoFocus variant="quiet" onClick={() => setConfirmQuit(false)}>돌아가기</Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const enter = reduce ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.12 } } : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } };

  return (
    <div className={css.trialPage}>
      <header className={css.trialTop}>
        <Button variant="quiet" size="md" icon={<Pause size={20} weight="fill" />} onClick={() => setPaused(true)}>잠깐 쉬기</Button>
        <p className={`${css.count} mono`} aria-label={`${items.length}개 중 ${i + 1}번째`}>{i + 1} / {items.length}</p>
      </header>
      <div className={css.progress} role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={i} aria-label="진행">
        {items.map((_, k) => <i key={k} data-on={k < i || undefined} data-now={k === i || undefined} />)}
      </div>

      <motion.div key={i} className={css.trial} {...enter}>
        <p className={css.status} data-playing={phase === 'playing' || undefined} role="status" aria-live="polite">
          <SpeakerHigh size={28} weight={phase === 'playing' ? 'fill' : 'regular'} aria-hidden />
          <span>{label}</span>
        </p>
        <div className={css.waveBox}>
          <Waveform env={env} playback={pb} band="mid" height={120} label="들려주는 소리의 모양" />
        </div>
        <div className={css.replayRow}>
          <Button variant="secondary" size="md" icon={<ArrowCounterClockwise size={20} weight="bold" />} disabled={phase !== 'ready' || replays >= 1} onClick={replay}>
            {replays >= 1 ? '다시 듣기를 썼어요' : '한 번 더 듣기'}
          </Button>
          {replays < 1 && <span className={`${css.kbd} mono`} aria-hidden>Space</span>}
        </div>

        <div className={css.answers} role="group" aria-label="들은 소리 고르기">
          {item.options.map((o, k) => (
            <motion.button
              key={o} type="button" className={`${css.answer} sq`} disabled={phase !== 'ready'}
              whileTap={reduce || phase !== 'ready' ? undefined : { scale: 0.97 }} transition={{ type: 'spring', stiffness: 520, damping: 38 }}
              onClick={() => answer(o)} aria-label={`${k + 1}번 ${o}`}
            >
              <span className={`${css.num} mono`} aria-hidden>{k + 1}</span>
              <span className={css.glyph} lang="ko">{o}</span>
            </motion.button>
          ))}
        </div>
      </motion.div>
    </div>
  );
}

export { ROUTE_LABEL };
