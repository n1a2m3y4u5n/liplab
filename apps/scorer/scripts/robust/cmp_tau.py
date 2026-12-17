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

import json as _j
TAU = float(os.environ['TAU'])
def rate(rows, f): return float(np.mean([f(r) for r in rows])) if rows else None
out = {'tau': TAU}
for split in ('zeroth-dev', 'zeroth-test'):
    for cond in ('clean', 'phone_eq'):
        out[f'ff/{split}/{cond}'] = rate([r for r in real[split] if r['cond'] == cond], lambda r: r['s'] > TAU)
for name, rows in (('set1', R1), ('test', test)):
    for cond in ('clean', 'phone', 'aac32', 'pink20', 'babble20'):
        rs = [r for r in rows if r['cond'] == cond]
        out[f'recall/{name}/{cond}'] = rate([r for r in rs if r['wrong']], lambda r: r['s'] > TAU)
        out[f'ff_tts/{name}/{cond}'] = rate([r for r in rs if not r['wrong']], lambda r: r['s'] > TAU)
print(_j.dumps(out, indent=1))
