"""SCORER2 중간 점검(참고, 문턱을 시험에 맞춘 값): 시험 clean 에서 옛 v1 대 새 모델 LLR. 사용: TAG=s1000 sc_quick.py"""
import os, sys; sys.path.insert(0, '.')
from sc_final import *
new = {(r['voice'], r['id']): r for r in pickle.load(open(VAR / 'r2test' / f"rows_{os.environ['TAG']}.pkl", 'rb'))}
rows = [r for r in load_set('robust2') if r['split'] == 'test' and r['cond'] == 'clean']
for r in rows: r['llr_n'] = new[(r['voice'], r['id'])]['llr_s']
ref = defaultdict(list)
for r in rows:
    if not r['wrong']: ref[r['target']].append(r)
def sc(r, wo, wn, beta):
    rs = [x for x in ref[r['target']] if x['voice'] != r['voice']]
    f = lambda k: (r[k] - np.mean([x[k] for x in rs], 0)) / (np.std([x[k] for x in rs], 0) + C)
    z = wo * (f('llr_a') + f('llr_s')) + wn * f('llr_n') + beta * prod_z(r, P, N)
    pos = np.array([m[0] for m in r['meta']]); pm = np.array([z[pos == p].max() for p in set(pos.tolist())])
    return z - LAM * np.quantile(pm, Q)
for cfg in ((1, 0, 1), (0, 1, 0), (0, 2, 0), (0.5, 1, 0.5), (1, 1, 1), (0, 1, 0.5)):
    zs = [sc(r, *cfg) for r in rows]; ok = [z.max() for r, z in zip(rows, zs) if not r['wrong']]
    print(cfg, {f: round(table(rows, zs, float(np.quantile(ok, 1 - f)), ('cond',))[('clean',)]['rec'], 3) for f in (.02, .05, .10)})
