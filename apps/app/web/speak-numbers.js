// 숫자 말 맞추기: '삼십 분'·'30분', '두 시'·'2시', '이만 삼천 원'·'23,000원', '오칠일'·'571' 을 같은 말로 본다.
// 비교할 때만 쓰는 순수 코드다. 화면에는 적힌 글 그대로 보여 준다.
// 조심: '이 약은'의 '이', '사이'의 '사·이' 처럼 숫자 글자가 들어 있는 보통 낱말은 숫자로 바꾸지 않는다
//       (뒤에 세는 말이 이어지거나, 세 글자 이상 숫자 글자만으로 된 낱말일 때만 바꾼다).

const DIGIT = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const PLACE = { 십: 10, 백: 100, 천: 1000 };
const SINO = new RegExp(`^[영공일이삼사오육칠팔구십백천만]+$`);
const NATIVE = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12, 스물: 20, 스물한: 21, 스물두: 22 };
// 세는 말(긴 것부터). '일'(날)은 숫자 '일'과 헷갈려서 뺀다
const COUNTERS = ['킬로그램', '퍼센트', '시간', '그릇', '가지', '킬로', '번째', '자리', '시', '분', '초', '원', '번', '층', '호', '명', '개', '월', '잔', '통', '장', '회', '살', '세', '도'];
// 고유어 수(한·두·세…)와 함께 쓰는 세는 말
const NATIVE_OK = new Set(['시', '명', '개', '잔', '그릇', '번', '살', '가지', '통', '장', '분', '번째', '자리']);

/** '십·백·천·만' 이 있으면 자릿수 풀이, 없으면 숫자를 이어 붙인다(오칠일 → 571). 못 풀면 null */
export function sinoValue(s) {
  if (!SINO.test(s)) return null;
  if (!/[십백천만]/.test(s)) return [...s].map((c) => DIGIT[c]).join('');
  let total = 0; let section = 0; let num = 0;
  for (const c of s) {
    if (c in DIGIT) num = DIGIT[c];
    else if (c in PLACE) { section += (num || 1) * PLACE[c]; num = 0; } else { total += ((section + num) || 1) * 10000; section = 0; num = 0; }
  }
  return String(total + section + num);
}

const counterAt = (w) => COUNTERS.find((c) => w.startsWith(c)) || '';
const stripNum = (w) => w.replace(/(?<=\d),(?=\d{3})/g, '');

/** 낱말 하나가 '한글 숫자 + 세는 말(+조사)'이면 { counter, rest } (rest = 세는 말부터 끝까지). 아니면 null */
function splitNum(w) {
  for (let len = w.length - 1; len >= 1; len -= 1) {
    const head = w.slice(0, len); const rest = w.slice(len); const c = counterAt(rest);
    if (!c) continue;
    if (SINO.test(head) || (head in NATIVE)) return { counter: c, rest };
  }
  return null;
}

const isNumTok = (w) => SINO.test(w) || (w in NATIVE);
/** 숫자 낱말들(tokens)과 세는 말(counter)로 값을 만든다. 못 만들면 null */
function valueOf(tokens, counter) {
  if (tokens.length === 1 && !SINO.test(tokens[0])) return NATIVE_OK.has(counter) ? String(NATIVE[tokens[0]]) : null; // 한·두·세·열… 은 시·명·개 같은 세는 말과만
  if (!tokens.every((t) => SINO.test(t))) return null;
  return sinoValue(tokens.join(''));
}

/** 말을 '단위'로 나눈다. 숫자 말(여러 낱말에 걸칠 수 있음)은 하나의 단위가 되고 key 는 숫자로 통일한 값. 나머지는 낱말 하나가 단위. */
export function unitsOf(text) {
  const words = String(text ?? '').replace(/[.?!~…'"‘’“”]/g, ' ').replace(/,(?!\d{3})/g, ' ').split(/\s+/).filter(Boolean);
  const out = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    const d = /^(\d[\d,.]*)(.*)$/.exec(w); // 아라비아 숫자(붙은 세는 말·조사 포함)
    if (d) { out.push({ text: w, key: `${stripNum(d[1])}${d[2]}` }); i += 1; continue; }
    let k = i; const nw = [];
    while (k < words.length && isNumTok(words[k])) { nw.push(words[k]); k += 1; }
    // (a) 숫자 낱말들 + 따로 떨어진 세는 말: 이만 삼천 원이에요 · 두 시에
    if (nw.length && k < words.length && counterAt(words[k])) {
      const v = valueOf(nw, counterAt(words[k]));
      if (v !== null) { out.push({ text: [...nw, words[k]].join(' '), key: `${v}${words[k]}` }); i = k + 1; continue; }
    }
    // (b) 세는 말이 붙은 낱말: 삼십분에 · 두시에 · 이만 삼천원
    if (k < words.length) {
      const sp = splitNum(words[k]);
      if (sp && sp.counter) {
        const head = words[k].slice(0, words[k].length - sp.rest.length);
        const v = valueOf([...nw, head], sp.counter);
        if (v !== null) { out.push({ text: [...words.slice(i, k), words[k]].join(' '), key: `${v}${sp.rest}` }); i = k + 1; continue; }
      }
    }
    // (c) 전화번호 뒷자리처럼 숫자 글자만 세 개 이상: 오칠일 → 571 (사이·오이 같은 두 글자 낱말은 그대로)
    const core = w.replace(/(이에요|예요|입니다|이고|이요|이야|이라고|이며)$/, '');
    if (core.length >= 3 && SINO.test(core) && !/[십백천만]/.test(core)) { out.push({ text: w, key: `${sinoValue(core)}${w.slice(core.length)}` }); i += 1; continue; }
    out.push({ text: w, key: w }); i += 1;
  }
  return out;
}
