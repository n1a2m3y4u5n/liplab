"""SPEAK3: 사람 말(Zeroth 개발·시험 화자, 앱 길이로 자른 문항)에서 '다시 들어 볼 소리' 신호의 거짓 표시율.
맞게 읽은 말만이라 AUC는 못 낸다(틀린 사람 발음이 없음). 판정기는 개발 문장(S2 dev, 합성)으로 맞춘 것, 문턱은 아래에서 정함.
사용: eval_real.py <채점기 폴더|base> <TAG>  → var/real_<TAG>.pkl (문항별 후보 행)"""
import os, pickle, sys
sys.path.insert(0, '.')
from pathlib import Path
import numpy as np, torch
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'ml/dgop-robust')); sys.path.insert(0, str(ROOT / 'apps/scorer/src'))
os.environ.setdefault('LIPLAB_ROBUST_CACHE', 'D:/work/liplab-data/cache'); os.environ.setdefault('LIPLAB_ROBUST_DATA', 'D:/work/liplab-data')
from robust.engine import GpuEngine
from robust import perturb
from liplab_scorer import jamo, signal
from rowlib import make_row
which, tag = sys.argv[1], sys.argv[2]
MD = Path(os.environ.get('LIPLAB_DGOP_DIR', 'D:/work/models/dgop_ours'))
eng = GpuEngine('base', device='cuda') if which == 'base' else GpuEngine('c', aligner_dir=MD / 'aligner', scorer_dir=Path(which), device='cuda')
CACHE = Path(os.environ['LIPLAB_ROBUST_CACHE']) / 'items'
out = {}
for name in ('zeroth-dev', 'zeroth-test'):
    items = pickle.loads((CACHE / f'{name}.pkl').read_bytes()); rows = []
    for k, it in enumerate(items):
        for cond in ('clean', 'phone_eq'):
            take = perturb.make_take(it['words'], cond, seed=k)
            st = signal.measure(take); tr, _ = signal.trim(take, lead_s=signal.LEAD_MARGIN_S)
            a, s = eng.log_probs(signal.normalize(tr)); toks = jamo.text_to_tokens(it['text'])
            r = make_row(a, s, toks); r.update({'cond': cond, 'id': it['id'], 'spk': it['spk'], 'wrong': False, 'target': it['id'], 'kind': '', 'split': name, 'syl': it['syl']}); rows.append(r)
    out[name] = rows; print(name, len(rows), flush=True)
pickle.dump(out, open(ROOT / f'apps/scorer/var/real_{tag}.pkl', 'wb'))
