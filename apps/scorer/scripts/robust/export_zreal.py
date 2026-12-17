"""SCORER2: Zeroth 사람 낭독 평가 문항(표본 900)을 eval_real.py 와 같은 녹음(make_take, 씨앗=전체 목록 순번)으로 wav 저장(lab PC 계산용, git 밖)."""
import importlib.util, json, pickle, sys, wave
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[4]
spec = importlib.util.spec_from_file_location('perturb', ROOT / 'ml/dgop-robust/robust/perturb.py'); P = importlib.util.module_from_spec(spec); spec.loader.exec_module(P)
OUT = ROOT / 'apps/scorer/var/zreal'; sub = {t['id'] for t in json.load(open(ROOT / 'apps/scorer/var/zref/texts_sub.json', encoding='utf-8'))}
texts = []
for name in ('zeroth-dev', 'zeroth-test'):
    items = pickle.load(open(f'D:/work/liplab-data/cache/items/{name}.pkl', 'rb'))
    for k, it in enumerate(items):
        if it['id'] not in sub: continue
        texts.append({'id': it['id'], 'text': it['text'], 'target': it['id'], 'wrong': False, 'split': name})
        for cond in ('clean', 'phone_eq'):
            y = P.make_take(it['words'], cond, seed=k); d = OUT / 'takes' / cond / 'human'; d.mkdir(parents=True, exist_ok=True)
            with wave.open(str(d / f"{it['id']}.wav"), 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(np.clip(np.round(y * 32767), -32768, 32767).astype('<i2').tobytes())
json.dump(texts, open(OUT / 'texts.json', 'w', encoding='utf-8'), ensure_ascii=False); print(len(texts))
