"""SPEAK2: 후보(자리, 대안)별 '자리 근처' 증거. 정렬기로 목표 글을 강제 정렬해 자리 i의 프레임 구간 [s,e]를 얻고(앞뒤 1프레임),
채점기·정렬기 확률에서 대안 소리와 목표 소리의 로그확률 차(GOP 식)를 구간 평균·최댓값으로 적는다. var/<세트>/loc_table.pkl"""
import json, os, pickle, sys
from pathlib import Path
import numpy as np, torch
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src')); sys.path.insert(0, str(Path(__file__).parent))
from liplab_scorer import jamo, ctc_align
TAG = os.environ.get('TAG', ''); name = sys.argv[1]; VAR = ROOT / 'apps/scorer/var' / name
texts = {t['id']: t for t in json.load(open(VAR / 'texts.json', encoding='utf-8'))}
sents = {t['id']: t['text'] for t in texts.values() if not t['wrong']}
rows = pickle.load(open(VAR / f'llr_table{TAG}.pkl', 'rb')); V = jamo.VOCAB; out = {}
for n, r in enumerate(rows):
    d = torch.load(VAR / f'lp{TAG}' / f"{r['cond']}__{r['voice']}__{r['id']}.pt"); a = d['a'].float(); s = d['s'].float()
    toks = jamo.text_to_tokens(sents[r['target']]); ids = [V[x] for x in toks]
    try:
        labels, _ = ctc_align.forced_align(a, ids, blank=0); spans = ctc_align.token_spans(labels, ids, blank=0)
    except ValueError:
        spans = None
    T = a.shape[0]; feats = np.zeros((len(r['meta']), 4), np.float32)
    if spans is not None:
        for k, (i, tk, alt, nr) in enumerate(r['meta']):
            sp = spans[i]; lo, hi = max(0, sp['start'] - 1), min(T - 1, sp['end'] + 1)
            dS = s[lo:hi + 1, V[alt]] - s[lo:hi + 1, V[tk]]; dA = a[lo:hi + 1, V[alt]] - a[lo:hi + 1, V[tk]]
            feats[k] = [dS.mean(), dS.max(), dA.mean(), dA.max()]
    out[(r['cond'], r['voice'], r['id'])] = feats
    if n % 3000 == 0: print(n, len(rows), flush=True)
pickle.dump(out, open(VAR / f'loc_table{TAG}.pkl', 'wb')); print('done', len(out))
