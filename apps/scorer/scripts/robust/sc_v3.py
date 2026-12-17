"""SCORER3: v2(w2v-BERT 더한 판정)를 운영 기준표에 넣기.
1) 띠 상한 문턱 tau_mid 를 v2 점수로 다시 정한다: 개발 자료만(Zeroth 개발 사람, 합성 개발 40문장, 합성 '다른 문장' 개발).
   규칙은 BAND 와 같다: 사람 맞게 읽음 high 감소 ≤ 10%p 안에서 합성 바꿈 high 가 가장 적은 Zeroth 개발 분위.
   recheck 문턱 tau 는 SCORER2 에서 개발로 정한 9.81(sc_v2_<TAG>.json) 그대로.
2) 시험(Zeroth 시험 사람, 합성 시험 40, 앱 문장 16, 다른 문장 시험)은 마지막에 한 번: 재현율·거짓 표시·띠 표.
3) recheck_refs.json 에 문장별 mN·sN 과 v2 블록을 더해 쓴다.
사용: TAG=s6000 sc_v3.py <out recheck_refs.json>"""
import os, sys, json; sys.path.insert(0, '.')
import builtins
_p = builtins.print; builtins.print = lambda *a, **k: None
import sc_band2 as B  # ZD, ZT, DEVc, TESTc, S1, ODEV, OTEST (v1 z 와 띠·mismatch)
builtins.print = _p
from sc_v2 import attach, nstats, v2, TAG
from sc_final import *

cfg = json.load(open(VAR / f'sc_v2_{TAG}.json'))
WO, WN, BETA2, TAU2 = cfg['w_old'], cfg['w_new'], cfg['beta'], cfg['tau']
ORDER = ['low', 'mid', 'high']

# v2 점수: 사람(Zeroth)은 문장별 합성 기준(zref), 합성은 목소리 빼고 재기
zref = attach(pickle.load(open(VAR / 'zref/llr_ref.pkl', 'rb')), 'zref')
zby = defaultdict(list)
for x in zref:
    if x['cond'] in REFC: zby[x['id']].append(x)


def add_v2(rows, name, key, refsel):
    new = {key(r): r for r in pickle.load(open(VAR / name / f'rows_{TAG}.pkl', 'rb'))}
    out = []
    for r in rows:
        n = new.get(key(r))
        if n is None: continue
        r['llr_n'] = n['llr_s']
        ref = refsel(r)
        r['z2'] = float(v2(r, nstats(ref), WO, WN, BETA2).max()) if ref and r.get('snr', 99) >= 25 else -99
        out.append(r)
    return out


ZD = add_v2(B.ZD, 'zreal', lambda r: (r['cond'], r['id']), lambda r: zby[r['id']])
ZT = add_v2(B.ZT, 'zreal', lambda r: (r['cond'], r['id']), lambda r: zby[r['id']])
r2new = {(r['cond'], r['voice'], r['id']): r for r in pickle.load(open(VAR / 'robust2' / f'rows_{TAG}.pkl', 'rb'))}
r1new = {(r['cond'], r['voice'], r['id']): r for r in pickle.load(open(VAR / 'robust' / f'rows_{TAG}.pkl', 'rb'))}
for rows, new in ((B.R2, r2new), (B.R1, r1new)):
    for r in rows:
        n = new.get((r['cond'], r['voice'], r['id']))
        if n is not None: r['llr_n'] = n['llr_s']
ref2, ref1 = defaultdict(list), defaultdict(list)
for rows, ref in ((B.R2, ref2), (B.R1, ref1)):
    for r in rows:
        if not r['wrong'] and r['cond'] in REFC and 'llr_n' in r: ref[r['target']].append(r)
for rows, ref in ((B.DEVc, ref2), (B.TESTc, ref2), (B.S1, ref1)):
    for r in rows:
        rs = [x for x in ref[r['target']] if x['voice'] != r['voice']]
        r['z2'] = float(v2(r, nstats(rs), WO, WN, BETA2).max()) if 'llr_n' in r and rs and r.get('snr', 0) >= 25 else -99
for r in B.ODEV + B.OTEST: r['z2'] = -99  # 다른 문장은 z 를 모름(보수적), mismatch 로만


def decide(r, tm):
    """운영 cap_band 순서: 보류(0.70) → 일치율(0.5) → recheck(v2 문턱) → near(tm)"""
    if r['status'] != 'scored':
        return 'diff' if r.get('abstain') == 'mismatch' else 'abstain'
    m = r['mismatch']
    if m > 0.70: return 'diff'
    b = ORDER.index(r['band'])
    if m > 0.5: b = min(b, 1)
    if r['z2'] > TAU2: b = min(b, 1)
    if tm is not None and r['z2'] > tm: b = min(b, 1)
    return ORDER[b]


