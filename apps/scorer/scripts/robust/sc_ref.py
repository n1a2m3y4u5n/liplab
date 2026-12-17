"""SCORER 탐색: 문장별 합성 기준(같은 문장을 다른 목소리가 맞게 읽은 LLR)으로 표준화. 평가하는 목소리는 기준에서 뺀다."""
import sys; sys.path.insert(0, '.')
from sc_lib import *
P, N = load_params(ROOT / 'apps/scorer/src/liplab_scorer/recheck_params.json')
R2 = load_set('robust2')
def refstats(rows, conds=None):
    ref = defaultdict(list)
    for r in rows:
        if not r['wrong'] and (conds is None or r['cond'] in conds): ref[r['target']].append(r)
    return ref
def zref(r, ref, c=1.0, w=(1, 1), prod=0.0):
    rs = [x for x in ref[r['target']] if x['voice'] != r['voice']]
    A = np.stack([x['llr_a'] for x in rs]); S = np.stack([x['llr_s'] for x in rs])
    za = (r['llr_a'] - A.mean(0)) / (A.std(0) + c); zs = (r['llr_s'] - S.mean(0)) / (S.std(0) + c)
    z = w[0] * za + w[1] * zs
    if prod: z = z + prod * prod_z(r, P, N)
    return z
def curve(rows, zs, fps=(0.02, 0.05, 0.10)):
    ok = np.array([z.max() for r, z in zip(rows, zs) if not r['wrong']]); out = {}
    for f in fps:
        tau = float(np.quantile(ok, 1 - f)); t = table(rows, zs, tau, ('split',)); out[f] = {k[0]: round(v['rec'], 3) for k, v in t.items()}
    return out
ref = refstats(R2)
for cfg in [dict(c=1.0), dict(c=0.5), dict(c=2.0), dict(c=1.0, w=(0, 1)), dict(c=1.0, w=(1, 0)), dict(c=1.0, prod=0.5)]:
    for sp in ('dev', 'test'):
        rows = [r for r in R2 if r['split'] == sp and r['cond'] == 'clean']
        zs = [zref(r, ref, **cfg) for r in rows]
        print(cfg, sp, curve(rows, zs))
rows = [r for r in R2 if r['split'] == 'test' and r['cond'] == 'clean']; zs = [prod_z(r, P, N) for r in rows]; print('prod test', curve(rows, zs))
