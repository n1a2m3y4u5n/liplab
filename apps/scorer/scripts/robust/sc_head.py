"""SCORER: 합성 기준 표준화 값을 넣은 후보 판정기(로지스틱). DEV 문장 5겹 교차검증으로 손 설계 점수와 비교."""
import sys; sys.path.insert(0, '.')
from sc_grid import *
def fit(X, y, l2=1.0, pos_w=5.0, it=30):
    Xc = np.concatenate(X); yc = np.concatenate(y); w = np.where(yc > 0, pos_w, 1.0)
    mu = Xc.mean(0); sd = Xc.std(0) + 1e-6; Z = np.hstack([(Xc - mu) / sd, np.ones((len(Xc), 1))]); p = np.zeros(Z.shape[1])
    R = np.eye(Z.shape[1]) * 2 * l2; R[-1, -1] = 0
    for _ in range(it):
        pr = 1 / (1 + np.exp(-(Z @ p))); g = Z.T @ (w * (pr - yc)) + R @ p
        H = (Z * (w * pr * (1 - pr))[:, None]).T @ Z + R + 1e-6 * np.eye(len(p)); p = p - np.linalg.solve(H, g)
    return mu, sd, p
def feats(r, refpool, c=3.0):
    rs = [x for x in refpool[r['target']] if x['voice'] != r['voice']]
    A = np.stack([x['llr_a'] for x in rs]); S = np.stack([x['llr_s'] for x in rs])
    za = (r['llr_a'] - A.mean(0)) / (A.std(0) + c); zs = (r['llr_s'] - S.mean(0)) / (S.std(0) + c)
    pzz = prod_z(r, P, N); m = r['meta']; n = len(m); pos = np.array([x[0] for x in m])
    F = np.zeros((n, 14), np.float32)
    F[:, 0] = za; F[:, 1] = zs; F[:, 2] = pzz; F[:, 3] = r['llr_a'] / 10; F[:, 4] = r['llr_s'] / 10
    F[:, 5] = [x[3] for x in m]
    for k, x in enumerate(m): F[k, 6 + 'onc'.index(x[1][0])] = 1
    tot = za + zs
    pm = {}
    for p in set(pos.tolist()):
        idx = np.nonzero(pos == p)[0]; pm[p] = tot[idx].max(); F[idx, 9] = tot[idx] - tot[idx].max()
    v = np.array(list(pm.values()))
    F[:, 10] = np.quantile(v, .5); F[:, 11] = np.quantile(v, .9); F[:, 12] = A.std(0) + S.std(0); F[:, 13] = len(v) / 30
    return F
def lab(r):
    y = np.zeros(len(r['meta']))
    if r['wrong_tok']:
        for j, x in enumerate(r['meta']):
            if (x[0], x[2]) == r['wrong_tok']: y[j] = 1
    return y
if __name__ == '__main__':
    FF = {id(r): feats(r, ref) for r in DEV}
    sents = sorted(set(r['target'] for r in DEV)); rng = np.random.default_rng(1); rng.shuffle(sents)
    folds = [set(sents[i::5]) for i in range(5)]
    for l2, pw in ((1, 5), (10, 5), (1, 20)):
        zs = {}
        for fo in folds:
            tr = [r for r in DEV if r['target'] not in fo and (not r['wrong'] or lab(r).sum())]
            mu, sd, p = fit([FF[id(r)] for r in tr], [lab(r) for r in tr], l2, pw)
            for r in DEV:
                if r['target'] in fo: zs[id(r)] = ((FF[id(r)] - mu) / sd) @ p[:-1] + p[-1]
        Z = [zs[id(r)] for r in DEV]; ok = np.array([z.max() for r, z in zip(DEV, Z) if not r['wrong']])
        for f in (.02, .04, .05):
            tau = float(np.quantile(ok, 1 - f)); print(l2, pw, f, round(table(DEV, Z, tau, ('split',))[('dev',)]['rec'], 3))
