import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 기기 안 받아 적기(결정 0021). 브라우저 음성 인식은 기본으로 소리를 서버로 보낸다. 상대의 목소리는 남의 개인 정보라,
 * `processLocally: true`(기기 안에서만 인식)가 되는 브라우저에서만 연다. 안 되면 단추 자체를 보이지 않는다.
 * 녹음은 어디에도 저장하지 않고, 받아 적은 글도 화면을 닫으면 사라진다.
 */
export type LocalStatus = 'checking' | 'no' | 'unknown' | 'downloadable' | 'installing' | 'available';

type Alt = { transcript: string };
type Res = { isFinal: boolean; 0: Alt; length: number };
type ResEvent = { resultIndex: number; results: ArrayLike<Res> };
type Recog = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; processLocally?: boolean;
  onresult: ((e: ResEvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type RecogClass = {
  new (): Recog;
  prototype: object;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
};

const LANG = 'ko-KR';
const OPTS = { langs: [LANG], processLocally: true };

function recogClass(): RecogClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecogClass; webkitSpeechRecognition?: RecogClass };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
  // 기기 안 인식을 고를 수 없는 구현(예전 Chrome·Safari)은 쓰지 않는다: 소리가 서버로 갈 수 있다
  if (!C || typeof C.available !== 'function' || !('processLocally' in C.prototype)) return null;
  return C;
}

/** '듣는 중'의 글: 확정된 부분과 아직 바뀌는 부분 */
export type Heard = { final: string; interim: string };

export function useLocalSpeech() {
  const [status, setStatus] = useState<LocalStatus>('checking');
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState<Heard>({ final: '', interim: '' });
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recog | null>(null);
  const want = useRef(false);
  // 말이 끊겨 인식이 다시 시작돼도 앞에서 받아 적은 글은 이어 붙인다
  const base = useRef('');
  const last = useRef('');

  // 화면을 열 때는 기능이 있는지만 본다. available()은 누른 뒤에 묻는다: 인식 꾸러미가 없는 일부 브라우저(헤드리스 등)는
  // 화면을 열자마자 물으면 탭이 멈췄다.
  useEffect(() => {
    setStatus(recogClass() ? 'unknown' : 'no');
    return () => {
      want.current = false;
      rec.current?.abort();
    };
  }, []);

  /** 한국어 인식 꾸러미를 기기에 받는다(한 번만, 약 60MB) */
  const install = useCallback(async () => {
    const C = recogClass();
    if (!C?.install) return;
    setStatus('installing');
    try {
      const ok = await C.install(OPTS);
      setStatus(ok ? 'available' : 'downloadable');
      if (!ok) setError('준비하지 못했어요. 잠시 뒤에 다시 해 주세요.');
    } catch {
      setStatus('downloadable');
      setError('준비하지 못했어요. 잠시 뒤에 다시 해 주세요.');
    }
  }, []);

  const start = useCallback(() => {
    const C = recogClass();
    if (!C || rec.current) return;
    const r = new C();
    r.lang = LANG;
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    r.processLocally = true;
    r.onresult = (e) => {
      let fin = '';
      let mid = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i]!;
        if (res.isFinal) fin += res[0].transcript;
        else mid += res[0].transcript;
      }
      last.current = `${base.current} ${fin.trim()}`.trim();
      setHeard({ final: last.current, interim: mid.trim() });
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      want.current = false;
      setError(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? '마이크를 쓸 수 없어요. 브라우저 설정에서 마이크를 허용해 주세요.' : '받아 적기를 멈췄어요. 다시 눌러 주세요.');
    };
    r.onend = () => {
      rec.current = null;
      base.current = last.current;
      // 말이 끊겨 저절로 멈추면, 끄지 않은 동안은 이어서 듣는다
      if (want.current) start();
      else setListening(false);
    };
    rec.current = r;
    want.current = true;
    setError(null);
    setListening(true);
    try {
      r.start();
    } catch {
      rec.current = null;
      want.current = false;
      setListening(false);
    }
  }, []);

  const stop = useCallback(() => {
    want.current = false;
    rec.current?.stop();
  }, []);

  /** 누르면: 기기 안 인식이 되는지 묻고, 되면 바로 듣기 시작. 꾸러미가 없으면 '준비' 단추로, 안 되면 한 줄 안내 */
  const begin = useCallback(async (): Promise<boolean> => {
    const C = recogClass();
    if (!C) return false;
    let s = 'unavailable';
    try {
      s = await C.available!(OPTS);
    } catch {
      /* 안 되는 것으로 본다 */
    }
    if (s === 'available') {
      setStatus('available');
      start();
      return true;
    }
    if (s === 'downloadable' || s === 'downloading') {
      setStatus('downloadable');
      return false;
    }
    setStatus('no');
    setError('이 브라우저에서는 기기 안 받아 적기를 쓸 수 없어요.');
    return false;
  }, [start]);

  const reset = useCallback(() => {
    base.current = '';
    last.current = '';
    setHeard({ final: '', interim: '' });
  }, []);

  return { status, listening, heard, error, install, begin, start, stop, reset };
}
