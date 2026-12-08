import { useCallback, useEffect, useRef, useState } from 'react';
import { Microphone, Play, Stop, Trash, ArrowCounterClockwise, FloppyDisk } from '@phosphor-icons/react';
import { audioContext, envelope, play, unlock, type Playback } from '../../audio/engine';
import { Waveform } from '../Waveform';
import { Button } from '../ui/Button';
import { delRec, putRec, recKey, type Rec, type Speaker } from './store';
import { encodeWav, loadBlob, processRecording, toBuffer, decodeBlob, type Processed } from './audioProc';
import css from './RecordPanel.module.css';

type Props = { speaker: Speaker; syllable: string; existing?: Rec; onSaved: () => void };
type Phase = 'idle' | 'recording' | 'working' | 'review';

const TICKS = 28;
const MAX_MS = 4000;

function pickMime(): string | undefined {
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return m;
  }
  return undefined;
}

export function RecordPanel({ speaker, syllable, existing, onSaved }: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [cand, setCand] = useState<{ p: Processed; buf: AudioBuffer; env: number[] } | null>(null);
  const [exEnv, setExEnv] = useState<{ env: number[]; buf: AudioBuffer } | null>(null);
  const [pb, setPb] = useState<Playback | null>(null);
  const [secs, setSecs] = useState(0);
  const [hot, setHot] = useState(false);

  const meterRef = useRef<HTMLDivElement>(null);
  const dbRef = useRef<HTMLSpanElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const stopBtn = useRef<(() => void) | null>(null);
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; stopRef.current?.(); }; }, []);

  // 글자나 화자가 바뀌면 처음 상태로
  useEffect(() => {
    stopRef.current?.();
    setPhase('idle'); setCand(null); setErr(''); setMsg(''); setPb(null); setHot(false);
  }, [speaker.id, syllable]);

  useEffect(() => {
    let off = false;
    setExEnv(null);
    if (!existing) return;
    loadBlob(existing.blob).then((buf) => { if (!off) setExEnv({ buf, env: envelope(buf) }); }).catch(() => { if (!off) setErr('저장된 녹음을 읽지 못했어요. 다시 녹음해 주세요.'); });
    return () => { off = true; };
  }, [existing]);

  const shownBuf = cand?.buf ?? exEnv?.buf ?? null;
  const shownEnv = cand?.env ?? exEnv?.env ?? null;

  const listen = useCallback(async () => {
    if (!shownBuf) return;
    await unlock();
    pb?.stop();
    setPb(play(shownBuf));
  }, [shownBuf, pb]);

  const start = async () => {
    setErr(''); setMsg(''); setCand(null); setPb(null); setHot(false);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErr('이 브라우저에서는 바로 녹음할 수 없어요. 아래 "파일로 가져오기"를 써 주세요.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    } catch (e) {
      const name = (e as DOMException).name;
      setErr(name === 'NotFoundError'
        ? '마이크를 찾지 못했어요. 연결을 확인하거나 "파일로 가져오기"를 써 주세요.'
        : '마이크를 쓸 수 있게 허용해 주세요. 주소창 왼쪽 자물쇠에서 바꿀 수 있어요.');
      return;
    }
    await unlock();
    const ctx = audioContext();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    const rec = new MediaRecorder(stream, { mimeType: pickMime() });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const t0 = performance.now();
    let raf = 0;
    let peakHold = 0;
    const data = new Float32Array(an.fftSize);
    const ticks = meterRef.current ? (Array.from(meterRef.current.children) as HTMLElement[]) : [];
    const loop = () => {
      an.getFloatTimeDomainData(data);
      let s = 0, pk = 0;
      for (const v of data) { s += v * v; pk = Math.max(pk, Math.abs(v)); }
      const db = 20 * Math.log10(Math.sqrt(s / data.length) + 1e-6);
      const lit = Math.max(0, Math.min(TICKS, Math.round(((db + 60) / 60) * TICKS)));
      ticks.forEach((t, i) => { t.dataset.on = i < lit ? (i > TICKS * 0.88 ? 'hot' : '1') : ''; });
      if (dbRef.current) dbRef.current.textContent = `${Math.max(-60, Math.round(db))} dB`;
      peakHold = Math.max(peakHold, pk);
      if (peakHold > 0.98) setHot(true);
      const el = performance.now() - t0;
      setSecs(Math.min(el, MAX_MS) / 1000);
      if (el > MAX_MS) { stop(); return; }
      raf = requestAnimationFrame(loop);
    };
    let stopped = false;
    const cleanup = () => {
      cancelAnimationFrame(raf);
      src.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      ticks.forEach((t) => { t.dataset.on = ''; });
      if (dbRef.current) dbRef.current.textContent = '';
    };
    const stop = () => { if (stopped) return; stopped = true; if (rec.state !== 'inactive') rec.stop(); else cleanup(); };
    // 글자를 바꾸거나 화면을 떠날 때: 처리 없이 바로 끊어요.
    stopRef.current = () => { if (!stopped) { stopped = true; rec.onstop = null; if (rec.state !== 'inactive') rec.stop(); cleanup(); } };
    stopBtn.current = stop;
    rec.onstop = async () => {
      cleanup();
      stopRef.current = null;
      if (!alive.current) return;
      setPhase('working');
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const p = processRecording(await decodeBlob(blob));
        if (!alive.current) return;
        if (!p) { setErr('소리가 거의 잡히지 않았어요. 마이크에 조금 더 가까이 대고 다시 녹음해 주세요.'); setPhase('idle'); return; }
        const buf = toBuffer(p);
        setCand({ p, buf, env: envelope(buf) });
        setMsg(`앞뒤 빈 소리 ${p.trimmedMs}ms를 잘라 냈어요. 저장하면 크기를 맞춰요.`);
        setPhase('review');
      } catch {
        setErr('녹음을 읽지 못했어요. 다시 한 번 녹음해 주세요.');
        setPhase('idle');
      }
    };
    rec.start();
    setPhase('recording');
    setSecs(0);
    raf = requestAnimationFrame(loop);
  };

  const save = async () => {
    if (!cand) return;
    const wav = encodeWav(cand.p.samples, cand.p.sampleRate);
    await putRec({ key: recKey(speaker.id, syllable), speaker: speaker.id, syllable, blob: wav, dur: cand.p.samples.length / cand.p.sampleRate, at: Date.now() });
    pb?.stop();
    setCand(null); setPhase('idle'); setPb(null);
    setMsg('저장했어요.');
    onSaved();
  };

  const discard = () => { pb?.stop(); setCand(null); setPhase('idle'); setMsg(''); setPb(null); };
  const remove = async () => { pb?.stop(); await delRec(recKey(speaker.id, syllable)); setMsg('지웠어요.'); setPb(null); };

  const recording = phase === 'recording';
  return (
    <section className={`${css.panel} sq`} aria-label={`${syllable} 녹음`}>
      <div className={css.head}>
        <span className={css.glyph} lang="ko">{syllable}</span>
        <div className={css.who}>
          <b>{speaker.label} 목소리</b>
          <span className={css.sub}>
            {recording ? '또렷하게 한 번만 말해요' : cand ? '저장 전이에요' : existing ? '녹음이 있어요' : '아직 녹음이 없어요'}
            {existing && !cand && !recording && <span className="mono"> · {existing.dur.toFixed(2)}초</span>}
          </span>
        </div>
      </div>

      <div className={css.wave}>
        <Waveform env={shownEnv} playback={pb} band="mid" height={88} label={`${syllable} 소리의 모양`} />
        {!shownEnv && !recording && phase !== 'working' && <span className={css.waveHint}>녹음하면 소리의 모양이 여기에 나와요</span>}
        {phase === 'working' && <span className={css.waveHint}>다듬는 중이에요</span>}
      </div>

      <div className={css.meterRow} data-live={recording || undefined}>
        <div className={css.meter} ref={meterRef} role="img" aria-label="마이크 입력 크기">
          {Array.from({ length: TICKS }, (_, i) => <i key={i} />)}
        </div>
        <span className={`${css.db} mono`} ref={dbRef} aria-hidden />
        <span className={`${css.time} mono`}>{recording ? `${secs.toFixed(1)}초` : ''}</span>
      </div>
      {hot && recording && <p className={css.warn}>소리가 너무 커서 깨질 수 있어요. 마이크에서 조금 떨어져 주세요.</p>}

      <div className={css.actions}>
        {recording ? (
          <Button block icon={<Stop size={22} weight="fill" />} variant="primary" onClick={() => stopBtn.current?.()}>멈추기</Button>
        ) : cand ? (
          <>
            <Button icon={<Play size={22} weight="fill" />} variant="secondary" onClick={listen}>들어 보기</Button>
            <Button icon={<FloppyDisk size={22} />} onClick={save}>저장</Button>
            <Button icon={<ArrowCounterClockwise size={22} />} variant="quiet" onClick={discard}>다시 녹음</Button>
          </>
        ) : (
          <>
            <Button icon={<Microphone size={22} weight="fill" />} onClick={start} disabled={phase === 'working'}>{existing ? '다시 녹음' : '녹음 시작'}</Button>
            {existing && <Button icon={<Play size={22} weight="fill" />} variant="secondary" onClick={listen}>들어 보기</Button>}
            {existing && <Button icon={<Trash size={22} />} variant="quiet" onClick={remove}>지우기</Button>}
          </>
        )}
      </div>
      <p className={css.status} role="status" aria-live="polite">{err ? '' : msg}</p>
      {err && <p className={css.err} role="alert">{err}</p>}
      <p className={css.note}>에코 제거, 소음 억제, 자동 음량 조절은 꺼서 녹음해요.</p>
    </section>
  );
}
