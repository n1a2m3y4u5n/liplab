"""SPEAK2 탐색 1: 1차 시험 세트(조건 9개)의 정렬기·채점기 로그확률을 저장해 두고(저장소 밖 var/robust/lp), 판정 방식을 빠르게 바꿔 본다.
service 와 같은 경로: 말 구간 재기 → 보류 판정은 쓰지 않고(모든 녹음 보존) → trim → normalize → 모델."""
import json, os, sys
from pathlib import Path
import numpy as np, soundfile as sf, torch
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src')); sys.path.insert(0, str(ROOT / 'ml/dgop-robust'))
from robust.engine import GpuEngine
from liplab_scorer import signal
VAR = ROOT / 'apps/scorer' / 'var' / (sys.argv[1] if len(sys.argv) > 1 else 'robust'); OUT = VAR / ('lp' + os.environ.get('TAG', '')); OUT.mkdir(exist_ok=True)
CONDS = ['clean', 'phone', 'aac32', 'pink20', 'babble20'] if len(sys.argv) > 1 else ['clean', 'phone', 'aac32', 'pink20', 'babble20', 'babble10', 'tempo90', 'tempo110', 'lvl-30']
import os
TAG = os.environ.get('TAG', '')
if TAG:
    from pathlib import Path as _P
    eng = GpuEngine('c', aligner_dir=_P(os.environ.get('LIPLAB_DGOP_DIR', 'D:/work/models/dgop_ours')) / 'aligner', scorer_dir=_P(os.environ['SCORER_DIR']), device='cuda')
else:
    eng = GpuEngine('base', device='cuda')
n = 0
for c in CONDS:
    for f in sorted((VAR / 'takes' / c).rglob('*.wav')):
        y, _ = sf.read(f, dtype='float32'); st = signal.measure(y)
        tr, off = signal.trim(y, lead_s=signal.LEAD_MARGIN_S); a, s = eng.log_probs(signal.normalize(tr))
        torch.save({'a': a.half(), 's': s.half(), 'snr': st.snr_db, 'speech_s': st.speech_s, 'off': off}, OUT / f'{c}__{f.parent.name}__{f.stem}.pt'); n += 1
print(n)
