// 입 모양 힌트(입모양 퀴즈 · 입 모양 낱말 고르기): 보기끼리 구별되는 한두 줄.
// 예전 힌트는 정답 낱말만 보고 '첫소리 · 모음'을 말해서, 명세서(ㅁ)와 보청기(ㅂ)처럼 보기 둘이 같은 힌트에 들어맞았다
// (페르소나 평가 2026-12-15). 이제는 보기와 견주어 정답에만 맞는 특징을 먼저 말한다. 점검: node web/lip-hint.test.mjs
const ONSETS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const VOWELS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const CODAS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 한 글자 → [첫소리, 모음, 받침] (한글 음절이 아니면 null) */
function parts(ch) {
  const c = ch.codePointAt(0) - 0xac00;
  if (c < 0 || c > 11171) return null;
  return [ONSETS[Math.floor(c / 588)], VOWELS[Math.floor((c % 588) / 28)], CODAS[c % 28]];
}
const syls = (w) => [...String(w || '').normalize('NFC')].map(parts).filter(Boolean);

/* 눈으로 보이는 묶음. 입으로는 같은 묶음끼리 구별이 안 된다 */
const onsetKind = (o) => ('ㅁㅂㅃㅍ'.includes(o) ? 'lips' : 'ㅅㅆㅈㅉㅊ'.includes(o) ? 'teeth' : 'ㄴㄷㄸㅌㄹ'.includes(o) ? 'tongue' : 'inside');
const vowelKind = (v) => ('ㅗㅛㅜㅠㅘㅝㅟㅚㅞ'.includes(v) ? 'round' : 'ㅏㅑㅓㅕ'.includes(v) ? 'open' : 'ㅣㅐㅔㅖㅢㅒ'.includes(v) ? 'wide' : 'flat');
const ONSET_SAY = { lips: '두 입술이 붙었다 떨어져요', teeth: '윗니·아랫니가 살짝 보여요', tongue: '혀끝이 윗니 뒤에 닿아요', inside: '입술은 그대로, 입 안에서 시작해요' };
const VOWEL_SAY = { round: '입술을 동그랗게 내밀어요', open: '입을 크게 벌려요', wide: '입꼬리가 옆으로 펴져요', flat: '입술을 편하게 옆으로 열어요' };
const ORD = ['처음', '둘째 글자', '셋째 글자', '넷째 글자'];
/** 두 특징을 한 줄로: 같은 자리('처음에 …')면 두 번째의 자리 말을 뺀다 */
const join = (a, b) => { const m = a.match(/^(\S+(?: 글자)?에) /); return m && b.startsWith(m[0]) ? `${a} · ${b.slice(m[0].length)}` : `${a} · ${b}`; };

/** 낱말의 보이는 특징들: [{ key, val, say }] — 앞에 있을수록 먼저 말한다 */
function features(word) {
  const s = syls(word);
  const out = [];
  s.slice(0, 3).forEach(([o, v], i) => {
    const at = ORD[i];
    out.push({ key: `o${i}`, val: onsetKind(o), say: `${at}에 ${ONSET_SAY[onsetKind(o)]}` });
    out.push({ key: `v${i}`, val: vowelKind(v), say: `${at}에 ${VOWEL_SAY[vowelKind(v)]}` });
  });
  if (s.length) out.push({ key: 'n', val: s.length, say: `${s.length}글자예요` });
  const last = s[s.length - 1];
  if (last) out.push({ key: 'end', val: 'ㅁㅂㅍ'.includes(last[2]) ? 'shut' : 'open', say: 'ㅁㅂㅍ'.includes(last[2]) ? '끝에 입술을 꼭 다물어요' : '끝에 입술이 열린 채로 끝나요' });
  return out;
}

/**
 * 힌트 한 줄. options 가 있으면 정답에만 맞는 특징을 고른다:
 *  1) 하나로 다른 보기를 모두 거르는 특징 → 그것 + (있으면) 처음 입 모양 하나
 *  2) 없으면 둘을 합쳐 거르는 특징 두 개
 *  3) 그래도 없으면(입 모양이 똑같은 보기) 처음 입 모양 + '입 모양이 같은 보기가 있어요'
 * options 가 없으면 예전처럼 처음 입 모양 · 모음.
 */
export function lipHint(word, options = []) {
  const fa = features(word);
  if (!fa.length) return '입술 모양의 변화를 천천히 살펴보세요.';
  const others = [...new Set(options)].filter((o) => o && o !== word).map((o) => new Map(features(o).map((f) => [f.key, f.val])));
  const first = join(fa[0].say, fa[1]?.say ?? '').replace(/ · $/, '');
  if (!others.length) return first;
  const rules = (f) => others.filter((m) => m.get(f.key) !== f.val).length; // 이 특징으로 걸러지는 보기 수
  const one = fa.find((f) => rules(f) === others.length);
  if (one) {
    const extra = fa.find((f) => f !== one && f.key !== 'n' && rules(f) > 0 && (f.key === 'o0' || f.key === 'v0'));
    return extra && fa.indexOf(extra) < fa.indexOf(one) ? join(extra.say, one.say) : extra ? join(one.say, extra.say) : one.say;
  }
  for (let i = 0; i < fa.length; i += 1) {
    for (let j = i + 1; j < fa.length; j += 1) {
      if (others.every((m) => m.get(fa[i].key) !== fa[i].val || m.get(fa[j].key) !== fa[j].val)) return join(fa[i].say, fa[j].say);
    }
  }
  return `${fa[0].say} · 입 모양이 같은 보기가 있어요`;
}

/** 힌트가 보기 중 정답만 가리키는지(점검용): 정답 말고 힌트 특징이 모두 맞는 보기가 있으면 false */
export function hintSeparates(word, options) {
  const h = lipHint(word, options);
  if (h.includes('같은 보기가 있어요')) return false;
  const said = features(word).filter((f) => h.includes(f.say) || h.includes(f.say.replace(/^\S+(?: 글자)?에 /, '')));
  return [...new Set(options)].filter((o) => o !== word).every((o) => { const m = new Map(features(o).map((f) => [f.key, f.val])); return said.some((f) => m.get(f.key) !== f.val); });
}
