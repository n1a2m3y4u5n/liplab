"""탐색(출시 규칙 아님): 맞게 읽은 말과 한 소리 바꿔 읽은 말에서 소리별 값(value)의 최솟값이 둘을 가르는지 본다. 결과는 var/robust/min_probe.json"""
import json, sys
from pathlib import Path
import numpy as np, soundfile as sf
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src')); sys.path.insert(0, str(ROOT / 'ml/dgop-robust'))
from robust.engine import GpuEngine, score_take
VAR = ROOT / 'apps/scorer/var/robust'
texts = {t['id']: t for t in json.load(open(VAR / 'texts.json', encoding='utf-8'))}
sents = {t['id']: t['text'] for t in texts.values() if not t['wrong']}
eng = GpuEngine('base', device='cuda'); rows = []
for cond in ('clean', 'phone', 'babble20', 'pink20', 'tempo110', 'tempo90'):
    for f in sorted((VAR / 'takes' / cond).rglob('*.wav')):
        t = texts[f.stem]; y, _ = sf.read(f, dtype='float32')
        r = score_take(eng, y, sents[t['target']])
        if r['status'] != 'scored': continue
        v = [p['value'] for p in r['therapist']['phones'] if not p['silentH']]
        rows.append({'cond': cond, 'wrong': t['wrong'], 'display': r['therapist']['display'], 'min': min(v), 'min2': sorted(v)[1] if len(v) > 1 else min(v), 'n': len(v)})
json.dump(rows, open(VAR / 'min_probe.json', 'w'))
from sklearn.metrics import roc_auc_score
for cond in ('clean', 'phone', 'babble20', 'pink20', 'tempo110', 'tempo90'):
    rs = [r for r in rows if r['cond'] == cond]; y = [r['wrong'] for r in rs]
    print(cond, len(rs), 'AUC display', round(roc_auc_score(y, [-r['display'] for r in rs]), 3), 'AUC min', round(roc_auc_score(y, [-r['min'] for r in rs]), 3))
