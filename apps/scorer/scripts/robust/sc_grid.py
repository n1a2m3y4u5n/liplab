"""SCORER: DEV 에서만 설정 고르기(시험 세트 안 봄)."""
import sys, itertools; sys.path.insert(0, '.')
from sc_lib import *
P, N = load_params(ROOT / 'apps/scorer/src/liplab_scorer/recheck_params.json')
R2 = load_set('robust2'); DEV = [r for r in R2 if r['split'] == 'dev' and r['cond'] in ('clean', 'phone')]
REFC = ('clean', 'phone')
ref = defaultdict(list)
for r in R2:
    if not r['wrong'] and r['cond'] in REFC: ref[r['target']].append(r)
pz = {id(r): prod_z(r, P, N) for r in DEV}
def score(r, c, beta, lam, q):
    rs = [x for x in ref[r['target']] if x['voice'] != r['voice']]
    A = np.stack([x['llr_a'] for x in rs]); S = np.stack([x['llr_s'] for x in rs])
    z = (r['llr_a'] - A.mean(0)) / (A.std(0) + c) + (r['llr_s'] - S.mean(0)) / (S.std(0) + c) + beta * pz[id(r)]
    if lam:
        pos = np.array([m[0] for m in r['meta']]); pm = np.array([z[pos == p].max() for p in set(pos.tolist())])
        z = z - lam * np.quantile(pm, q)
    return z
res = []
for c, beta, lam, q in itertools.product((1, 2, 3), (0, .25, .5, 1), (0, .5, 1), (.5, .8, .9)):
    if lam == 0 and q != .5: continue
    zs = [score(r, c, beta, lam, q) for r in DEV]; ok = np.array([z.max() for r, z in zip(DEV, zs) if not r['wrong']])
    tau = float(np.quantile(ok, .96)); t = table(DEV, zs, tau, ('split',))[('dev',)]
    res.append((round(t['rec'], 3), c, beta, lam, q))
for x in sorted(res)[-8:]: print(x)
