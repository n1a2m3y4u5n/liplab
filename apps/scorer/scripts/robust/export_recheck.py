"""SPEAK3: '다시 들어 볼 소리' 판정기를 개발 문장(S2 dev, 합성)으로 맞추고 매개변수 파일로 내보낸다(var 밖, 작은 JSON).
특징은 후보(자리, 대안) 14개(자리 근처 프레임 증거는 이득이 없어 뺐다). 문턱 = 맞게 읽은 말 거짓 표시 2%를 개발 문장(합성)과
Zeroth 개발 화자(사람, 있으면)에서 구한 값 중 큰 쪽.  사용: TAG=<태그> export_recheck.py <out.json> [real_base.pkl]"""
import sys, json, os, pickle
sys.path.insert(0, '.')
import numpy as np
import fit_head as H
from fit_head import *
_cf = H.cand_feats
def cand14(r, null): return _cf(r, null)[:, :14]
H.cand_feats = cand14
R2 = load('robust2'); null = null_stats(R2)
dev = [r for r in R2 if r['split'] == 'dev']
X, y, _ = build(dev, null, True)
# build()/sent_score 는 모듈 안 cand_feats 를 부르므로 위에서 바꿔 둔 14열 판을 쓴다
mu, sd, p = fit(X, y, 1.0)
def sc(r):
    F = cand14(r, null); z = (F - mu) / sd @ p[:-1] + p[-1]; return float(z.max())
# 문턱은 문장 단위 교차검증으로: 판정기를 맞춘 문장에서 재면 거짓 표시가 낮게 나온다(맞춘 문장 1.5% → 새 문장 9%). 개발 문장을 5묶음으로 나눠
# 한 묶음을 빼고 맞춘 판정기로 뺀 묶음의 맞게 읽은 말을 채점해 모은 점수의 98% 분위수를 문턱으로 쓴다.
sents = sorted(set(r['target'] for r in dev)); rng = np.random.default_rng(20261214); rng.shuffle(sents)
folds = [set(sents[i::5]) for i in range(5)]; kd = []
for fo in folds:
    tr = [r for r in dev if r['target'] not in fo]; Xf, yf, _ = build(tr, null, True); m2 = fit(Xf, yf, 1.0)
    for r in dev:
        if r['target'] in fo and not r['wrong']: kd.append(float((((cand14(r, null) - m2[0]) / m2[1]) @ m2[2][:-1] + m2[2][-1]).max()))
tau = float(np.quantile(kd, 0.98)); parts = {'dev_tts_cv': tau}
if len(sys.argv) > 2:
    real = pickle.load(open(sys.argv[2], 'rb'))
    kr = [sc(r) for r in real['zeroth-dev']]; parts['zeroth_dev'] = float(np.quantile(kr, 0.98)); tau = max(tau, parts['zeroth_dev'])
params = {'version': 'recheck-v0-' + (os.environ.get('TAG') or 'base'), 'tau': tau, 'tau_parts': parts,
          'mu': mu.tolist(), 'sd': sd.tolist(), 'p': p.tolist(),
          'null': {f'{k[0]}|{k[1]}': [float(v[0]), float(v[1]), float(v[2]), float(v[3])] for k, v in null.items()}}
json.dump(params, open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False)
print('tau', round(tau, 3), parts, 'pairs', len(params['null']), 'bytes', os.path.getsize(sys.argv[1]))
