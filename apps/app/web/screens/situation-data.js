// 장소별 상황 대화 자료 읽기 (브라우저·번들러용). 자료는 data/situations.json.
// 속성(with { type: 'json' }) 없이 읽는다: Vite 개발 서버가 그 속성이 붙은 JSON 가져오기를 막기 때문.
import RAW from '../data/situations.json';
import { makeSituations, LENGTHS, lengthKey, splitThree, placeFromText } from './situation-core.js';

export const { PLACES, placeOf, placeTurns } = makeSituations(RAW);
export { LENGTHS, lengthKey, splitThree, placeFromText };
