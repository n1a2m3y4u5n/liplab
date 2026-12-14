"""탐색: 소음(babble)에서 '문장 불일치' 보류가 많은 까닭이 끼어든 글자(삽입) 때문인지 본다.
맞게 읽은 말과, 다른 문장 3개를 목표로 한 채점(진짜 다른 말)에서 편집거리 비 두 가지를 비교: 전체(현재) vs 삽입 뺀 것(대치+빠짐)."""
import json, sys
from pathlib import Path
import numpy as np, soundfile as sf
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src')); sys.path.insert(0, str(ROOT / 'ml/dgop-robust'))
from robust.engine import GpuEngine
from liplab_scorer import jamo, scoring, signal
VAR = ROOT / 'apps/scorer/var/robust'
texts = {t['id']: t for t in json.load(open(VAR / 'texts.json', encoding='utf-8'))}
sents = {t['id']: t['text'] for t in texts.values() if not t['wrong']}
ids = sorted(sents); eng = GpuEngine('base', device='cuda'); vocab = jamo.VOCAB
def align_ops(a, b):
    """a=해독, b=목표. (전체 편집거리, 삽입 뺀 거리 = 대치+빠짐)"""
    n, m = len(a), len(b); D = [[(0, 0)] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1): D[i][0] = (i, 0)          # a 쪽 글자만 있음 = 삽입
    for j in range(m + 1): D[0][j] = (j, j)          # 목표 글자 빠짐
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            c = [(D[i - 1][j][0] + 1, D[i - 1][j][1]), (D[i][j - 1][0] + 1, D[i][j - 1][1] + 1),
                 (D[i - 1][j - 1][0] + (a[i - 1] != b[j - 1]), D[i - 1][j - 1][1] + (a[i - 1] != b[j - 1]))]
            D[i][j] = min(c)
    return D[n][m]
out = []
for cond in ('clean', 'babble20', 'babble10', 'pink10'):
    for f in sorted((VAR / 'takes' / cond).rglob('*.wav')):
        t = texts[f.stem]
        if t['wrong']: continue
        y, _ = sf.read(f, dtype='float32'); st = signal.measure(y)
        if st.snr_db is None or st.snr_db < 10: continue
        tr, _ = signal.trim(y, lead_s=signal.LEAD_MARGIN_S); a_lp, _ = eng.log_probs(signal.normalize(tr))
        dec = scoring.greedy_tokens(a_lp, vocab[jamo.PAD], vocab[jamo.WORD_DELIM])
        tg = [vocab[x] for x in jamo.text_to_tokens(sents[t['id']]) if jamo.is_scorable(x)]
        full, noins = align_ops(dec, tg)
        out.append({'cond': cond, 'same': True, 'full': full / len(tg), 'noins': noins / len(tg)})
        for o in [i for i in ids if i != t['id']][:6]:   # 다른 문장 6개를 목표로(진짜 다른 말)
            tg2 = [vocab[x] for x in jamo.text_to_tokens(sents[o]) if jamo.is_scorable(x)]
            full2, noins2 = align_ops(dec, tg2)
            out.append({'cond': cond, 'same': False, 'full': full2 / len(tg2), 'noins': noins2 / len(tg2)})
json.dump(out, open(VAR / 'mismatch_probe.json', 'w'))
for cond in ('clean', 'babble20', 'babble10', 'pink10'):
    for key in ('full', 'noins'):
        s = [r[key] for r in out if r['cond'] == cond and r['same']]; d = [r[key] for r in out if r['cond'] == cond and not r['same']]
        print(cond, key, 'same>0.75 %.1f%%' % (100 * np.mean([x > .75 for x in s])), 'different>0.75 %.1f%%' % (100 * np.mean([x > .75 for x in d])), 'median same %.2f different %.2f' % (np.median(s), np.median(d)))
