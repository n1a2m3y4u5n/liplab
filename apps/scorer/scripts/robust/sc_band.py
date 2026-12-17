"""QAPROD: '문장이 다르면 high 금지' band 상한 규칙의 영향. 사전등록 docs/03-eval/scorer2-w2vbert-prereg-2026-12-17.md 추가 절."""
import sys, json; sys.path.insert(0, '.')
from sc_final import *
import torch
from liplab_scorer import scoring
TAU1 = json.load(open(ROOT / 'apps/scorer/src/liplab_scorer/recheck_refs.json', encoding='utf-8'))['tau']
def rows_of(name):
    rs = pickle.load(open(VAR / name / 'rows_base.pkl', 'rb'))
    if name != 'zreal':
        base = {(r['cond'], r['voice'], r['id']): r for r in load_set(name)}
        for r in rs:
            b = base[(r['cond'], r['voice'], r['id'])]; r.update({k: b[k] for k in ('wrong_tok', 'syl', 'kind', 'text')})
    return rs
def cap(band, mm, flag, M, M2=None, use_flag=True):
    M2 = M if M2 is None else M2  # 변경: ZDEV 99%(0.64)가 0.5보다 커서 두 단계 대신 M 하나로 low
    if band is None: return None
    order = ['low', 'mid', 'high']; b = order.index(band)
    if mm > M2: b = min(b, 0)
    elif mm > M: b = min(b, 1)
    if use_flag and flag: b = min(b, 1)
    return order[b]
Z = rows_of('zreal'); zref = pickle.load(open(VAR / 'zref/llr_ref.pkl', 'rb'))
by = defaultdict(list)
for x in zref:
    if x['cond'] in REFC: by[x['id']].append(x)
for r in Z: r['flag1'] = v1(r, stats(by[r['id']])).max() > TAU1; r['flag0'] = prod_z(r, P, N).max() > TAU0
zd = [r for r in Z if r['split'] == 'zeroth-dev' and r['status'] == 'scored']
M = math.ceil(float(np.quantile([r['mismatch'] for r in zd], .99)) * 100) / 100 if False else float(np.ceil(np.quantile([r['mismatch'] for r in zd], .99) * 100) / 100)
print('M =', M, '(ZDEV 99%)')
def report(name, rs, flagkey):
    sc = [r for r in rs if r['status'] == 'scored']
    hi0 = np.mean([r['band'] == 'high' for r in sc]) if sc else 0
    for uf in (False, True):
        hi1 = np.mean([cap(r['band'], r['mismatch'], r.get(flagkey), M, use_flag=uf) == 'high' for r in sc]) if sc else 0
        dem = np.mean([r['band'] == 'high' and cap(r['band'], r['mismatch'], r.get(flagkey), M, use_flag=uf) != 'high' for r in sc]) if sc else 0
        print(f"{name:28} 채점 {len(sc):5} high {hi0*100:5.1f}% → {hi1*100:5.1f}%  (high에서 내려감 {dem*100:4.1f}%){' +recheck' if uf else ' mismatch만'}")
for sp in ('zeroth-dev', 'zeroth-test'):
    for cond in ('clean', 'phone_eq'):
        for fk in ('flag0', 'flag1'):
            report(f'{sp} {cond} {fk}', [r for r in Z if r['split'] == sp and r['cond'] == cond], fk)
R2 = rows_of('robust2'); ref2 = pool(load_set('robust2'))
for r in R2: r['flag1'] = v1(r, stats([x for x in ref2[r['target']] if x['voice'] != r['voice'] and x['cond'] in REFC])).max() > TAU1 if r.get('snr', 0) >= 25 else False
for sp in ('test',):
    for cond in ('clean', 'phone'):
        for w in (False, True):
            report(f'TEST {cond} {"틀린" if w else "맞는"} 발음', [r for r in R2 if r['split'] == sp and r['cond'] == cond and r['wrong'] == w], 'flag1')
# 다른 문장: 맞게 읽은 TEST clean 녹음의 자유 읽기를 다른 시험 문장 목표와 견줌(정렬기 greedy 는 목표와 무관)
texts = {t['id']: t['text'] for t in json.load(open(VAR / 'robust2/texts.json', encoding='utf-8'))}
tg = sorted({r['target'] for r in R2 if r['split'] == 'test'}); mm = []
for r in [r for r in R2 if r['split'] == 'test' and r['cond'] == 'clean' and not r['wrong']]:
    d = torch.load(VAR / 'robust2/lp' / f"clean__{r['voice']}__{r['id']}.pt"); a = d['a'].float()
    dec = scoring.greedy_tokens(a, 0, jamo.VOCAB[jamo.WORD_DELIM])
    other = tg[(tg.index(r['target']) + 1) % len(tg)]; toks = jamo.text_to_tokens(texts[other])
    tj = [jamo.VOCAB[t] for t in toks if jamo.is_scorable(t)]; mm.append(scoring.edit_distance(dec, tj) / len(tj))
mm = np.array(mm)
print(f'다른 문장 읽기(합성 {len(mm)}): mismatch 중앙 {np.median(mm):.2f}, >0.75(지금 보류) {np.mean(mm>0.75)*100:.0f}%, 0.5~0.75(→low) {np.mean((mm>0.5)&(mm<=0.75))*100:.0f}%, M~0.5(→mid) {np.mean((mm>M)&(mm<=0.5))*100:.0f}%, ≤M {np.mean(mm<=M)*100:.0f}%')
print('사람 ZTEST mismatch 분위수 50/90/99/99.9', np.quantile([r['mismatch'] for r in Z if r['split']=='zeroth-test' and r['status']=='scored'], [.5,.9,.99,.999]).round(3))
