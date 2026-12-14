"""Supertonic 3 합성 음성으로 texts.json 전부 읽기(기계 생성 음성). envs/supertonic 환경에서:
python gen_supertonic.py <texts.json> <out_dir> F1 F2 M1 M2"""
import json, sys
from pathlib import Path
import numpy as np, soundfile as sf
from supertonic import TTS
texts = json.load(open(sys.argv[1], encoding='utf-8')); out = Path(sys.argv[2])
tts = TTS(model='supertonic-3', model_dir='D:/work/liplab-tts/models/supertonic3', auto_download=False, intra_op_num_threads=4)
for v in sys.argv[3:]:
    st = tts.get_voice_style(v); d = out / f'st-{v}'; d.mkdir(parents=True, exist_ok=True)
    for t in texts:
        w, _ = tts.synthesize(t['text'], st, lang='ko')
        sf.write(d / f"{t['id']}.wav", np.asarray(w).squeeze(), tts.sample_rate)
    print(v, len(texts), flush=True)
