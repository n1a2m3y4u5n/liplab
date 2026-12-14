"""SPEAK2: 녹음마다 (자리, 대안 소리)별 LLR 표를 만들어 저장(var/<세트>/llr_table.pkl). 대안은 같은 종류(첫소리·모음·받침) 전부('all')이고 'near' 여부를 표시.
LLR = log P(자리 i를 대안으로 바꾼 글) − log P(목표 글), P는 CTC 전체 합(정렬기 a, 채점기 s).  사용: llr_table.py <세트 폴더 이름>"""
import json, os, pickle, sys
from pathlib import Path
import numpy as np, torch
import torch.nn.functional as Fn
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src')); sys.path.insert(0, str(Path(__file__).parent))
from liplab_scorer import jamo
import explore_llr as E
TAG = os.environ.get('TAG', ''); name = sys.argv[1]; VAR = ROOT / 'apps/scorer/var' / name
texts = {t['id']: t for t in json.load(open(VAR / 'texts.json', encoding='utf-8'))}
sents = {t['id']: t['text'] for t in texts.values() if not t['wrong']}
V = jamo.VOCAB; dev = 'cuda'

@torch.no_grad()
def ll(lp, seqs):
    T = lp.shape[0]; N = len(seqs); L = max(len(s) for s in seqs)
    tg = torch.zeros(N, L, dtype=torch.long, device=dev)
    for i, s in enumerate(seqs): tg[i, :len(s)] = torch.tensor(s, device=dev)
    il = torch.full((N,), T, dtype=torch.long, device=dev); tl = torch.tensor([len(s) for s in seqs], device=dev)
    return -Fn.ctc_loss(lp[:, None, :].expand(T, N, -1).contiguous(), tg, il, tl, blank=0, reduction='none', zero_infinity=False)

out = []
files = sorted((VAR / ('lp' + TAG)).glob('*.pt'))
for n, f in enumerate(files):
    cond, voice, tid = f.stem.split('__'); t = texts[tid]; d = torch.load(f)
    toks = jamo.text_to_tokens(sents[t['target']]); base = [V[x] for x in toks]
    seqs = [base]; meta = []
    for i, tk in enumerate(toks):
        if not jamo.is_scorable(tk): continue
        near = set(E.alts(tk, 'near'))
        for a in E.alts(tk, 'all'):
            s = list(base); s[i] = V[a]; seqs.append(s); meta.append((i, tk, a, a in near))
    rec = {'cond': cond, 'voice': voice, 'id': tid, 'wrong': t['wrong'], 'kind': t.get('kind', ''), 'split': t.get('split', ''), 'target': t['target'],
           'snr': d['snr'], 'speech_s': d['speech_s'], 'meta': meta, 'T': int(d['a'].shape[0])}
    for w in ('a', 's'):
        lp = d[w].float().to(dev); l = ll(lp, seqs).cpu().numpy()
        rec['ll0_' + w] = float(l[0]); rec['llr_' + w] = (l[1:] - l[0]).astype(np.float32)
    out.append(rec)
    if n % 2000 == 0: print(n, len(files), flush=True)
pickle.dump(out, open(VAR / f'llr_table{TAG}.pkl', 'wb'))
print('done', len(out))
