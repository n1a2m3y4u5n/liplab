"""SPEAK2 탐색 2: 학습 없이 한 소리 틀림을 가르는 판정. 소리(자모 토큰) 하나를 비슷한 소리로 바꾼 글과 목표 글의 CTC 우도를 견준다.
특징: LLR_max = max_{자리 i, 대안 a} [ log P(바꾼 글) − log P(목표) ] (정렬기 또는 채점기 확률). 클수록 '목표보다 비슷한 소리가 더 그럴듯'.
AUC = 틀린 발음 녹음이 맞게 읽은 녹음보다 점수가 클 확률. 사용: explore_llr.py <대안 규칙 이름>"""
import json, sys, itertools
from pathlib import Path
import numpy as np, torch
import torch.nn.functional as Fn
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src'))
from liplab_scorer import jamo
VAR = ROOT / 'apps/scorer/var/robust'
texts = {t['id']: t for t in json.load(open(VAR / 'texts.json', encoding='utf-8'))}
sents = {t['id']: t['text'] for t in texts.values() if not t['wrong']}
V = jamo.VOCAB

def group(s): return [list(g) for g in s.split()]
ONSET_NEAR = {}  # 비슷한 첫소리
for g in group('ㄱㄲㅋ ㄷㄸㅌ ㅂㅃㅍ ㅈㅉㅊ ㅅㅆ ㄴㄹ ㄴㅁ ㄱㄷㅂ ㄲㄸㅃ ㅋㅌㅍ ㅅㅎ ㅅㅈㅊ'):
    for a in g:
        for b in g:
            if a != b: ONSET_NEAR.setdefault(a, set()).add(b)
NUC_NEAR = {}
for g in group('ㅏㅓ ㅏㅗ ㅓㅗ ㅗㅜ ㅜㅡ ㅓㅡ ㅡㅣ ㅣㅔ ㅐㅔ ㅏㅐ ㅓㅔ ㅑㅕ ㅛㅠ ㅕㅛ ㅑㅛ ㅜㅠ ㅗㅛ ㅏㅑ ㅓㅕ ㅗㅓ ㅜㅓ ㅣㅡ'):
    for a in g:
        for b in g:
            if a != b: NUC_NEAR.setdefault(a, set()).add(b)
CODA_NEAR = {}
for g in group('ㄱㄷㅂ ㄴㅁㅇ ㄴㄹ ㄱㅇ ㄷㄴ ㅂㅁ'):
    for a in g:
        for b in g:
            if a != b: CODA_NEAR.setdefault(a, set()).add(b)
def alts(tok, mode):
    k, j = tok.split(':')
    if mode == 'all':
        pool = {'o': jamo.ONSETS, 'n': jamo.NUCLEI, 'c': jamo.CODAS}[k]; return [f'{k}:{x}' for x in pool if x != j]
    near = {'o': ONSET_NEAR, 'n': NUC_NEAR, 'c': CODA_NEAR}[k]
    return [f'{k}:{x}' for x in sorted(near.get(j, ()))]

@torch.no_grad()
def ll_batch(lp, seqs):
    """lp (T,C) float32; seqs: list[list[int]] → log P(seq) 각각 (CTC 전체 합)"""
    T = lp.shape[0]; N = len(seqs); L = max(len(s) for s in seqs)
    tg = torch.zeros(N, L, dtype=torch.long)
    for i, s in enumerate(seqs): tg[i, :len(s)] = torch.tensor(s)
    il = torch.full((N,), T, dtype=torch.long); tl = torch.tensor([len(s) for s in seqs])
    loss = Fn.ctc_loss(lp[:, None, :].expand(T, N, -1), tg, il, tl, blank=0, reduction='none', zero_infinity=False)
    return -loss  # log P

def features(d, target_tokens, mode, which):
    lp = d[which].float()
    base = [V[t] for t in target_tokens]
    seqs = [base]; meta = []
    for i, t in enumerate(target_tokens):
        if not jamo.is_scorable(t): continue
        for a in alts(t, mode):
            s = list(base); s[i] = V[a]; seqs.append(s); meta.append(i)
    ll = ll_batch(lp, seqs)
    llr = (ll[1:] - ll[0]).numpy()
    return float(llr.max()) if len(llr) else -99.0, float(ll[0])

def auc(pos, neg):
    pos = np.asarray(pos); neg = np.asarray(neg)
    return float(np.mean([(p > neg).mean() + 0.5 * (p == neg).mean() for p in pos]))

if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'near'
    rows = []
    for f in sorted((VAR / 'lp').glob('*.pt')):
        cond, voice, tid = f.stem.split('__'); t = texts[tid]; d = torch.load(f)
        toks = jamo.text_to_tokens(sents[t['target']])
        r = {'cond': cond, 'voice': voice, 'id': tid, 'wrong': t['wrong'], 'snr': d['snr']}
        for w in ('a', 's'): r['llr_' + w], r['ll_' + w] = features(d, toks, mode, w)
        rows.append(r)
    json.dump(rows, open(VAR / f'llr_{mode}.json', 'w'))
    for c in ['clean', 'phone', 'aac32', 'pink20', 'babble20', 'babble10', 'tempo90', 'tempo110', 'lvl-30']:
        rs = [r for r in rows if r['cond'] == c]; w = [r for r in rs if r['wrong']]; k = [r for r in rs if not r['wrong']]
        print(c, len(k), len(w), ' '.join(f"{key} {auc([r[key] for r in w], [r[key] for r in k]):.3f}" for key in ('llr_a', 'llr_s')))
