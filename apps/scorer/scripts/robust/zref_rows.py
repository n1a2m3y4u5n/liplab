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
from liplab_scorer import jamo, signal, scoring
from rowlib import make_row

VAR = Path(sys.argv[1]); dev = sys.argv[2] if len(sys.argv) > 2 else 'cuda'
texts = {t['id']: t for t in json.load(open(VAR / 'texts.json', encoding='utf-8'))}
if os.environ.get('W2VBERT'):  # SCORER2: 새 모델 하나를 두 자리(a, s)에 다 넣어 그 모델의 LLR만 구한다
    from transformers import AutoFeatureExtractor, Wav2Vec2BertForCTC
    import torch
    _fe = AutoFeatureExtractor.from_pretrained(os.environ['W2VBERT']); _m = Wav2Vec2BertForCTC.from_pretrained(os.environ['W2VBERT']).to(dev).eval()
    @torch.inference_mode()
    def eng(y):
        f = _fe([y], sampling_rate=16000, return_tensors='pt')
        lp = torch.log_softmax(_m(input_features=f['input_features'].to(dev)).logits[0].float(), -1).cpu()
        return lp, lp
else:
    eng = GpuEngine('base', device=dev)
out = []; files = sorted(f for f in (VAR / 'takes').rglob('*.wav') if f.parent.parent.name in os.environ.get('CONDS', 'clean,phone,phone_eq,aac32,pink20,babble20').split(','))
for n, f in enumerate(files):
    cond, voice, tid = f.parent.parent.name, f.parent.name, f.stem
    with wave.open(str(f)) as w:
        y = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float32) / 32768.0
    st = signal.measure(y); tr, _ = signal.trim(y, lead_s=signal.LEAD_MARGIN_S)
    a, s = (eng(signal.normalize(tr)) if callable(eng) else eng.log_probs(signal.normalize(tr))); t = texts[tid]
    toks = jamo.text_to_tokens(texts[t['target']]['text'])
    r = make_row(a, s, toks, dev=dev)  # 틀린 녹음도 목표 글 기준
    sc = scoring.score_log_probs(toks, a.float(), s.float())  # band·mismatch(QAPROD: 문장이 다르면 high 금지 검토용)
    r.update({'status': sc['status'], 'band': sc.get('band'), 'display': (sc.get('therapist') or {}).get('display'), 'abstain': sc.get('abstain'), 'mismatch': sc['quality']['mismatch'], 'speech_s': st.speech_s})
    r.update({'cond': cond, 'voice': voice, 'id': tid, 'target': t['target'], 'wrong': bool(t.get('wrong')), 'split': t.get('split', ''), 'snr': st.snr_db})
    out.append(r)
    if n % 1000 == 0: print(n, len(files), flush=True)
pickle.dump(out, open(VAR / os.environ.get('OUT_NAME', 'llr_ref.pkl'), 'wb'))
print('done', len(out))
