"""SCORER 1단계: 지금 운영 판정기(recheck_params.json)의 재현율·거짓 표시율."""
import sys; sys.path.insert(0, '.')
from sc_lib import *
P, N = load_params(ROOT / 'apps/scorer/src/liplab_scorer/recheck_params.json'); tau = P['tau']
R2 = load_set('robust2'); R1 = load_set('robust'); zd, zt = load_real('base')
for nm, rows in (('TEST', [r for r in R2 if r['split'] == 'test']), ('DEV', [r for r in R2 if r['split'] == 'dev']), ('SET1', R1)):
    zs = [prod_z(r, P, N) for r in rows]
    for k, v in table(rows, zs, tau).items(): print(nm, k, {a: round(b, 3) for a, b in v.items()})
    if nm == 'TEST':
        cl = [(r, z) for r, z in zip(rows, zs) if r['cond'] == 'clean']
        for k, v in table([a for a, _ in cl], [b for _, b in cl], tau, ('kind',)).items(): print(' kind', k, round(v['rec'], 3), v['n_bad'])
        for k, v in table([a for a, _ in cl], [b for _, b in cl], tau, ('voice',)).items(): print(' voice', k, round(v['rec'], 3), round(v['fp'], 3))
        print(' CI clean', boot_rec([a for a, _ in cl], [b for _, b in cl], tau))
for nm, rows in (('ZDEV', zd), ('ZTEST', zt)):
    zs = [prod_z(r, P, N) for r in rows]
    for k, v in table(rows, zs, tau).items(): print(nm, k, round(v['fp'], 3), v['n_ok'])
