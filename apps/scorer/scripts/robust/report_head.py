"""SPEAK2 최종 표: 개발 40문장으로만 맞춘 판정기를 시험 40문장·1차 세트에 한 번 적용. 집계는 var/robust2/head_report.json"""
import sys, json
sys.path.insert(0, '.')
import numpy as np
from fit_head import *
R2, R1 = load('robust2'), load('robust'); null = null_stats(R2)
dev = [r for r in R2 if r['split'] == 'dev']; test = [r for r in R2 if r['split'] == 'test']
X, y, _ = build(dev, null, True); model = fit(X, y, 1.0)
def sc(r):
    F = cand_feats(r, null); mu, sd, p = model; z = (F - mu) / sd @ p[:-1] + p[-1]; k = int(z.argmax()); return float(z[k]), r['meta'][k]
for rows in (dev, test, R1):
    for r in rows: r['s'], r['top'] = sc(r)
conds = ('clean', 'phone', 'aac32', 'pink20', 'babble20')
# 문턱: 개발의 맞게 읽은 녹음(조건 전체)에서 문장당 거짓 표시 10%가 되는 값, 5%도
kd = np.array([r['s'] for r in dev if not r['wrong']]); tau10 = float(np.quantile(kd, 0.90)); tau05 = float(np.quantile(kd, 0.95))
print('tau10 %.2f tau05 %.2f' % (tau10, tau05))
out = {'tau10': tau10, 'tau05': tau05, 'sets': {}}
def kinds(name): return ['cho', 'jung'] if name == 'set1' else ['onset', 'nuc', 'coda', 'far']
for name, rows in (('dev', dev), ('test', test), ('set1', R1)):
    out['sets'][name] = {}
    for cond in conds:
        rs = [r for r in rows if r['cond'] == cond]; k = [r for r in rs if not r['wrong']]; w = [r for r in rs if r['wrong']]
        a = auc([r['s'] for r in w], [r['s'] for r in k])
        d = {'n_correct': len(k), 'n_wrong': len(w), 'auc': a,
             'false_flag10': float(np.mean([r['s'] > tau10 for r in k])), 'recall10': float(np.mean([r['s'] > tau10 for r in w])),
             'false_flag05': float(np.mean([r['s'] > tau05 for r in k])), 'recall05': float(np.mean([r['s'] > tau05 for r in w]))}
        fl = [r for r in w if r['s'] > tau10 and r['wrong_tok']]
        d['loc_pos'] = float(np.mean([r['top'][0] == r['wrong_tok'][0] for r in fl])) if fl else None
        d['loc_exact'] = float(np.mean([(r['top'][0], r['top'][2]) == r['wrong_tok'] for r in fl])) if fl else None
        d['by_kind'] = {kd_: float(auc([r['s'] for r in w if r['kind'] == kd_], [r['s'] for r in k])) for kd_ in kinds(name)}
        out['sets'][name][cond] = d
        print(name, cond, 'AUC %.3f' % a, 'ff10 %.1f%% rec10 %.1f%%' % (100 * d['false_flag10'], 100 * d['recall10']), 'ff05 %.1f%% rec05 %.1f%%' % (100 * d['false_flag05'], 100 * d['recall05']), 'loc pos %s exact %s' % (None if d['loc_pos'] is None else round(d['loc_pos'], 2), None if d['loc_exact'] is None else round(d['loc_exact'], 2)), {k_: round(v, 3) for k_, v in d['by_kind'].items()})
# 목소리별(1차 세트 clean·시험 clean)
for name, rows in (('test', test), ('set1', R1)):
    for v in sorted(set(r['voice'] for r in rows)):
        rs = [r for r in rows if r['cond'] == 'clean' and r['voice'] == v]; k = [r['s'] for r in rs if not r['wrong']]; w = [r['s'] for r in rs if r['wrong']]
        print(name, v, 'AUC %.3f' % auc(w, k), len(k), len(w))
json.dump(out, open(ROOT / 'apps/scorer/var/robust2/head_report.json', 'w'), indent=1)
# 가중치 사람이 읽을 수 있게
mu, sd, p = model; print('weights', np.round(p, 2).tolist())
