"""SPEAK3 최종 표: 모델 TAG 하나에 대해 (1) 개발 문장(S2 dev)으로 판정기를 맞춘다 (2) 문턱 = 거짓 표시 2%를 개발 문장 맞게 읽은 말과 Zeroth 개발 화자(사람)에서 정한다
(3) 1차 세트·새 시험 문장(맞추기에 안 씀)·Zeroth 시험 화자(사람)에 한 번 적용.  사용: TAG=e1 report_head2.py [out.json]"""
import sys, json, pickle, os
sys.path.insert(0, '.')
import numpy as np
from fit_head import *
TAGX = os.environ.get('TAG', ''); OUT = sys.argv[1] if len(sys.argv) > 1 else None
R2, R1 = load('robust2'), load('robust'); null = null_stats(R2)
dev = [r for r in R2 if r['split'] == 'dev']; test = [r for r in R2 if r['split'] == 'test']
X, y, _ = build(dev, null, True); model = fit(X, y, 1.0)
def score(r):
    F = cand_feats(r, null); mu, sd, p = model; z = (F - mu) / sd @ p[:-1] + p[-1]; k = int(z.argmax()); return float(z[k]), r['meta'][k]
for rows in (dev, test, R1):
    for r in rows: r['s'], r['top'] = score(r)
real = pickle.load(open(ROOT / f'apps/scorer/var/real_{TAGX or "base"}.pkl', 'rb'))
for k, rows in real.items():
    for r in rows: r['s'], r['top'] = score(r)
conds = ('clean', 'phone', 'aac32', 'pink20', 'babble20')
kd = [r['s'] for r in dev if not r['wrong']]; kr = [r['s'] for r in real['zeroth-dev']]
tau = {q: max(float(np.quantile(kd, 1 - q)), float(np.quantile(kr, 1 - q))) for q in (0.02, 0.05)}
print('tau', {k: round(v, 2) for k, v in tau.items()})
res = {'tau': tau, 'auc': {}, 'ff': {}, 'recall': {}, 'loc': {}}
for name, rows in (('set1', R1), ('test', test)):
    for cond in conds:
        rs = [r for r in rows if r['cond'] == cond]; k = [r['s'] for r in rs if not r['wrong']]; w = [r for r in rs if r['wrong']]
        a = auc([r['s'] for r in w], k); res['auc'][f'{name}/{cond}'] = a
        for q in (0.02, 0.05):
            res['ff'][f'{name}/{cond}/{q}'] = float(np.mean(np.array(k) > tau[q])); res['recall'][f'{name}/{cond}/{q}'] = float(np.mean([r['s'] > tau[q] for r in w]))
        fl = [r for r in w if r['s'] > tau[0.02] and r['wrong_tok']]
        res['loc'][f'{name}/{cond}'] = [float(np.mean([r['top'][0] == r['wrong_tok'][0] for r in fl])) if fl else None, float(np.mean([(r['top'][0], r['top'][2]) == r['wrong_tok'] for r in fl])) if fl else None]
for split in ('zeroth-dev', 'zeroth-test'):
    for cond in ('clean', 'phone_eq'):
        k = [r['s'] for r in real[split] if r['cond'] == cond]
        for q in (0.02, 0.05): res['ff'][f'{split}/{cond}/{q}'] = float(np.mean(np.array(k) > tau[q]))
for kind_set, kinds_ in (('test', ['onset', 'nuc', 'coda', 'far']), ('set1', ['cho', 'jung'])):
    rs = [r for r in (test if kind_set == 'test' else R1) if r['cond'] == 'clean']; k = [r['s'] for r in rs if not r['wrong']]
    res['recall'][f'{kind_set}/clean/kind@0.02'] = {kk: float(np.mean([r['s'] > tau[0.02] for r in rs if r['wrong'] and r['kind'] == kk])) for kk in kinds_}
    res.setdefault('auc_kind', {})[kind_set] = {kk: auc([r['s'] for r in rs if r['wrong'] and r['kind'] == kk], k) for kk in kinds_}
for kname, v in res.items():
    if kname == 'tau': continue
    print('--', kname)
    for kk, vv in v.items(): print(' ', kk, (round(vv, 3) if isinstance(vv, float) else vv))
if OUT: json.dump(res, open(OUT, 'w'), indent=1)
