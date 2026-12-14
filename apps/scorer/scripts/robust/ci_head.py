import sys, json
sys.path.insert(0, '.')
import numpy as np
from fit_head import *
R2, R1 = load('robust2'), load('robust'); null = null_stats(R2)
dev = [r for r in R2 if r['split'] == 'dev']; test = [r for r in R2 if r['split'] == 'test']
X, y, _ = build(dev, null, True); model = fit(X, y, 1.0)
for rows in (test, R1):
    for r in rows:
        F = cand_feats(r, null); mu, sd, p = model; r['s'] = float(((F - mu) / sd @ p[:-1] + p[-1]).max())
rng = np.random.default_rng(1)
for name, rows in (('test', test), ('set1', R1)):
    for cond in ('clean', 'phone', 'babble20'):
        rs = [r for r in rows if r['cond'] == cond]; tg = sorted(set(r['target'] for r in rs))
        by = {t: [r for r in rs if r['target'] == t] for t in tg}; est = auc([r['s'] for r in rs if r['wrong']], [r['s'] for r in rs if not r['wrong']])
        bs = []
        for _ in range(1000):
            pick = rng.choice(len(tg), len(tg)); rr = [r for i in pick for r in by[tg[i]]]
            bs.append(auc([r['s'] for r in rr if r['wrong']], [r['s'] for r in rr if not r['wrong']]))
        # 시험 자체 맞게 읽은 말로 맞춘 문턱(올라클: 참고용) 거짓 표시 5%/10%에서 재현율
        k = np.array([r['s'] for r in rs if not r['wrong']]); w = np.array([r['s'] for r in rs if r['wrong']])
        rec = {f'ff{int(q*100)}': float((w > np.quantile(k, 1 - q)).mean()) for q in (0.02, 0.05, 0.10)}
        print(name, cond, 'AUC %.3f [%.3f, %.3f] (문장 묶음 부트스트랩)' % (est, np.quantile(bs, .025), np.quantile(bs, .975)), {a: round(b, 3) for a, b in rec.items()})
