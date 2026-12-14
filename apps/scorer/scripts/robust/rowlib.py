"""SPEAK3: 로그확률 → (자리, 대안) 후보 행(LLR·자리 근처 증거). llr_table.py·loc_table.py 와 같은 식을 한 함수로 묶은 것(사람 말 평가용)."""
import sys
from pathlib import Path
import numpy as np, torch
import torch.nn.functional as Fn
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src')); sys.path.insert(0, str(Path(__file__).parent))
from liplab_scorer import jamo, ctc_align
import explore_llr as E
V = jamo.VOCAB

@torch.no_grad()
def _ll(lp, seqs, dev):
    T = lp.shape[0]; N = len(seqs); L = max(len(s) for s in seqs)
    tg = torch.zeros(N, L, dtype=torch.long, device=dev)
    for i, s in enumerate(seqs): tg[i, :len(s)] = torch.tensor(s, device=dev)
    il = torch.full((N,), T, dtype=torch.long, device=dev); tl = torch.tensor([len(s) for s in seqs], device=dev)
    return -Fn.ctc_loss(lp[:, None, :].expand(T, N, -1).contiguous(), tg, il, tl, blank=0, reduction='none', zero_infinity=False)

def make_row(a, s, toks, dev='cuda'):
    """a, s: (T, C) 로그확률(정렬기·채점기), toks: 목표 토큰 열 → cand_feats 가 읽는 행"""
    base = [V[x] for x in toks]; seqs = [base]; meta = []
    for i, tk in enumerate(toks):
        if not jamo.is_scorable(tk): continue
        near = set(E.alts(tk, 'near'))
        for al in E.alts(tk, 'all'):
            q = list(base); q[i] = V[al]; seqs.append(q); meta.append((i, tk, al, al in near))
    a = a.float().to(dev); s = s.float().to(dev)
    la = (_ll(a, seqs, dev)[1:] - _ll(a, seqs, dev)[0]).cpu().numpy().astype(np.float32)
    ls = (_ll(s, seqs, dev)[1:] - _ll(s, seqs, dev)[0]).cpu().numpy().astype(np.float32)
    T = a.shape[0]; loc = np.zeros((len(meta), 4), np.float32)
    try:
        labels, _ = ctc_align.forced_align(a.cpu(), base, blank=0); spans = ctc_align.token_spans(labels, base, blank=0)
        sc, ac = s.cpu(), a.cpu()
        for k, (i, tk, al, nr) in enumerate(meta):
            sp = spans[i]; lo, hi = max(0, sp['start'] - 1), min(T - 1, sp['end'] + 1)
            dS = sc[lo:hi + 1, V[al]] - sc[lo:hi + 1, V[tk]]; dA = ac[lo:hi + 1, V[al]] - ac[lo:hi + 1, V[tk]]
            loc[k] = [dS.mean(), dS.max(), dA.mean(), dA.max()]
    except ValueError:
        pass
    return {'meta': meta, 'llr_a': la, 'llr_s': ls, 'loc': loc, 'T': int(T)}
