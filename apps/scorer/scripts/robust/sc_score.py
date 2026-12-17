"""BAND: 학습자 0~100 점수(scoring.learner_score)를 사람 낭독·합성 자료에 매겨 분포를 표로. 띠 규칙은 운영과 같은 A안."""
import sys, builtins; sys.path.insert(0, '.')
_p = builtins.print; builtins.print = lambda *a, **k: None
import sc_band2 as B
builtins.print = _p
import pickle, torch, numpy as np
from liplab_scorer import scoring, jamo
RULE = (0.70, None, 0.5, 9.72)


def why_of(r):
    """운영 cap_band 순서와 같게: mismatch → recheck → near"""
    if r['status'] != 'scored' or r['band'] != 'high': return None
    if r['mismatch'] > 0.5: return 'mismatch'
    if r['z'] > B.TAU1: return 'recheck'
    if r['z'] > RULE[3]: return 'near'
    return None


def score(r):
    d = B.decide(r, *RULE)
    if d == 'diff': return scoring.learner_score(None, r['mismatch'], None, None, 'mismatch')
    if d == 'abstain': return None
    return scoring.learner_score(r['display'], r['mismatch'], d, why_of(r))


# display: 사람 낭독은 rows_base2(lab-black), 합성은 로컬 확률 캐시로 다시 계산
z2 = {(r['cond'], r['id']): r['display'] for r in pickle.load(open(B.VAR / 'zreal/rows_base2.pkl', 'rb'))}
for r in B.ZD + B.ZT: r['display'] = z2.get((r['cond'], r['id']))
texts = {}
for name, rows in (('robust2', B.TESTc), ('robust', B.S1)):
    import json
    tx = {t['id']: t for t in json.load(open(B.VAR / name / 'texts.json', encoding='utf-8'))}
    for r in rows:
        d = torch.load(B.VAR / name / 'lp' / f"{r['cond']}__{r['voice']}__{r['id']}.pt")
        toks = jamo.text_to_tokens(tx[tx[r['id']]['target']]['text'])
        sc = scoring.score_log_probs(toks, d['a'].float(), d['s'].float())
        r['display'] = (sc.get('therapist') or {}).get('display')
for r in B.ODEV + B.OTEST: r['display'] = 85.0  # 다른 문장은 대부분 보류라 display 를 안 씀(남는 것은 높게 둔 최악 가정)

print('| 자료 | 녹음 | 점수 중앙 | 25~75% | 80 이상 | 50 미만 | 점수 없음(보류) |\n|---|---|---|---|---|---|---|')
for n, rs in B.groups + [('합성 다른 문장(개발)', B.ODEV)]:
    s = [score(r) for r in rs]; v = np.array([x for x in s if x is not None], float)
    print(f"| {n} | {len(rs)} | {np.median(v):.0f} | {np.percentile(v, 25):.0f}~{np.percentile(v, 75):.0f} | {np.mean(v >= 80)*100:.1f}% | {np.mean(v < 50)*100:.1f}% | {np.mean([x is None for x in s])*100:.1f}% |")
# 지금 display 그대로 쓸 때
print('\n지금 display 그대로(참고): ' + ', '.join(f"{n} 중앙 {np.median([r['display'] for r in rs if r.get('display') is not None]):.0f}" for n, rs in B.groups[:6]))
