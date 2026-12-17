// 말하기 결과의 '참고' 한 줄들(FEEDAUD 12-17): 어느 글자의 어느 소리가 어떻게 들렸는지, 크기·빠르기.
// 글자 표시는 채점기의 '다시 들어 볼 소리'(결정 0030) 하나뿐이다. 채점기는 거짓 표시 2% 문턱을 넘을 때만 글자를 주므로,
// 글자가 없으면 '없었어요'(잘 알아들음) 또는 '잘 안 들렸어요'(가려내지 못함)라고만 하고 아무 글자도 짚지 않는다.
// 주어는 앱이다('앱에는 … 들렸어요'). 맞다·틀리다, 발음이 나쁘다는 말과 숫자는 쓰지 않는다.

export const PART = { o: '첫소리', n: '모음', c: '받침' };
const NTH = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째'];

const ONSETS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const VOWELS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const isSyl = (c) => c >= '가' && c <= '힣';
const isVowel = (j) => VOWELS.includes(j);

/** 자모 이름 뒤 조사: 자음 이름(기역·미음…)은 받침으로 끝나 '이·을', 모음 이름(아·어…)은 '가·를' */
export const ga = (j) => (isVowel(j) ? '가' : '이');
export const reul = (j) => (isVowel(j) ? '를' : '을');

/** 한 음절 → [첫소리, 모음, 받침('' 없음)] */
export function split(ch) {
  if (!ch || !isSyl(ch)) return null;
  const c = ch.charCodeAt(0) - 0xac00;
  return [ONSETS[Math.floor(c / 588)], VOWELS[Math.floor((c % 588) / 28)], FINALS[c % 28]];
}
function join([o, v, f]) {
  const L = ONSETS.indexOf(o); const V = VOWELS.indexOf(v); const T = FINALS.indexOf(f);
  return L < 0 || V < 0 || T < 0 ? null : String.fromCharCode(0xac00 + (L * 21 + V) * 28 + T);
}

/** 문장에서 n번째(0부터) 한글 음절과 그 음절이 든 어절. 없으면 null */
export function syllableAt(text, n) {
  let k = 0;
  const s = String(text || '');
  for (let i = 0; i < s.length; i += 1) {
    if (!isSyl(s[i])) continue;
    if (k === n) {
      const a = s.lastIndexOf(' ', i) + 1; const b = s.indexOf(' ', i);
      const word = s.slice(a, b < 0 ? s.length : b).replace(/[?!.,~…]+$/, '');
      const nth = [...s.slice(a, i)].filter(isSyl).length; // 어절 안에서 몇째 글자(0부터)
      const twice = [...s].filter((c) => c === s[i]).length > 1;
      return { ch: s[i], word, nth, twice };
    }
    k += 1;
  }
  return null;
}

/**
 * 채점기의 recheck 하나({syllable, token:'o:ㅅ', alt:'o:ㄷ'|null}) → 화면에 쓸 모양.
 * token 은 소리 나는 대로의 자모라(연음·받침 대표음) 적힌 글자와 다를 수 있다. 다르면 '‘을’ 자리에서 소리 나는 첫소리 ㅂ'처럼 말하고
 * 입 모양 견주기 글자(altCh)는 만들지 않는다.
 */
export function recheckView(text, hit) {
  if (!hit || typeof hit.token !== 'string' || !Number.isInteger(hit.syllable)) return null;
  const at = syllableAt(text, hit.syllable);
  const [kind, target] = hit.token.split(':');
  const part = PART[kind];
  if (!at || !part || !target) return null;
  const alt = typeof hit.alt === 'string' && hit.alt.startsWith(`${kind}:`) ? hit.alt.slice(2) : '';
  const jamo = split(at.ch);
  const slot = { o: 0, n: 1, c: 2 }[kind];
  const spelled = !!jamo && jamo[slot] === target;
  let altCh = null;
  if (alt && spelled) { const j = [...jamo]; j[slot] = alt; altCh = join(j); }
  // 같은 글자가 문장에 또 있으면 어느 것인지: '‘천천히’ 둘째 글자 ‘천’'
  const name = at.twice ? `‘${at.word}’ ${NTH[at.nth] ?? `${at.nth + 1}번째`} 글자 ‘${at.ch}’` : `‘${at.ch}’`;
  const where = spelled ? `${name}의 ${part} ${target}` : `${name} 자리에서 소리 나는 ${part} ${target}`;
  const line = alt ? `앱에는 ${where}${ga(target)} ${alt}처럼 들렸어요.` : `${where}${reul(target)} 한 번 더 들어 볼까요?`;
  return { ...at, part, target, alt: alt || null, altCh, line };
}

/** 글자 표시가 없을 때의 한 줄. 점수를 못 낸 녹음(보류·서버 사정)이면 '' */
export function noMarkLine(res) {
  if (res?.kind !== 'band') return '';
  if (res.noisy) return '주변 소리가 섞여서 글자는 짚지 않았어요.';
  // 채점기는 확실할 때만 글자를 짚어 놓치는 것이 많다(합성 음성 일부러 틀린 9문장 중 1문장만 짚음, FEEDAUD 12-17). '없었어요'로 안심시키지 않는다
  if (res.band === 'high') return '이번에는 앱이 짚은 글자가 없어요. 글자는 앱이 확실할 때만 짚어요.';
  return '어느 글자가 다르게 들렸는지는 잘 안 들렸어요. 본보기와 내 목소리를 번갈아 들어 보세요.';
}

/** 빠르기: 말한 길이(앞뒤 조용한 곳 뺌) ÷ 본보기 길이. 본보기 길이를 모르면 null */
export function paceOf(mineSec, modelSec) {
  if (!(mineSec > 0) || !(modelSec > 0)) return null;
  const r = mineSec / modelSec;
  if (r > 1.45) return { key: 'slow', text: '본보기보다 천천히 말했어요' };
  if (r < 0.7) return { key: 'fast', text: '본보기보다 빠르게 말했어요' };
  return { key: 'ok', text: '빠르기는 본보기와 비슷해요' };
}

/** 크기: 기기에서 잰 평균(0~1, 알맞은 띠 0.35~0.75)과 서버가 잰 찌그러짐·작음(level) */
export function loudOf(avg, level = {}) {
  if (level.loud) return { key: 'loud', text: '소리가 너무 커서 찌그러졌어요' };
  if (level.quiet || (avg != null && avg < 0.35)) return { key: 'quiet', text: '목소리가 조금 작았어요' };
  if (avg != null && avg > 0.75) return { key: 'loud', text: '목소리가 조금 컸어요' };
  if (avg == null) return null;
  return { key: 'ok', text: '크기는 알맞았어요' };
}
