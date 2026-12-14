"""SPEAK2: 후보(자리, 대안) 단위 로지스틱 판정기. 개발(dev) 40문장의 녹음만으로 맞춘다. 시험(test) 40문장과 1차 세트는 한 번도 안 쓴다.
후보 라벨 = 실제로 바뀐 소리(자리·대안)인가. 문장 점수 = 후보 점수의 최댓값."""
import sys, json, pickle
sys.path.insert(0, '.')
import numpy as np
from collections import defaultdict
from pathlib import Path
from scipy.optimize import minimize
from eval_llr import auc
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src'))
from liplab_scorer import jamo

import os
TAG = os.environ.get('TAG', '')

def load(name):
    rows = pickle.load(open(ROOT / f'apps/scorer/var/{name}/llr_table{TAG}.pkl', 'rb'))
    loc = pickle.load(open(ROOT / f'apps/scorer/var/{name}/loc_table{TAG}.pkl', 'rb'))
    texts = {t['id']: t for t in json.load(open(ROOT / f'apps/scorer/var/{name}/texts.json', encoding='utf-8'))}
    for r in rows:
        r['loc'] = loc[(r['cond'], r['voice'], r['id'])]
        r['wrong_tok'] = None
        if r['wrong']:
            tg = jamo.text_to_tokens(next(t['text'] for t in texts.values() if t['id'] == r['target'])); wr = jamo.text_to_tokens(texts[r['id']]['text'])
            if len(tg) == len(wr):
                d = [i for i, (x, y) in enumerate(zip(tg, wr)) if x != y]
                r['wrong_tok'] = (d[0], wr[d[0]]) if len(d) == 1 else None
    return rows

def cand_feats(r, null):
    m = r['meta']; la = r['llr_a']; ls = r['llr_s']; n = len(m)
    pos = np.array([x[0] for x in m]); near = np.array([x[3] for x in m], float)
    cls = np.array([[x[1][0] == c for c in 'onc'] for x in m], float)
    F = np.zeros((n, 18), np.float32)
    F[:, 14:18] = r['loc'] / 5
    F[:, 0] = la / 10; F[:, 1] = ls / 10; F[:, 2] = near; F[:, 3:6] = cls
    for k in range(n):
        s = null.get((m[k][1], m[k][2]))
        F[k, 6] = (ls[k] - s[0]) / s[1] if s else 0; F[k, 7] = (la[k] - s[2]) / s[3] if s else 0
    for p in set(pos):
        idx = np.nonzero(pos == p)[0]
        for w, col in ((ls, 8), (la, 9)):
            v = w[idx]; F[idx, col] = (v - v.max()) / 10          # 같은 자리 대안 중 상대 위치
            F[idx, col + 2] = 1.0 / (1.0 + np.exp(-v).sum() ** 1)  # (거칠게) 목표의 사후 비슷한 양
    F[:, 12] = r['T'] / 300; F[:, 13] = len(set(pos)) / 30
    return F

def null_stats(rows):
    acc = defaultdict(lambda: [[], []])
    for r in rows:
        if r['wrong'] or r['split'] != 'dev': continue
        for (i, tk, a, nr), xs, xa in zip(r['meta'], r['llr_s'], r['llr_a']): acc[(tk, a)][0].append(xs); acc[(tk, a)][1].append(xa)
    return {k: (np.mean(v[0]), np.std(v[0]) + 1.0, 0, 0) if False else (np.mean(v[0]), np.std(v[0]) + 1.0, np.mean(v[1]), np.std(v[1]) + 1.0) for k, v in acc.items() if len(v[0]) >= 20}

def build(rows, null, train):
    X, y, g = [], [], []
    for k, r in enumerate(rows):
        F = cand_feats(r, null); lab = np.zeros(len(F))
        if r['wrong_tok']:
            for j, (i, tk, a, nr) in enumerate(r['meta']):
                if (i, a) == r['wrong_tok']: lab[j] = 1
            if train and lab.sum() == 0: continue
        X.append(F); y.append(lab); g.append(k)
    return X, y, g

def fit(X, y, l2=1.0, pos_w=5.0):
    Xc = np.concatenate(X); yc = np.concatenate(y); w = np.where(yc > 0, pos_w, 1.0)
    mu = Xc.mean(0); sd = Xc.std(0) + 1e-6; Z = (Xc - mu) / sd
    def f(p):
        z = Z @ p[:-1] + p[-1]; ll = np.logaddexp(0, z) - yc * z
        pr = 1 / (1 + np.exp(-z)); g = (pr - yc) * w
        return (w * ll).sum() / len(yc) + l2 * (p[:-1] ** 2).sum() / len(yc), np.append(Z.T @ g / len(yc) + 2 * l2 * p[:-1] / len(yc), g.mean())
    p = minimize(f, np.zeros(Z.shape[1] + 1), jac=True, method='L-BFGS-B').x
    return mu, sd, p

def sent_score(F, model):
    mu, sd, p = model; return float(((F - mu) / sd @ p[:-1] + p[-1]).max())

if __name__ == '__main__':
    R2, R1 = load('robust2'), load('robust')
    null = null_stats(R2)
    dev = [r for r in R2 if r['split'] == 'dev']
    X, y, _ = build(dev, null, True)
    for l2 in (1.0, 30.0):
        model = fit(X, y, l2)
        res = []
        for nm, rows in (('dev', dev), ('test', [r for r in R2 if r['split'] == 'test']), ('set1', R1)):
            line = []
            for cond in ('clean', 'phone', 'aac32', 'pink20', 'babble20'):
                rs = [r for r in rows if r['cond'] == cond]
                k = [sent_score(cand_feats(r, null), model) for r in rs if not r['wrong']]; w = [sent_score(cand_feats(r, null), model) for r in rs if r['wrong']]
                line.append(f'{cond} {auc(w, k):.3f}')
            res.append(f'{nm}: ' + ' '.join(line))
        print('l2', l2); print('\n'.join(res))
