"""사후(사전등록 밖) 확인: 문턱을 ZDEV 98% 분위수로 올리면. 표기: 사후."""
import sys; sys.path.insert(0, '.')
from sc_final import *
R2 = load_set('robust2'); R1 = load_set('robust'); zd, zt = load_real('base')
zref = pickle.load(open(VAR / 'zref/llr_ref.pkl', 'rb'))
for r in zd + zt: r['voice'] = 'human'; r['snr'] = 99
zds, zdz = zrows(zd, zref); zts, ztz = zrows(zt, zref)
TEST = [r for r in R2 if r['split'] == 'test' and r['cond'] in ('clean', 'phone')]; S1 = [r for r in R1 if r['cond'] in ('clean', 'phone')]
t1 = lovo(TEST, pool(R2)); s1 = lovo(S1, pool(R1))
for qq in (.97, .98, .99):
    tau = float(np.quantile([z.max() for z in zdz], qq))
    out = [f'q{qq} tau {tau:.2f}']
    for nm, rows, zs in (('TEST', TEST, t1), ('SET1', S1, s1), ('ZTEST', zts, ztz)):
        for k, v in table(rows, zs, tau).items(): out.append(f"{nm}/{k[0]} rec {v['rec']*100:.1f} fp {v['fp']*100:.1f}")
    print(' | '.join(out))
