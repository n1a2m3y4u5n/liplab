import { createStore } from '../state/store';

/**
 * 연습 화면의 개인 설정(이 기기에만). 숫자 키(1·2·3)로 답 고르기는 끌 수 있어야 한다(접근성 2차 채점: WCAG 2.1.4,
 * 한 글자 단축키는 끄거나 바꿀 수 있어야 한다). 음성 입력이나 스위치를 쓰는 사람에게 숫자 한 글자가 답을 고르면 안 된다.
 */
export type SessionPrefs = { numberKeys: boolean };
export const sessionPrefs = createStore<SessionPrefs>('liplab.sessionPrefs.v1', { numberKeys: true });
