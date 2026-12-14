import sys; sys.path.insert(0, ".")
import pickle, numpy as np
from collections import defaultdict
from pathlib import Path
from eval_llr import auc
ROOT = Path(__file__).resolve().parents[4]
R2 = pickle.load(open(ROOT / 'apps/scorer/var/robust2/llr_table.pkl', 'rb')); R1 = pickle.load(open(ROOT / 'apps/scorer/var/robust/llr_table.pkl', 'rb'))
def vals(r, which): return {'a': r['llr_a'], 's': r['llr_s'], 'as': r['llr_a'] + r['llr_s']}[which]
def null_stats(rows, which, by):
    acc = defaultdict(list)
    for r in rows:
        if r['wrong'] or r['split'] != 'dev': continue
        v = vals(r, which)
        for (i, tk, a, nr), x in zip(r['meta'], v): acc[by(tk, a)].append(x)
    return {k: (np.mean(x), np.std(x) + 1.0, np.quantile(x, 0.9)) for k, x in acc.items() if len(x) >= 20}
def score(r, which, st, by, mode, near=True):
    v = vals(r, which); best = -99.0
    for (i, tk, a, nr), x in zip(r['meta'], v):
        if near and not nr: continue
        s = st.get(by(tk, a))
        if s is None: continue
        z = (x - s[0]) / s[1] if mode == 'z' else x - s[2]
        best = max(best, z)
    return best
bys = {'pair': lambda tk, a: (tk, a), 'class': lambda tk, a: (tk[0], tk[2:] , a[2:]) , 'tok': lambda tk, a: tk}
for which in ('s', 'as'):
    for byn, by in bys.items():
        for mode in ('z', 'q90'):
            st = null_stats(R2, which, by)
            for near in (True, False):
                out = []
                for nm, rows, sp in (('dev', R2, 'dev'), ('test', R2, 'test'), ('set1', R1, '')):
                    rs = [r for r in rows if r['cond'] == 'clean' and r['split'] == sp]
                    k = [score(r, which, st, by, mode, near) for r in rs if not r['wrong']]; w = [score(r, which, st, by, mode, near) for r in rs if r['wrong']]
                    out.append(f'{nm} {auc(w, k):.3f}')
                print(which, byn, mode, 'near' if near else 'all', ' | '.join(out))
