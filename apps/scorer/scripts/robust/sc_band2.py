"""BAND(사장님 지적 '뭘 하든 아주 가까워요만'): 띠 상한 규칙 후보를 사람 낭독·합성 자료로 비교해 표로.
신호: mismatch(= 1 − 자유 읽기 자모 일치율), v1 점수 최댓값(z, 기준표 문장), recheck(문턱 넘음).
고르는 규칙(DEV·ZDEV만): 사람 맞게 읽은 말의 high 감소 ≤ 10%p 안에서 합성 틀린 발음 high 가 가장 적은 것. 시험(ZTEST·TEST·SET1)은 보고만."""
import sys, json, itertools; sys.path.insert(0, '.')
from sc_band import rows_of, pool, stats, v1, VAR, np, defaultdict, pickle, load_set, json as _j, REFC, TAU1, jamo, scoring
import torch
ORDER = ['low', 'mid', 'high']


def decide(r, d, lo, mi, zm):
    """→ 'diff'(다르게 들렸어요 보류) | 'abstain' | band"""
    if r['status'] != 'scored':
        return 'diff' if r.get('abstain') == 'mismatch' else 'abstain'
    m = r['mismatch']
    if m > d: return 'diff'
    b = ORDER.index(r['band'])
    if lo is not None and m > lo: b = min(b, 0)
    if mi is not None and m > mi: b = min(b, 1)
    if r['z'] > TAU1: b = min(b, 1)              # recheck 가 글자를 짚음 → high 금지
    if zm is not None and r['z'] > zm: b = min(b, 1)
    return ORDER[b]


Z = rows_of('zreal'); zref = pickle.load(open(VAR / 'zref/llr_ref.pkl', 'rb'))
by = defaultdict(list)
for x in zref:
    if x['cond'] in REFC: by[x['id']].append(x)
for r in Z: r['z'] = float(v1(r, stats(by[r['id']])).max())
sets = {}
for name in ('robust2', 'robust'):
    R = rows_of(name); ref = pool(load_set(name))
    for r in R:
        r['z'] = float(v1(r, stats([x for x in ref[r['target']] if x['voice'] != r['voice'] and x['cond'] in REFC])).max()) if r.get('snr', 0) >= 25 else -99
    sets[name] = R
ZD = [r for r in Z if r['split'] == 'zeroth-dev']; ZT = [r for r in Z if r['split'] == 'zeroth-test']
R2 = sets['robust2']; R1 = sets['robust']
DEVc = [r for r in R2 if r['split'] == 'dev' and r['cond'] in ('clean', 'phone')]
TESTc = [r for r in R2 if r['split'] == 'test' and r['cond'] in ('clean', 'phone')]
S1 = [r for r in R1 if r['cond'] in ('clean', 'phone')]
# 다른 문장 읽기: 맞게 읽은 녹음(합성)의 정렬기 자유 읽기를 다른 문장 목표와 견줌 → mismatch; 띠는 원래 high 로 두고(최악) 같은 규칙
texts = {t['id']: t['text'] for t in json.load(open(VAR / 'robust2/texts.json', encoding='utf-8'))}
def other_rows(split):
    tg = sorted({r['target'] for r in R2 if r['split'] == split}); out = []
    for r in [r for r in R2 if r['split'] == split and r['cond'] == 'clean' and not r['wrong']]:
        a = torch.load(VAR / 'robust2/lp' / f"clean__{r['voice']}__{r['id']}.pt")['a'].float()
        dec = scoring.greedy_tokens(a, 0, jamo.VOCAB[jamo.WORD_DELIM])
        for k in (1, 7):
            o = tg[(tg.index(r['target']) + k) % len(tg)]; tj = [jamo.VOCAB[t] for t in jamo.text_to_tokens(texts[o]) if jamo.is_scorable(t)]
            m = scoring.edit_distance(dec, tj) / len(tj)
            out.append({'status': 'scored' if m <= 0.75 else 'abstain', 'abstain': 'mismatch' if m > 0.75 else None, 'band': 'high', 'mismatch': m, 'z': -99})  # 다른 문장의 z 는 모름 → 글자 짚기로는 못 잡는다고 보고(보수적)
    return out
ODEV, OTEST = other_rows('dev'), other_rows('test')
human_hi0 = {k: np.mean([r['status'] == 'scored' and r['band'] == 'high' for r in v]) for k, v in (('ZD', ZD), ('ZT', ZT))}


