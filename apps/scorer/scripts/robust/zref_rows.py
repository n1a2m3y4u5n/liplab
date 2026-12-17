"""SCORER: 합성 기준 녹음(takes/<조건>/<목소리>/<id>.wav) → 후보 행(rowlib.make_row)을 var/<세트>/llr_ref.pkl 로.
운영과 같은 경로(measure → trim → normalize → 정렬기·채점기). soundfile 없이 wave 로 읽는다(lab PC용).
사용: python zref_rows.py <var 세트 폴더> [cuda|cpu]"""
import json, os, pickle, sys, wave
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path.insert(0, str(ROOT / 'apps/scorer/src')); sys.path.insert(0, str(ROOT / 'ml/dgop-robust')); sys.path.insert(0, str(HERE))
from robust.engine import GpuEngine
from liplab_scorer import jamo, signal
from rowlib import make_row

VAR = Path(sys.argv[1]); dev = sys.argv[2] if len(sys.argv) > 2 else 'cuda'
texts = {t['id']: t for t in json.load(open(VAR / 'texts.json', encoding='utf-8'))}
eng = GpuEngine('base', device=dev)
out = []; files = sorted((VAR / 'takes').rglob('*.wav'))
for n, f in enumerate(files):
    cond, voice, tid = f.parent.parent.name, f.parent.name, f.stem
    with wave.open(str(f)) as w:
        y = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float32) / 32768.0
    st = signal.measure(y); tr, _ = signal.trim(y, lead_s=signal.LEAD_MARGIN_S)
    a, s = eng.log_probs(signal.normalize(tr)); t = texts[tid]
    r = make_row(a, s, jamo.text_to_tokens(t['text']), dev=dev)
    r.update({'cond': cond, 'voice': voice, 'id': tid, 'target': t['target'], 'wrong': False, 'split': t.get('split', ''), 'snr': st.snr_db})
    out.append(r)
    if n % 1000 == 0: print(n, len(files), flush=True)
pickle.dump(out, open(VAR / 'llr_ref.pkl', 'wb'))
print('done', len(out))
