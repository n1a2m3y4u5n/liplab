"""SCORER: 낱말 판(SPEAK34) 50낱말 — 합성 5목소리 맞게 읽은 말의 거짓 표시(목소리 빼고 재기)와 too_short 보류."""
import sys, json, wave; sys.path.insert(0, '.')
from sc_final import *
from liplab_scorer import signal, scoring
W = VAR / 'wordref'
texts = {t['id']: t['text'] for t in json.load(open(W / 'texts.json', encoding='utf-8'))}
rows = pickle.load(open(W / 'llr_ref.pkl', 'rb'))
for r in rows: r['text'] = texts[r['id']]
ref = defaultdict(list)
for r in rows:
    if r['cond'] in ('clean', 'phone'): ref[r['id']].append(r)
tau = json.load(open(ROOT / 'apps/scorer/src/liplab_scorer/recheck_refs.json', encoding='utf-8'))['tau']
for cond in ('clean', 'phone'):
    rs = [r for r in rows if r['cond'] == cond]
    f0 = np.mean([prod_z(r, P, N).max() > TAU0 for r in rs]); f1 = np.mean([v1(r, stats([x for x in ref[r['id']] if x['voice'] != r['voice']])).max() > tau for r in rs])
    print(f'{cond}: 거짓 표시 v0 {f0*100:.1f}%  v1 {f1*100:.1f}%  (녹음 {len(rs)})')
# too_short
def speech(f):
    with wave.open(str(f)) as w: y = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float32) / 32768
    return signal.measure(y)
for cond in ('clean', 'phone', 'pink20', 'babble20'):
    out = defaultdict(int); n = 0; short = []
    for f in sorted((W / 'takes' / cond).rglob('*.wav')):
        st = speech(f); toks = jamo.text_to_tokens(texts[f.stem])
        why = scoring.pre_inference_abstain(st.speech_s, st.active_s, st.snr_db, jamo.syllable_count(toks)); out[why] += 1; n += 1
        if why == 'too_short': short.append((texts[f.stem], f.parent.name, round(st.speech_s, 2)))
    print(cond, {k: f'{v/n*100:.0f}%' for k, v in out.items()}, short[:12])