def rate(rows, rule, what='high'):
    return float(np.mean([decide(r, *rule) == what for r in rows])) if rows else float('nan')


qz = lambda q: float(np.quantile([r['z'] for r in ZD], q))
cands = []
for d, lo, mi, zq in itertools.product((0.75, 0.70, 0.64), (None, 0.64, 0.55), (None, 0.5, 0.45, 0.4), (None, .95, .9, .85, .8)):
    if lo is not None and lo >= d: continue
    if rate(ODEV, (d, lo, mi, None)) > 0.01: continue  # 다른 문장은 high 거의 0(개발 문장으로 확인)
    if mi is not None and lo is not None and mi >= lo: continue
    rule = (d, lo, mi, None if zq is None else qz(zq))
    hum = rate(ZD, rule); drop = human_hi0['ZD'] - hum
    cands.append((drop <= 0.10, -rate([r for r in DEVc if r['wrong']], rule), hum, rule, zq))
cands.sort(key=lambda x: (x[0], x[1], x[2]))
best = cands[-1]; rule = best[3]
print('고른 규칙: 보류(다르게) mismatch >', rule[0], '| low >', rule[1], '| mid >', rule[2], '| z(mid) >', None if rule[3] is None else round(rule[3], 2), f'(ZDEV {best[4]} 분위)', '| recheck → mid')


def row(name, rows, rl):
    n = len(rows); c = {w: rate(rows, rl, w) for w in ('high', 'mid', 'low', 'diff', 'abstain')}
    return f"| {name} | {n} | " + ' | '.join(f"{c[w]*100:.1f}%" for w in ('high', 'mid', 'low', 'diff', 'abstain')) + ' |'


NOW = (0.75, None, None, None)
def nowrule(r):  # 지금 운영(product): 상한 없음, recheck 도 띠에 영향 없음
    return 'diff' if r['status'] != 'scored' and r.get('abstain') == 'mismatch' else ('abstain' if r['status'] != 'scored' else r['band'])
def row_now(name, rows):
    c = {w: float(np.mean([nowrule(r) == w for r in rows])) for w in ('high', 'mid', 'low', 'diff', 'abstain')}
    return f"| {name} | {len(rows)} | " + ' | '.join(f"{c[w]*100:.1f}%" for w in ('high', 'mid', 'low', 'diff', 'abstain')) + ' |'
groups = [('사람 낭독 맞게(ZDEV)', ZD), ('사람 낭독 맞게(ZTEST)', ZT),
          ('합성 맞게(시험 40)', [r for r in TESTc if not r['wrong']]), ('합성 한 소리 바꿈(시험 40)', [r for r in TESTc if r['wrong']]),
          ('합성 맞게(앱 문장 16)', [r for r in S1 if not r['wrong']]), ('합성 한 소리 바꿈(앱 문장 16)', [r for r in S1 if r['wrong']]),
          ('합성 다른 문장(시험)', OTEST)]
hdr = '| 자료 | 녹음 | high | mid | low | 다르게 들렸어요 | 기타 보류 |\n|---|---|---|---|---|---|---|'
print('\n### 지금 운영(상한 없음)\n' + hdr); [print(row_now(n, rs)) for n, rs in groups]
print('\n### 고른 규칙\n' + hdr); [print(row(n, rs, rule)) for n, rs in groups]
print('\n### 다른 후보(ZDEV 사람 high, 시험 바꿈 high, 앱 문장 바꿈 high, 다른 문장 high)')
extra = [((0.75, 0.3, 0.1, None), '사장님 예시: 일치 90% 미만 mid, 70% 미만 low'), ((0.75, None, None, None), '보류만 지금대로 + recheck')]
for rl, why in extra + [(c[3], f'후보 z분위 {c[4]}') for c in cands[-6:]]:
    print(rl[0], rl[1], rl[2], None if rl[3] is None else round(rl[3], 2), why, '|', f"{rate(ZD, rl)*100:.1f} / {rate([r for r in TESTc if r['wrong']], rl)*100:.1f} / {rate([r for r in S1 if r['wrong']], rl)*100:.1f} / {rate(OTEST, rl)*100:.1f}")
json.dump({'diff': rule[0], 'low': rule[1], 'mid': rule[2], 'z_mid': rule[3], 'z_mid_q': best[4]}, open(VAR / 'band_rule.json', 'w'))
