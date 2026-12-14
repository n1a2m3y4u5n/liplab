import pickle, sys, numpy as np
from pathlib import Path
ROOT = Path(__file__).resolve().parents[4]
def auc(pos, neg):
    pos = np.asarray(pos); neg = np.asarray(neg)
    if not len(pos) or not len(neg): return float('nan')
    r = np.argsort(np.argsort(np.concatenate([pos, neg]))) + 1  # 평균 순위 처리는 생략(동점 드묾)
    return float((r[:len(pos)].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))
def feat(r, which='as', near=True, tau=None, cls=None):
    """max_a LLR (정렬기·채점기 합 또는 하나) 중 near 대안만"""
    m = r['meta']; sel = np.array([x[3] for x in m]) if near else np.ones(len(m), bool)
    v = {'a': r['llr_a'], 's': r['llr_s'], 'as': r['llr_a'] + r['llr_s']}[which]
    return float(v[sel].max()) if sel.any() else -99.0
if __name__ == '__main__':
    for name in ('robust', 'robust2'):
        rows = pickle.load(open(ROOT / f'apps/scorer/var/{name}/llr_table.pkl', 'rb'))
        print('==', name)
        for which in ('a', 's', 'as'):
            for near in (True, False):
                for split in (('',) if name == 'robust' else ('dev', 'test')):
                    for cond in ('clean', 'phone', 'babble20'):
                        rs = [r for r in rows if r['cond'] == cond and r['split'] == split]
                        k = [feat(r, which, near) for r in rs if not r['wrong']]
                        res = {}
                        for kind in (['cho', 'jung'] if name == 'robust' else ['onset', 'nuc', 'coda', 'far']):
                            w = [feat(r, which, near) for r in rs if r['wrong'] and r['kind'] == kind]; res[kind] = round(auc(w, k), 3)
                        w = [feat(r, which, near) for r in rs if r['wrong']]
                        print(which, 'near' if near else 'all ', split or '-', cond, 'all-wrong AUC %.3f' % auc(w, k), res)
