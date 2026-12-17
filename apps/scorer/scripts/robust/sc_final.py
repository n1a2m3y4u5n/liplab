"""SCORER 최종 측정: 지금 운영(v0) 대 문장별 합성 기준 판정(v1). 사전등록 docs/03-eval/scorer-recall-prereg-2026-12-17.md.
설정(c, beta, lam, q)은 sc_grid.py 로 DEV 에서만 고른 값. 문턱 = max(DEV 96% 분위수, ZDEV 96% 분위수).
사용: sc_final.py [--export <recheck_refs.json>]"""
import sys, json; sys.path.insert(0, '.')
from sc_lib import *
C, BETA, LAM, Q = 3.0, 1.0, 1.0, 0.5
REFC = ('clean', 'phone', 'phone_eq')
P, N = load_params(ROOT / 'apps/scorer/src/liplab_scorer/recheck_params.json'); TAU0 = P['tau']


def pool(rows):
    ref = defaultdict(list)
    for r in rows:
        if not r['wrong'] and r['cond'] in REFC: ref[r['target']].append(r)
    return ref


def stats(rs):
    A = np.stack([x['llr_a'] for x in rs]); S = np.stack([x['llr_s'] for x in rs])
    return A.mean(0), A.std(0), S.mean(0), S.std(0)


def v1(r, st):
    mA, sA, mS, sS = st
    z = (r['llr_a'] - mA) / (sA + C) + (r['llr_s'] - mS) / (sS + C) + BETA * prod_z(r, P, N)
    pos = np.array([m[0] for m in r['meta']]); pm = np.array([z[pos == p].max() for p in set(pos.tolist())])
    return z - LAM * np.quantile(pm, Q)


def lovo(rows, ref):
    return [v1(r, stats([x for x in ref[r['target']] if x['voice'] != r['voice']])) for r in rows]


def zrows(real, zref_rows):
    by = defaultdict(list)
    for x in zref_rows:
        if x['cond'] in REFC: by[x['id']].append(x)
    sub = [r for r in real if r['id'] in by]
    return sub, [v1(r, stats(by[r['id']])) for r in sub]


def show(name, rows, zs, tau, by=('cond',)):
    for k, v in table(rows, zs, tau, by).items():
        print(f"{name:6} {'/'.join(map(str, k)):12} 재현율 {v['rec']*100:5.1f}%  아무거나 {v['any']*100:5.1f}%  거짓표시 {v['fp']*100:4.1f}%  (맞음 {v['n_ok']}, 틀림 {v['n_bad']})")


if __name__ == '__main__':
    R2 = load_set('robust2'); R1 = load_set('robust'); zd, zt = load_real('base')
    zref = pickle.load(open(VAR / 'zref/llr_ref.pkl', 'rb'))
    for r in zd + zt: r['voice'] = 'human'; r['snr'] = 99
    DEV = [r for r in R2 if r['split'] == 'dev']; TEST = [r for r in R2 if r['split'] == 'test']
    ref2 = pool(R2); ref1 = pool(R1)
    zdev = [r for r in DEV if r['cond'] in ('clean', 'phone')]
    kd = [z.max() for r, z in zip(zdev, lovo(zdev, ref2)) if not r['wrong']]
    zds, zdz = zrows(zd, zref); zts, ztz = zrows(zt, zref)
    kz = [z.max() for z in zdz]
    tau = max(float(np.quantile(kd, .96)), float(np.quantile(kz, .96)))
    print('문턱 v1', round(tau, 3), 'DEV q96', round(float(np.quantile(kd, .96)), 3), 'ZDEV q96', round(float(np.quantile(kz, .96)), 3), '| v0', round(TAU0, 3))
    for nm, rows, ref in (('TEST', TEST, ref2), ('SET1', R1, ref1), ('DEV', DEV, ref2)):
        z0 = [prod_z(r, P, N) for r in rows]; z1 = lovo(rows, ref)
        show(nm + '-v0', rows, z0, TAU0); show(nm + '-v1', rows, z1, tau)
        if nm != 'DEV':
            cl = [i for i, r in enumerate(rows) if r['cond'] == 'clean']
            for tag, zz, t in (('v0', z0, TAU0), ('v1', z1, tau)):
                show(f'{nm}-{tag}', [rows[i] for i in cl], [zz[i] for i in cl], t, ('kind',))
                show(f'{nm}-{tag}', [rows[i] for i in cl], [zz[i] for i in cl], t, ('voice',))
                ci = boot_rec([rows[i] for i in cl], [zz[i] for i in cl], t)
                print(f'  {nm}-{tag} clean 95% 구간 재현율 {ci[0].round(3)} 거짓표시 {ci[1].round(3)}')
                ph = [i for i, r in enumerate(rows) if r['cond'] == 'phone']
                ci = boot_rec([rows[i] for i in ph], [zz[i] for i in ph], t)
                print(f'  {nm}-{tag} phone 95% 구간 재현율 {ci[0].round(3)} 거짓표시 {ci[1].round(3)}')
    show('ZTESTall-v0', zt, [prod_z(r, P, N) for r in zt], TAU0)
    show('ZDEVs-v0', zds, [prod_z(r, P, N) for r in zds], TAU0); show('ZDEVs-v1', zds, zdz, tau)
    show('ZTESTs-v0', zts, [prod_z(r, P, N) for r in zts], TAU0); show('ZTESTs-v1', zts, ztz, tau)
    # 사람 거짓 표시 구간(화자 묶음)
    for tag, rows, zz, t in (('v0', zts, [prod_z(r, P, N) for r in zts], TAU0), ('v1', zts, ztz, tau)):
        by = defaultdict(list)
        for r, z in zip(rows, zz): by[r['spk']].append(float(z.max() > t))
        ks = list(by); rng = np.random.default_rng(0)
        bs = [np.mean([x for k in rng.choice(ks, len(ks)) for x in by[k]]) for _ in range(1000)]
        print(f'  ZTESTs-{tag} 화자 묶음 95% 구간 거짓표시 {np.percentile(bs, [2.5, 97.5]).round(3)} 화자 {len(ks)}')
    json.dump({'tau': tau}, open(VAR / 'sc_final_tau.json', 'w'))
