import sys; sys.path.insert(0, '.')
import sc_ref as S
from sc_lib import *
R2 = S.R2; ref = S.ref
def posmax(r, z):
    pos = np.array([m[0] for m in r['meta']]); P = {}
    for p in set(pos.tolist()): P[p] = z[pos == p].max()
    return P
def gapz(r, lam, q, c=2.0, prod=0.0):
    z = S.zref(r, ref, c=c, prod=prod); P = posmax(r, z); v = np.sort(np.array(list(P.values())))[::-1]
    shift = lam * (np.quantile(v, q) if len(v) > 1 else 0)
    return z - shift
for lam, q in ((0, .5), (0.5, .5), (1, .5), (0.5, .8), (1, .8), (0.5, .9), (1, .9)):
    for prod in (0, 0.5):
        res = []
        for sp in ('dev', 'test'):
            rows = [r for r in R2 if r['split'] == sp and r['cond'] == 'clean']; zs = [gapz(r, lam, q, prod=prod) for r in rows]
            res.append(S.curve(rows, zs))
        print(lam, q, prod, res)
