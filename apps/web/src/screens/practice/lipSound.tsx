import { useEffect, useMemo, useState } from 'react';
import { Eye, SpeakerHigh } from '@phosphor-icons/react';
import type { Track } from '@liplab/avatar-motion';
import { voicesFor, type ClipVoice } from '../../audio/clips';
import { unlock } from '../../audio/engine';
import type { LipClock } from '../../components/lips/clock';
import { loadClip, VOICE_NAME, type Clip } from '../../components/lips/sound';
import { trackFor } from '../../components/lips/tracks';
import type { Speed } from '../../components/lips/Transport';
import css from './lipSound.module.css';

/**
 * 독화의 '입만 | 소리와 입'(인공와우 사용자·언어재활사 검토 2026-12-09, 고치기 4차 ci 1·slp 8).
 *
 * - 소리는 듣기 연습과 같은 기계 생성 음성 클립(audio/clips의 색인)만 쓴다. 클라우드·외부 음성 합성은 부르지 않는다.
 * - 클립이 있는 말만 소리가 난다. 없는 말은 '소리와 입'이어도 입만 보이고, 무대에 그렇다고 적는다.
 * - 보통 빠르기에서만 소리가 난다(목소리를 느리게 하면 소리가 일그러진다). 그때 입은 목소리 길이에 맞춘 빠르기로 말한다
 *   (독화 연습 LipsPractice의 clock.setAudio 방식 그대로).
 * - '익숙해요'와 복습 앞으로 보내기는 입만 볼 때만 센다. 소리와 함께 본 것은 연습으로만 남는다.
 */
export type See = 'lips' | 'av';
export const SEE_OPTIONS: { value: See; label: string }[] = [
  { value: 'lips', label: '입만' },
  { value: 'av', label: '소리와 입' },
];

/** 이 빌드에서 소리를 낼 수 있는 클립 목소리(검사용 m3는 다른 목소리가 있으면 뺀다) */
function voicesOf(key: string): ClipVoice[] {
  const v = voicesFor(key);
  const practice = v.filter((x) => x !== 'm3');
  return practice.length ? practice : v;
}

/** 이 말에 들을 수 있는 기계 생성 음성 클립이 있는지 */
export const canHear = (key: string | null | undefined): boolean => !!key && voicesOf(key).length > 0;

/** '소리와 입'을 고를 때: 브라우저가 소리를 내게 하는 첫 누름(이 뒤로 소리가 난다) */
export const unlockSound = () => void unlock();

/**
 * `key`(클립 색인의 글, 문장부호 포함)의 클립과, 입이 말할 빠르기. `say`는 얼굴이 말할 글(한글만).
 * clip: undefined = 불러오는 중, null = 소리 없음. withSound: 지금 소리가 나는지(소리와 입 + 클립 + 보통 빠르기).
 */
export function useLipClip(key: string | null, say: string, see: See, speed: Speed, salt = 0) {
  const want = see === 'av' && canHear(key);
  const [got, setGot] = useState<{ key: string; salt: number; clip: Clip | null } | null>(null);
  useEffect(() => {
    if (!want || !key) return;
    let live = true;
    const vs = voicesOf(key);
    loadClip(key, vs[salt % vs.length]! as Clip['voice']).then((c) => live && setGot({ key, salt, clip: c }));
    return () => {
      live = false;
    };
  }, [want, key, salt]);
  const clip = !want ? null : got && got.key === key && got.salt === salt ? got.clip : undefined;
  const withSound = !!clip && speed === 1;
  const matched = useMemo(() => {
    if (!clip) return null;
    const base = trackFor(say, 1);
    const s = (base.speech[1] - base.speech[0]) / Math.max(0.05, clip.offset - clip.onset);
    return Math.round(Math.min(1.6, Math.max(0.6, s)) * 20) / 20;
  }, [clip, say]);
  return { clip, want, withSound, trackSpeed: withSound && matched ? matched : speed };
}

/** 소리를 입 시계에 붙인다: 소리의 말 시작이 입의 말 시작과 겹치게 */
export function useClipAudio(clock: LipClock, clip: Clip | null | undefined, track: Track | undefined, on: boolean) {
  useEffect(() => {
    clock.setAudio(on && clip && track ? { buf: clip.buf, at: track.speech[0] - clip.onset } : null);
  }, [clock, on, clip, track]);
  useEffect(() => () => clock.setAudio(null), [clock]);
}

/**
 * 무대 왼쪽 위 표(얼굴 오른쪽 위 '기계로 만든 입'과 짝): 소리가 나면 '기계 생성 음성 · 여성 1', 소리와 입인데 이 말에
 * 클립이 없거나 천천히면 '이 말은 소리 없음'처럼 소리가 안 나는 까닭 한 마디. 입만 고른 때는 아무것도 붙이지 않는다.
 */
export function SoundTag({ see, clip, speed }: { see: See; clip: Clip | null | undefined; speed: Speed }) {
  if (see !== 'av' || clip === undefined) return null;
  if (clip && speed === 1) {
    return <span className={css.tag} data-on><SpeakerHigh size={16} weight="fill" aria-hidden />기계 생성 음성<span className={css.who}>· {VOICE_NAME[clip.voice]}</span></span>;
  }
  return <span className={css.tag}><Eye size={16} weight="bold" aria-hidden />{clip ? '천천히는 소리 없음' : '이 말은 소리 없음'}</span>;
}
