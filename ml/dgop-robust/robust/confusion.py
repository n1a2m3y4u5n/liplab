"""비슷한 소리 표(SPEAK2, apps/scorer/scripts/robust/explore_llr.py의 표와 같다): 위치 표시 자모 토큰 id → 대안 id 목록.
대조 손실이 '목표 라벨에서 소리 하나를 비슷한 소리로 바꾼 라벨'을 만들 때 쓴다."""
from liplab_scorer import jamo

def _near(groups: str) -> dict[str, set[str]]:
    out: dict[str, set[str]] = {}
    for g in groups.split():
        for a in g:
            for b in g:
                if a != b:
                    out.setdefault(a, set()).add(b)
    return out

ONSET = _near("ㄱㄲㅋ ㄷㄸㅌ ㅂㅃㅍ ㅈㅉㅊ ㅅㅆ ㄴㄹ ㄴㅁ ㄱㄷㅂ ㄲㄸㅃ ㅋㅌㅍ ㅅㅎ ㅅㅈㅊ")
NUCLEUS = _near("ㅏㅓ ㅏㅗ ㅓㅗ ㅗㅜ ㅜㅡ ㅓㅡ ㅡㅣ ㅣㅔ ㅐㅔ ㅏㅐ ㅓㅔ ㅑㅕ ㅛㅠ ㅕㅛ ㅑㅛ ㅜㅠ ㅗㅛ ㅏㅑ ㅓㅕ ㅗㅓ ㅜㅓ ㅣㅡ")
CODA = _near("ㄱㄷㅂ ㄴㅁㅇ ㄴㄹ ㄱㅇ ㄷㄴ ㅂㅁ")

def near_ids() -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    for kind, table in (("o", ONSET), ("n", NUCLEUS), ("c", CODA)):
        for j, alts in table.items():
            tok = f"{kind}:{j}"
            if tok in jamo.VOCAB:
                out[jamo.VOCAB[tok]] = sorted(jamo.VOCAB[f"{kind}:{a}"] for a in alts if f"{kind}:{a}" in jamo.VOCAB)
    return out

NEAR = near_ids()
