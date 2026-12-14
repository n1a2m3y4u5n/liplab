"""말하기 문항 16개(apps/web/src/data/speakSentences.ts)와 '일부러 틀린 발음' 글 만들기.
틀린 글은 한 음절의 첫소리나 모음을 비슷한 소리로 바꾼 것이다(예사↔거센, 안울림 짝, ㅏ↔ㅓ, ㅗ↔ㅜ). 합성기가 그 글을 그대로 읽는다.
사용: python texts.py → var/robust/texts.json
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
CHO = list('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ')
JUNG = list('ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ')
CHO_SWAP = {'ㅂ': 'ㅍ', 'ㅍ': 'ㅂ', 'ㄷ': 'ㅌ', 'ㅌ': 'ㄷ', 'ㄱ': 'ㅋ', 'ㅋ': 'ㄱ', 'ㅈ': 'ㅊ', 'ㅊ': 'ㅈ', 'ㅅ': 'ㅆ', 'ㄴ': 'ㄹ', 'ㄹ': 'ㄴ'}
JUNG_SWAP = {'ㅏ': 'ㅓ', 'ㅓ': 'ㅏ', 'ㅗ': 'ㅜ', 'ㅜ': 'ㅗ', 'ㅣ': 'ㅡ', 'ㅡ': 'ㅣ'}


def sentences():
    src = (ROOT / 'apps/web/src/data/speakSentences.ts').read_text(encoding='utf-8')
    return re.findall(r"\{ id: '([a-z]+\.\d+)', text: '([^']+)' \}", src)


def swap(text, kind, nth=0):
    """kind 'cho'|'jung': nth 번째로 바꿀 수 있는 음절의 소리를 바꾼다. 못 바꾸면 None"""
    hits = 0
    for i, ch in enumerate(text):
        c = ord(ch) - 0xAC00
        if not 0 <= c <= 11171:
            continue
        a, b, f = c // 588, (c % 588) // 28, c % 28
        if kind == 'cho' and CHO[a] in CHO_SWAP:
            if hits == nth:
                na = CHO.index(CHO_SWAP[CHO[a]]); return text[:i] + chr(0xAC00 + na * 588 + b * 28 + f) + text[i + 1:]
            hits += 1
        if kind == 'jung' and JUNG[b] in JUNG_SWAP:
            if hits == nth:
                nb = JUNG.index(JUNG_SWAP[JUNG[b]]); return text[:i] + chr(0xAC00 + a * 588 + nb * 28 + f) + text[i + 1:]
            hits += 1
    return None


def build():
    out = []
    for sid, t in sentences():
        out.append({'id': sid, 'text': t, 'wrong': False, 'target': sid})
        for kind in ('cho', 'jung'):
            w = swap(t, kind, 0) or swap(t, kind, 1)
            if w and w != t:
                out.append({'id': f'{sid}.{kind}', 'text': w, 'wrong': True, 'target': sid, 'kind': kind})
    return out


if __name__ == '__main__':
    d = ROOT / 'apps/scorer/var/robust'; d.mkdir(parents=True, exist_ok=True)
    items = build()
    (d / 'texts.json').write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding='utf-8')
    print(len(items), 'texts;', sum(i['wrong'] for i in items), 'wrong')
    for i in items[:7]: print(i['id'], i['text'])
