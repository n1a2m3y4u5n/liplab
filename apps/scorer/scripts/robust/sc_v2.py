"""SCORER2: w2v-BERT 이어 학습 모델의 LLR(llr_n)을 더한 판정(v2). 사전등록 docs/03-eval/scorer2-w2vbert-prereg-2026-12-17.md.
새 모델 행: var/<세트>/rows_<TAG>.pkl (zref_rows.py, W2VBERT=체크포인트). 설정은 DEV 격자, 문턱 = max(DEV 96%, ZDEV 98%).
사용: TAG=<태그> sc_v2.py"""
import os, sys, itertools, json; sys.path.insert(0, '.')
from sc_final import *
TAG = os.environ['TAG']


def attach(rows, name, key=lambda r: (r['cond'], r['voice'], r['id'])):
    new = {key(r): r for r in pickle.load(open(VAR / name / f'rows_{TAG}.pkl', 'rb'))}
    out = []
    for r in rows:
        n = new.get(key(r))
        if n is None: continue
        assert len(n['llr_s']) == len(r['llr_s'])
        r = dict(r); r['llr_n'] = n['llr_s']; out.append(r)
    return out


def nstats(rs):
    A = np.stack([x['llr_a'] for x in rs]); S = np.stack([x['llr_s'] for x in rs]); Nn = np.stack([x['llr_n'] for x in rs])
    return A.mean(0), A.std(0), S.mean(0), S.std(0), Nn.mean(0), Nn.std(0)


def v2(r, st, w_old, w_new, beta, c=C, lam=LAM, q=Q):
    mA, sA, mS, sS, mN, sN = st
    z = w_old * ((r['llr_a'] - mA) / (sA + c) + (r['llr_s'] - mS) / (sS + c)) + w_new * (r['llr_n'] - mN) / (sN + c) + beta * prod_z(r, P, N)
    pos = np.array([m[0] for m in r['meta']]); pm = np.array([z[pos == p].max() for p in set(pos.tolist())])
    return z - lam * np.quantile(pm, q)


if __name__ == '__main__':
    R2 = attach([r for r in load_set('robust2') if r['cond'] in ('clean', 'phone', 'aac32')], 'robust2')
    R1 = attach([r for r in load_set('robust') if r['cond'] in ('clean', 'phone')], 'robust')
    zd, zt = load_real('base')
    for r in zd + zt: r['voice'] = 'human'; r['snr'] = 99
    zr = [r for r in zd + zt]
    zr = attach(zr, 'zreal', key=lambda r: (r['cond'], r['id']))
    zref = attach(pickle.load(open(VAR / 'zref/llr_ref.pkl', 'rb')), 'zref')
    zby = defaultdict(list)
    for x in zref: zby[x['id']].append(x)
    ZD = [r for r in zr if r['split'] == 'zeroth-dev']; ZT = [r for r in zr if r['split'] == 'zeroth-test']
    ref2 = defaultdict(list)
    for r in R2:
        if not r['wrong'] and r['cond'] in REFC: ref2[r['target']].append(r)
    ref1 = defaultdict(list)
    for r in R1:
        if not r['wrong'] and r['cond'] in REFC: ref1[r['target']].append(r)
    DEV = [r for r in R2 if r['split'] == 'dev' and r['cond'] in ('clean', 'phone')]
    lo = lambda r, ref: nstats([x for x in ref[r['target']] if x['voice'] != r['voice']])
    dst = {id(r): lo(r, ref2) for r in DEV}; zst = {id(r): nstats(zby[r['id']]) for r in ZD}
    res = []
    for wo, wn, beta in itertools.product((0, 0.5, 1), (0.5, 1, 2), (0, 0.5, 1)):
        zs = [v2(r, dst[id(r)], wo, wn, beta) for r in DEV]
        tau = max(float(np.quantile([z.max() for r, z in zip(DEV, zs) if not r['wrong']], .96)), float(np.quantile([v2(r, zst[id(r)], wo, wn, beta).max() for r in ZD], .98)))
        res.append((round(table(DEV, zs, tau, ('split',))[('dev',)]['rec'], 3), wo, wn, beta, round(tau, 2)))
    res.sort(); print('DEV 격자 상위', res[-5:])
    _, wo, wn, beta, tau = res[-1]
    print(f'고른 설정 w_old {wo} w_new {wn} beta {beta} 문턱 {tau}')
    TEST = [r for r in R2 if r['split'] == 'test']
    for nm, rows, ref in (('TEST', TEST, ref2), ('SET1', R1, ref1), ('DEV', [r for r in R2 if r['split'] == 'dev'], ref2)):
        zs = [v2(r, lo(r, ref), wo, wn, beta) for r in rows]; show(nm + '-v2', rows, zs, tau)
        if nm == 'TEST':
            cl = [i for i, r in enumerate(rows) if r['cond'] == 'clean']
            show('TEST-v2', [rows[i] for i in cl], [zs[i] for i in cl], tau, ('kind',)); show('TEST-v2', [rows[i] for i in cl], [zs[i] for i in cl], tau, ('voice',))
            for cond in ('clean', 'phone'):
                ix = [i for i, r in enumerate(rows) if r['cond'] == cond]
                print(f'  TEST-v2 {cond} 95% 구간', boot_rec([rows[i] for i in ix], [zs[i] for i in ix], tau))
    for nm, rows in (('ZDEV', ZD), ('ZTEST', ZT)):
        show(nm + '-v2', rows, [v2(r, nstats(zby[r['id']]), wo, wn, beta) for r in rows], tau)
    json.dump({'tag': TAG, 'w_old': wo, 'w_new': wn, 'beta': beta, 'tau': tau}, open(VAR / f'sc_v2_{TAG}.json', 'w'))
