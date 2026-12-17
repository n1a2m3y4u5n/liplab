"""SCORERPATH 재현: 브라우저 경로(가짜 마이크→MediaRecorder opus→16k)로 녹음한 결과(rec.mjs 출력 json)나 wav 를 운영 채점기로 채점.
가짜 마이크는 파일을 반복 재생하므로 mk48.py 로 뒤에 무음 4초를 붙인 파일을 써야 한다(안 붙이면 녹음 끝에 문장 앞부분이 다시 들어간다)."""
import sys, json, io, wave, numpy as np
sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parents[2] / 'src'))
from pathlib import Path
from liplab_scorer import model, service, recheck
eng = model.Engine(Path('D:/work/models/dgop_ours/aligner'), Path('D:/work/models/dgop_ours/scorer'), 4)
p = recheck.load_params()
TEXT = '천천히 말씀해 주세요'
def wavb(x, sr):
    b = io.BytesIO(); w = wave.open(b, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()); w.close(); return b.getvalue()
def show(name, by):
    r = service.score_wav(eng, by, TEXT, recheck_params=p); q = r.get('quality', {})
    print(f"{name:14s} {r['status']:7s} {str(r.get('band') or r.get('abstain')):8s} score {r.get('score')} disp {(r.get('therapist') or {}).get('display')} mm {q.get('mismatch')} rc {[x['token'] for x in r.get('recheck', [])]} heard {(r.get('heard') or {}).get('text')}")
for f in sys.argv[1:]:
    if f.endswith('.wav'): show(Path(f).stem, open(f, 'rb').read()); continue
    for k, v in json.load(open(f)).items():
        x = np.array(v['data'], np.float32)
        print(f"  [{Path(f).stem} {k}] len {len(x)/v['rate']:.2f}s peak {np.abs(x).max():.3f} clip {(np.abs(x) > .99).mean()*100:.2f}% rms {20*np.log10(np.sqrt((x**2).mean())+1e-9):.1f}dB")
        show(k, wavb(x, v['rate']))
