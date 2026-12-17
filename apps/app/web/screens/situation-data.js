// 장소별 상황 대화 자료 읽기 (브라우저·번들러용). 자료는 data/situations.json.
// 속성(with { type: 'json' }) 없이 읽는다: Vite 개발 서버가 그 속성이 붙은 JSON 가져오기를 막기 때문.
import RAW from '../data/situations.json';
import { makeSituations, LENGTHS, lengthKey, splitThree, placeFromText } from './situation-core.js';

export const { PLACES, placeOf, placeTurns, variantCount } = makeSituations(RAW);
export { LENGTHS, lengthKey, splitThree, placeFromText };

/* 같은 장소를 다시 열면 다른 대화가 나오게, 마지막에 한 대화 번호를 기기에 기억한다(없어도 처음 대화부터) */
const LAST_KEY = 'liplab.talk.last';
const readLast = () => { try { return JSON.parse(localStorage.getItem(LAST_KEY) || '{}') || {}; } catch { return {}; } };
/** 이 장소·길이에서 다음에 보여 줄 대화 번호 */
export function nextVariant(placeId, length) {
  const len = lengthKey(length); const n = variantCount(placeId, len);
  const last = readLast()[`${placeId}:${len}`];
  return n > 0 && Number.isInteger(last) ? (last + 1) % n : 0;
}
/** 지금 연 대화 번호를 기억 */
export function rememberVariant(placeId, length, variant) {
  try { localStorage.setItem(LAST_KEY, JSON.stringify({ ...readLast(), [`${placeId}:${lengthKey(length)}`]: variant })); } catch { /* 기억 못 해도 된다 */ }
}