rate = lambda rows, tm, w='high': float(np.mean([decide(r, tm) == w for r in rows]))
hi0 = float(np.mean([r['status'] == 'scored' and r['band'] == 'high' for r in ZD]))
qz = lambda q: float(np.quantile([r['z2'] for r in ZD], q))
DEVw = [r for r in B.DEVc if r['wrong']]
cands = []
for q in (None, .97, .95, .9, .85, .8):
    tm = None if q is None else qz(q)
    hum = rate(ZD, tm)
    cands.append((hi0 - hum <= 0.10, -rate(DEVw, tm), hum, q, tm))
    print(f'개발 후보 q={q} tau_mid={tm if tm is None else round(tm, 2)}: 사람 high {hum*100:.1f}% (원래 {hi0*100:.1f}%), 합성 바꿈 high {rate(DEVw, tm)*100:.1f}%, 다른 문장 high {rate(B.ODEV, tm)*100:.1f}%')
cands.sort(key=lambda x: (x[0], x[1], x[2]))
_, _, _, QM, TM = cands[-1]
print(f'고른 tau_mid: ZDEV {QM} 분위 = {TM}')

# 시험: 마지막 한 번
print('\n| 자료 | 녹음 | 지금(v1) high | v2 high | v2 mid | v2 low | v2 다르게 들렸어요 | v2 거짓 표시(맞게 읽음에서 글자 짚음) |\n|---|---|---|---|---|---|---|---|')
groups = [('사람 낭독 맞게(Zeroth 시험)', ZT), ('합성 맞게(시험 40)', [r for r in B.TESTc if not r['wrong']]), ('합성 한 소리 바꿈(시험 40)', [r for r in B.TESTc if r['wrong']]),
          ('합성 맞게(앱 문장 16)', [r for r in B.S1 if not r['wrong']]), ('합성 한 소리 바꿈(앱 문장 16)', [r for r in B.S1 if r['wrong']]), ('합성 다른 문장(시험)', B.OTEST),
          ('(개발) 사람 낭독 맞게(Zeroth 개발)', ZD)]
for n, rs in groups:
    v1hi = B.rate(rs, (0.70, None, 0.5, 9.72))
    fp = np.mean([r['z2'] > TAU2 for r in rs]) * 100 if rs and ('맞게' in n) else float('nan')
    print(f"| {n} | {len(rs)} | {v1hi*100:.1f}% | " + ' | '.join(f'{rate(rs, TM, w)*100:.1f}%' for w in ('high', 'mid', 'low', 'diff')) + f" | {fp:.1f}% |")

# 기준표 쓰기
if len(sys.argv) > 1:
    out = json.load(open(sys.argv[1], encoding='utf-8'))
    VOICES = {'st-F1', 'st-F2', 'st-M1', 'st-M2', 'sapi-heami'}
    rows = [r for r in B.R1 if not r['wrong'] and r['cond'] in ('clean', 'phone') and r['voice'] in VOICES and 'llr_n' in r]
    for name in ('appref', 'wordref'):
        rs = attach([r for r in pickle.load(open(VAR / name / 'llr_ref.pkl', 'rb')) if r['cond'] in ('clean', 'phone')], name)
        texts = {t['id']: t['text'] for t in json.load(open(VAR / name / 'texts.json', encoding='utf-8'))}
        for r in rs: r['text'] = texts[r['id']]
        rows += rs
    by = defaultdict(list)
    for r in rows: by[' '.join(jamo.text_to_tokens(r['text']))].append(r)
    done = 0
    for k, s in out['sentences'].items():
        rs = by.get(k, [])
        if len(rs) != s['n_takes']: print('기준 녹음 수 다름', s['text'], len(rs)); continue
        Nn = np.stack([x['llr_n'] for x in rs]); assert Nn.shape[1] == len(s['mA'])
        s['mN'] = [round(float(x), 3) for x in Nn.mean(0)]; s['sN'] = [round(float(x), 3) for x in Nn.std(0)]; done += 1
    out['v2'] = {'tau': TAU2, 'tau_mid': TM, 'tau_mid_q': QM, 'w_old': WO, 'w_new': WN, 'beta': BETA2, 'model': f'w2vbert-zeroth-{TAG}',
                 'note': 'SCORER3 2026-12-17: z = w_old·(정렬기 z + 채점기 z) + w_new·w2v-BERT z + beta·v0. 문턱 tau = max(합성 개발 96%, Zeroth 개발 사람 98%), tau_mid = Zeroth 개발 분위(BAND 규칙). docs/03-eval/scorer3-v2-deploy-2026-12-17.md'}
    json.dump(out, open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False)
    print('기준표 v2:', done, '/', len(out['sentences']), '문장')
