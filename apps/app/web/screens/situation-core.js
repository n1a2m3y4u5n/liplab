// 장소별 상황 대화 자료 다루기 (순수 코드: 화면·파일 없이 시험할 수 있다). 자료 읽기는 situation-data.js.
// 자료는 data/situations.json. 장소마다 '짧게'(4턴)와 '길게'(8턴)가 각각 처음부터 끝까지 이어지는 대화다.
export const LENGTHS = { short: 4, long: 8 };

/** 길이 이름: 'short'(4턴) | 'long'(8턴). 옛 값('normal')·턴 수도 받아 준다 */
export function lengthKey(v) {
  if (v === 'short' || v === 'long') return v;
  if (v === 'normal') return 'long';
  const n = Number(v);
  return n && n <= 4 ? 'short' : 'long';
}

/** 말을 3토막(높낮이 선 아래 글자)으로 나눈다 */
export function splitThree(text) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (words.length < 3) return [text, '', ''];
  const out = ['', '', ''];
  words.forEach((w, i) => {
    const k = Math.min(2, Math.floor((i * 3) / words.length));
    out[k] += (out[k] ? ' ' : '') + w;
  });
  return out;
}

/** 자료(JSON)로 장소 찾기·대화 만들기 도구를 만든다 */
export function makeSituations(raw) {
const PLACES = raw.places;
const placeOf = (id) => PLACES.find((p) => p.id === id) || null;
/** 이 장소·길이의 대화 모음. 0번이 첫째 대화(place.short·long), 그다음이 place.more[길이] 의 다른 대화들 */
function dialoguesOf(place, len) { return [place[len], ...(place.more?.[len] || [])]; }
/** 이 장소·길이에 대화가 몇 개 있는지 */
function variantCount(placeId, length = 'long') {
  const place = placeOf(placeId);
  return place ? dialoguesOf(place, lengthKey(length)).length : 0;
}
/** 이 장소·길이의 variant 번째 대화를 화면이 쓰는 차례 모양으로 만든다(번호는 개수로 돌려 쓴다). 없는 장소면 null */
function placeTurns(placeId, length = 'long', variant = 0) {
  const place = placeOf(placeId);
  if (!place) return null;
  const len = lengthKey(length);
  const all = dialoguesOf(place, len);
  const v = ((Number(variant) || 0) % all.length + all.length) % all.length;
  return all[v].map((t, i) => {
    const id = `${place.id}-${len}${v ? `-v${v}` : ''}-${i}`;
    if (t.me) {
      return {
        id, stage: place.title, speaker: 'me', speakerName: '나', text: t.text, altText: t.alt || t.text,
        hardWords: [], pitchParts: splitThree(t.text),
      };
    }
    // 보기: 핵심 말 하나(정답)와 같은 장소의 다른 말 둘. 정답 자리는 차례마다 돌아간다
    const best = i % 3;
    const options = [...t.wrong];
    options.splice(best, 0, t.key);
    return {
      id, stage: place.title, speaker: 'other', speakerName: t.who || place.role, text: t.text, altText: t.text,
      hardWords: [t.key],
      quiz: { question: '방금 상대가 한 말에 가장 가까운 것은 무엇인가요?', options, best, note: `상대가 한 말: ‘${t.text}’` },
    };
  });
}

return { PLACES, placeOf, placeTurns, variantCount };
}

/** 글에서 장소를 고른다(내 상황 글 → 비슷한 장소 대화). 못 찾으면 null */
const PLACE_WORDS = [
  ['pharmacy', /약국|약사|처방전|복약/],
  ['hospital', /병원|치과|의원|진료|검진|수술|스케일링|간호|의사|이비인후과|내과|한의원/],
  ['bank', /은행|대출|통장|계좌|적금|송금|창구/],
  ['cafe', /카페|커피|아메리카노|라테|음료/],
  ['mart', /마트|편의점|슈퍼|장보기|계산대|계산원/],
  ['office', /주민센터|관공서|구청|시청|동사무소|민원|등본|서류 발급|여권/],
  ['transit', /지하철|버스|기차|역무원|승강장|환승|택시|공항|교통/],
  ['restaurant', /식당|음식점|주문|메뉴|밥집|고깃집|배달/],
  ['parcel', /택배|우체국|우편|소포|등기/],
  ['meeting', /회의|면접|팀장|상사|동료|출근|보고|회사|직장|사무/],
  ['phone', /전화|콜센터|통화|고객센터|상담원/],
];
export function placeFromText(text) {
  const t = String(text || '');
  for (const [id, re] of PLACE_WORDS) if (re.test(t)) return id;
  return null;
}
