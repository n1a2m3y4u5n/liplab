import { createStore } from '../state/store';
import type { ListenRoute } from '../state/profile';
import type { VoicePref } from './deck';
import type { NoisePref } from './heard';

/** 듣기 연습의 빠르기: 앱 어디서나 '천천히 | 보통 | 빠르게' 순서(빠르게는 인공와우 사용자 3차 채점 4번) */
export type RatePref = 0.8 | 1 | 1.2;
export const RATE_PREFS: readonly RatePref[] = [0.8, 1, 1.2];

/**
 * 연습 화면의 개인 설정(이 기기에만). 숫자 키(1·2·3)로 답 고르기는 끌 수 있어야 한다(접근성 2차 채점: WCAG 2.1.4,
 * 한 글자 단축키는 끄거나 바꿀 수 있어야 한다). 음성 입력이나 스위치를 쓰는 사람에게 숫자 한 글자가 답을 고르면 안 된다.
 *
 * 듣기 연습의 기본 소리(보기 설정 '소리', 인공와우 사용자 3차 채점 4번): 목소리·잡음·빠르기. 연습 화면에서 고친 것은 그
 * 연습에만 쓰고 여기 기본값은 그대로 둔다(한 번 '조용'을 골랐다고 잡음 연습이 계속 꺼지지 않게).
 * `routeBefore`: 보기 설정에서 '바로 연결(블루투스)'을 켜기 전의 듣는 방법. 끄면 그것으로 되돌린다. 듣는 방법 자체는 소리
 * 체크와 같은 값(profile.check.route)에 있다.
 *
 * 저장 키는 그대로(liplab.sessionPrefs.v1): 예전 저장값에 없는 필드는 아래 기본값으로 채워진다(state/store).
 */
export type SessionPrefs = { numberKeys: boolean; voice: VoicePref; noise: NoisePref; rate: RatePref; routeBefore: ListenRoute | null };
export const sessionPrefs = createStore<SessionPrefs>('liplab.sessionPrefs.v1', { numberKeys: true, voice: 'mix', noise: 'auto', rate: 1, routeBefore: null });

/** 고르기 이름: 연습 화면 칩과 보기 설정이 같은 말을 쓴다 */
export const VOICE_PICKS: { value: VoicePref; label: string }[] = [
  { value: 'mix', label: '번갈아' },
  { value: 'f', label: '여성' },
  { value: 'm', label: '남성' },
];
export const NOISE_PICKS: { value: NoisePref; label: string }[] = [
  { value: 'auto', label: '자동' },
  { value: 'quiet', label: '조용' },
  { value: 'babble', label: '웅성거림' },
  { value: 'phone', label: '전화' },
];
/** 고른 잡음이 무엇인지 한 줄(고르기 아래) */
export const NOISE_LINE: Record<NoisePref, string> = {
  auto: '연습이 정해요. 잡음 속 연습이면 ‘쉬’ 잡음이에요',
  quiet: '잡음 없이 조용한 곳에서 들어요',
  babble: '여러 사람이 말하는 소리를 깔아요',
  phone: '전화로 듣는 소리처럼 바꿔요',
};
export const RATE_PICKS: { value: RatePref; label: string; times: string }[] = [
  { value: 0.8, label: '천천히', times: '0.8' },
  { value: 1, label: '보통', times: '1' },
  { value: 1.2, label: '빠르게', times: '1.2' },
];

/** 저장값이 손상되었거나 예전 앱이 모르는 값이면 기본값으로 읽는다 */
export function soundPrefs(p: SessionPrefs = sessionPrefs.get()): { voice: VoicePref; noise: NoisePref; rate: RatePref } {
  return {
    voice: p.voice === 'f' || p.voice === 'm' ? p.voice : 'mix',
    noise: p.noise === 'quiet' || p.noise === 'babble' || p.noise === 'phone' ? p.noise : 'auto',
    rate: (RATE_PREFS as readonly number[]).includes(p.rate) ? p.rate : 1,
  };
}
