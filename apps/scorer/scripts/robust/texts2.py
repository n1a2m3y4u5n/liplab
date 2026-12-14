"""SPEAK2 시험·개발 문장 80개(앱 문장 16개와 겹치지 않는 일상 짧은 문장)와 한 소리만 바꾼 틀린 글.
- 개발(dev) 40: 판정 방식의 문턱·조합을 정할 때만 쓴다. 시험(test) 40: 정한 뒤 한 번만 잰다. 1차 세트(앱 문장 16)는 학습·조정에 안 쓴다.
- 틀린 글: 발음 규칙을 적용한 CTC 라벨(jamo.text_to_tokens)에서 정확히 한 토큰만 달라지는 글만 남긴다(= 한 소리 틀림).
  종류: onset(비슷한 첫소리), nuc(비슷한 모음), coda(비슷한 받침), far(먼 소리: 같은 자리의 아무 소리)
사용: python texts2.py → var/robust2/texts.json"""
import json, random, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src')); sys.path.insert(0, str(Path(__file__).parent))
from liplab_scorer import jamo
import explore_llr as E

S = """오늘은 비가 와요|바람이 많이 불어요|저는 커피를 마셔요|버스는 언제 와요|지하철역이 어디예요|길을 잃어버렸어요|여기 앉아도 돼요|문을 닫아 주세요|창문을 열어 주세요|불을 꺼 주세요
시간이 얼마나 걸려요|이름이 뭐예요|전화번호를 알려 주세요|배가 고파요|목이 말라요|밥을 먹었어요|국이 너무 짜요|조금 더 주세요|따뜻한 차 한 잔 주세요|계산서 주세요
기침이 나요|다리가 아파요|이가 아파서 왔어요|잠을 못 잤어요|약을 먹었어요|주사 맞기 싫어요|혈압을 재 주세요|어디가 불편하세요|괜찮아요|많이 좋아졌어요
저는 학교에 가요|친구를 만났어요|가족과 함께 살아요|아이가 자고 있어요|엄마가 보고 싶어요|아버지는 회사에 가세요|동생이 책을 읽어요|할머니께 전화했어요|선생님이 오셨어요|숙제를 다 했어요
내일 다시 올게요|지금 몇 시예요|아침 일곱 시에 일어나요|주말에 쉬어요|다음 주에 만나요|오래 기다렸어요|빨리 와 주세요|천천히 걸어요|잠깐만 기다려 주세요|곧 도착해요
날씨가 추워요|눈이 많이 와요|꽃이 피었어요|하늘이 맑아요|여름이 좋아요|가을 바람이 시원해요|구름이 끼었어요|해가 떴어요|달이 밝아요|비가 그쳤어요
사과가 맛있어요|빵을 사 왔어요|우유를 마셔요|김치가 매워요|과일을 좋아해요|생선을 구웠어요|고기를 먹고 싶어요|물이 차가워요|밥이 식었어요|라면을 끓였어요
책을 읽고 있어요|음악을 들어요|영화를 보러 가요|사진을 찍어요|노래를 불러요|운동을 시작했어요|공원에서 걸었어요|그림을 그려요|편지를 썼어요|컴퓨터가 고장 났어요""".replace('\n', '|').split('|')
S = [s.strip() for s in S if s.strip()]

def one_token_swaps(text, rng):
    base = jamo.text_to_tokens(text); out = {}
    for kind, near in (('onset', E.ONSET_NEAR), ('nuc', E.NUC_NEAR), ('coda', E.CODA_NEAR)):
        cands = []
        for i, ch in enumerate(text):
            c = ord(ch) - 0xAC00
            if not 0 <= c <= 11171: continue
            a, b, f = jamo._INITIALS[c // 588], jamo._MEDIALS[(c % 588) // 28], jamo._FINALS[c % 28]
            if kind == 'onset' and a in near and a != 'ㅇ':
                for x in sorted(near[a]):
                    if x in jamo._INITIALS: cands.append(text[:i] + chr(0xAC00 + jamo._INITIALS.index(x) * 588 + (c % 588)) + text[i + 1:])
            if kind == 'nuc' and b in near:
                for x in sorted(near[b]):
                    if x in jamo._MEDIALS: cands.append(text[:i] + chr(0xAC00 + (c // 588) * 588 + jamo._MEDIALS.index(x) * 28 + (c % 28)) + text[i + 1:])
            if kind == 'coda' and f in near:
                for x in sorted(near[f]):
                    if x in jamo._FINALS: cands.append(text[:i] + chr(0xAC00 + (c // 28) * 28 + jamo._FINALS.index(x)) + text[i + 1:])
        rng.shuffle(cands)
        for w in cands:
            t = jamo.text_to_tokens(w)
            if len(t) == len(base) and sum(x != y for x, y in zip(t, base)) == 1: out[kind] = w; break
    # far: 같은 자리의 아무 소리로(모음 또는 첫소리)
    cands = []
    for i, ch in enumerate(text):
        c = ord(ch) - 0xAC00
        if not 0 <= c <= 11171: continue
        for x in jamo._INITIALS:
            cands.append(text[:i] + chr(0xAC00 + jamo._INITIALS.index(x) * 588 + (c % 588)) + text[i + 1:])
        for x in jamo._MEDIALS:
            cands.append(text[:i] + chr(0xAC00 + (c // 588) * 588 + jamo._MEDIALS.index(x) * 28 + c % 28) + text[i + 1:])
    rng.shuffle(cands)
    for w in cands:
        t = jamo.text_to_tokens(w)
        if len(t) == len(base) and sum(x != y for x, y in zip(t, base)) == 1 and w not in out.values(): out['far'] = w; break
    return out

if __name__ == '__main__':
    rng = random.Random(20261214); idx = list(range(len(S))); rng.shuffle(idx)
    split = {i: ('dev' if k < len(S) // 2 else 'test') for k, i in enumerate(idx)}
    items = []
    for i, t in enumerate(S):
        sid = f's2.{i:02d}'; items.append({'id': sid, 'text': t, 'wrong': False, 'target': sid, 'split': split[i]})
        for kind, w in one_token_swaps(t, rng).items():
            items.append({'id': f'{sid}.{kind}', 'text': w, 'wrong': True, 'target': sid, 'kind': kind, 'split': split[i]})
    d = ROOT / 'apps/scorer/var/robust2'; d.mkdir(parents=True, exist_ok=True)
    json.dump(items, open(d / 'texts.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    from collections import Counter
    print(len(S), 'sentences;', Counter((x['split'], x.get('kind', 'correct')) for x in items))
