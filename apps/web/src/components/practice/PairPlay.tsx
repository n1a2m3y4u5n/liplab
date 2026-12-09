import { useEffect, useRef, useState } from 'react';
import { Play, SpeakerHigh } from '@phosphor-icons/react';
import { load, play, unlock } from '../../audio/engine';
import { clipUrl } from '../../session/useSession';
import css from './PairPlay.module.css';

/**
 * 짝 듣기 단추: 소리(사, 자, 차)를 한 목소리로 차례로 들려준다. 듣기 단원 자세히와 복습이 함께 쓴다.
 * 녹음이 없는 소리가 하나라도 있으면 단추를 그리지 않는다. 보이는 글자가 단추 이름이고, 읽기 도구에는 '차례로 듣기'를 덧붙인다.
 * `round`는 글자 없이 둥근 재생 단추만(타일 모서리용).
 */
export function PairPlay({ sounds, round, className }: { sounds: string[]; round?: boolean; className?: string }) {
  const [on, setOn] = useState<number | null>(null);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  const urls = sounds.map((e) => clipUrl(e, 'f1'));
  if (urls.some((u) => !u) || sounds.length < 2) return null;
  const run = async () => {
    await unlock();
    for (let i = 0; i < sounds.length; i++) {
      if (!live.current) return;
      const buf = await load(urls[i]!);
      setOn(i);
      await play(buf).done;
      await new Promise((r) => setTimeout(r, 320));
    }
    if (live.current) setOn(null);
  };
  const icon = on === null ? <Play size={round ? 20 : 16} weight="fill" aria-hidden /> : <SpeakerHigh size={round ? 20 : 16} weight="fill" aria-hidden />;
  if (round) {
    return (
      <button type="button" className={`${css.round} ${className ?? ''}`} onClick={run} disabled={on !== null} aria-label={`${sounds.join(', ')} 차례로 듣기`}>
        {icon}
      </button>
    );
  }
  return (
    <button type="button" className={`${css.pair} ${className ?? ''}`} onClick={run} disabled={on !== null}>
      {icon}
      {/* 보이는 글자가 단추 이름: 숨긴 쉼표와 동사를 더해 "사, 자, 차 차례로 듣기"로 읽힌다 */}
      <span>{sounds.map((e, i) => <b key={e} data-on={on === i || undefined}>{i > 0 && <span className="visually-hidden">, </span>}{e}</b>)}</span>
      <span className="visually-hidden"> 차례로 듣기</span>
    </button>
  );
}
