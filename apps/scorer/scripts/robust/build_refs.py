"""SCORER: 앱 문장 합성 기준표(recheck_refs.json) 만들기. 합성 5목소리(Supertonic F1·F2·M1·M2, Windows Heami) × clean·phone 의
맞게 읽은 녹음 후보 행에서 후보별 LLR 평균·표준편차. 사용: build_refs.py <out.json> <tau> [tau_mid]"""
import sys, json; sys.path.insert(0, '.')
from sc_final import *
VOICES = {'st-F1', 'st-F2', 'st-M1', 'st-M2', 'sapi-heami'}
rows = [r for r in load_set('robust') if not r['wrong'] and r['cond'] in ('clean', 'phone') and r['voice'] in VOICES]
app = []
for name in ('appref', 'wordref'):  # 말하기 연습 문장 + 낱말 판(SPEAK34) 50낱말
    rs = [r for r in pickle.load(open(VAR / name / 'llr_ref.pkl', 'rb')) if r['cond'] in ('clean', 'phone')]
    texts = {t['id']: t['text'] for t in json.load(open(VAR / name / 'texts.json', encoding='utf-8'))}
    for r in rs: r['text'] = texts[r['id']]
    app += rs
by = defaultdict(list)
for r in rows + app: by[r['text']].append(r)
sents = {}
for text, rs in by.items():
    key = ' '.join(jamo.text_to_tokens(text)); mA, sA, mS, sS = stats(rs)
    assert len(rs) == 10, (text, len(rs))
    sents[key] = {'text': text, 'n_takes': len(rs), **{k: [round(float(x), 3) for x in v] for k, v in (('mA', mA), ('sA', sA), ('mS', mS), ('sS', sS))}}
out = {'version': 'recheck-v1-ref', 'tau': float(sys.argv[2]), 'tau_mid': float(sys.argv[3]) if len(sys.argv) > 3 else None, 'c': C, 'beta': BETA, 'lam': LAM, 'q': Q,
       'note': 'SCORER 2026-12-17(낱말 판 50낱말 더함): 문장별 합성 기준(5목소리 clean·phone). 문턱 = Zeroth 개발 사람 낭독 98% 분위수. docs/03-eval/scorer-recall-2026-12-17.md',
       'sentences': sents}
json.dump(out, open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False)
print(len(sents), 'sentences')
