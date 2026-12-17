"""기본 합성 음성(base/<목소리>/<글 id>.wav) → 조건별 녹음(takes/<조건>/<목소리>/<글 id>.wav, 16kHz 모노 16비트).
앱 녹음처럼 만든다: 말소리 -23 dBFS, 앞 0.5초·뒤 0.6초, -55 dBFS 바닥 잡음(ml/dgop-robust/robust/perturb.py 재사용).
코드 합성 소음만 쓴다(다른 목소리 4개 겹침 babble, 분홍·갈색 잡음). 사람 녹음·금지 자료는 쓰지 않는다.
실행: ml/.venv python -I make_conditions.py <var/robust>   (코덱 조건은 codec.py가 이어서 만든다)
"""
import importlib.util, json, sys, zlib
from pathlib import Path
import numpy as np, soundfile as sf
from scipy import signal as ss

ROOT = Path(__file__).resolve().parents[4]
spec = importlib.util.spec_from_file_location('perturb', ROOT / 'ml/dgop-robust/robust/perturb.py')
P = importlib.util.module_from_spec(spec); spec.loader.exec_module(P)
SR = 16000
VAR = Path(sys.argv[1])
texts = json.load(open(VAR / 'texts.json', encoding='utf-8'))
ID_WRONG = {t['id']: t['wrong'] for t in texts}
ID_TARGET = {t['id']: t.get('target', t['id']) for t in texts}
import os
ONLY = os.environ.get('ONLY_CONDS')


def load_words(path):
    y, sr = sf.read(path, dtype='float32')
    y = y if y.ndim == 1 else y.mean(1)
    if sr != SR:
        y = ss.resample_poly(y, SR, sr).astype(np.float32)
    # 말 앞뒤 무음 걷어내기(10 ms 창, 최대 -40 dB 아래)
    n = 160; m = len(y) // n
    db = 10 * np.log10(np.mean(y[: m * n].reshape(m, n) ** 2, axis=1) + 1e-12)
    idx = np.nonzero(db > db.max() - 40)[0]
    return y[idx[0] * n:(idx[-1] + 1) * n] if len(idx) else y


def noise_of(kind, n, rng, talkers):
    if kind == 'babble': return P.babble(n, talkers, rng)
    return P.colored_noise(n, rng, 1.0 if kind == 'pink' else 2.0)


def make(words, cond, seed, talkers):
    rng = np.random.default_rng(seed); w = words
    lead, tail, level = 0.5, 0.6, P.LEVEL_DBFS
    if cond.startswith('tempo'): w = P.tempo(w, int(cond[5:]) / 100.0)
    if cond.startswith('lvl'): level = float(cond[3:])
    if cond.startswith('cuthead'): w = w[int(int(cond[7:]) / 1000 * SR):]
    if cond.startswith('cuttail'): w = w[: len(w) - int(int(cond[7:]) / 1000 * SR)]
    if cond == 'lead0': lead = 0.0
    if cond == 'lead2': lead = 2.0
    if cond == 'tail0': tail = 0.0
    w = P.fade(w)
    out = np.zeros(int(lead * SR) + len(w) + int(tail * SR), dtype=np.float32)
    w = (w * (P.db_to_amp(level) / max(P.active_rms(w), 1e-9))).astype(np.float32)
    out[int(lead * SR): int(lead * SR) + len(w)] = w
    out += (rng.standard_normal(len(out)) * P.db_to_amp(P.FLOOR_DBFS)).astype(np.float32)
    if cond == 'phone': out = P.phone_mic(out)
    for kind in ('babble', 'pink', 'brown'):
        if cond.startswith(kind):
            out = P.add_noise(out, noise_of(kind, len(out), rng, talkers), float(cond[len(kind):]), P.db_to_amp(level))
    pk = float(np.max(np.abs(out)))
    if pk > 0.99 and not cond.startswith('lvl'): out = out * (0.99 / pk)  # 큰 음량 조건은 일부러 잘리게 둔다(마이크 포화)
    return P.to_pcm16(out)


CORRECT_CONDS = (['clean', 'phone', 'aac32', 'aac16', 'opus16', 'opus8']
                 + [f'{k}{s}' for k in ('babble', 'pink', 'brown') for s in (20, 10, 5, 0)]
                 + [f'tempo{r}' for r in (80, 90, 110, 130)] + ['lvl-30', 'lvl-20', 'lvl-10']
                 + ['cuthead100', 'cuthead200', 'cuttail150', 'cuttail300', 'lead0', 'lead2', 'tail0'])
WRONG_CONDS = ['clean', 'babble20', 'babble10', 'pink20', 'phone', 'aac32', 'tempo90', 'tempo110', 'lvl-30']
CODEC_BASE = {'aac32': 'clean', 'aac16': 'clean', 'opus16': 'clean', 'opus8': 'clean'}

if __name__ == '__main__':
    voices = sorted(p.name for p in (VAR / 'base').iterdir() if p.is_dir())
    words = {v: {t['id']: load_words(VAR / 'base' / v / f"{t['id']}.wav") for t in texts if (VAR / 'base' / v / f"{t['id']}.wav").exists()} for v in voices}
    n = 0
    for v in voices:
        for t in texts:
            if t['id'] not in words[v]: continue
            others = [words[v2][k] for v2 in voices if v2 != v for k in words[v2] if ID_TARGET[k] != ID_TARGET[t['id']] and not ID_WRONG[k]]
            rng = np.random.default_rng(zlib.crc32(f"{v}|{t['id']}".encode())); pick = rng.choice(len(others), 4, replace=False) if len(others) >= 4 else []  # 문장이 적으면 babble 없이(clean·phone만 쓸 때)
            talkers = [others[i] for i in pick]
            for cond in ([c for c in (WRONG_CONDS if t['wrong'] else CORRECT_CONDS) if not ONLY or c in ONLY.split(',')]):
                c = CODEC_BASE.get(cond, cond)
                y = make(words[v][t['id']], c, zlib.crc32(f"{v}|{t['id']}|{c}".encode()), talkers)
                d = VAR / 'takes' / cond / v; d.mkdir(parents=True, exist_ok=True)
                sf.write(d / f"{t['id']}.wav", y, SR, subtype='PCM_16'); n += 1
    print('takes', n, 'voices', voices)
