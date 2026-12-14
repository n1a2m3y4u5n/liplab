"""rows_before/after.jsonl → 문서에 붙일 표(마크다운). 사용: python -X utf8 report_tables.py <var/robust>"""
import json, math, sys
from collections import defaultdict
from pathlib import Path
V = Path(sys.argv[1])
def load(p): return [json.loads(l) for l in open(V / p, encoding='utf-8')]
B = load('rows_before.jsonl'); A = load('rows_after.jsonl')
def wil(k, n):
    if n == 0: return '-'
    p = k / n; z = 1.96; d = 1 + z * z / n; c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return f'{100 * p:.1f} [{100 * max(0, c - h):.1f}~{100 * min(1, c + h):.1f}]'
def agg(rows, wrong):
    g = defaultdict(list)
    for r in rows:
        if r['wrong'] == wrong: g[r['cond']].append(r)
    return g
gb, ga, wb = agg(B, False), agg(A, False), agg(B, True)
ORDER = ['clean', 'phone', 'aac32', 'aac16', 'opus16', 'opus8', 'pink20', 'pink10', 'pink5', 'pink0', 'brown20', 'brown10', 'brown5', 'brown0', 'babble20', 'babble10', 'babble5', 'babble0', 'tempo80', 'tempo90', 'tempo110', 'tempo130', 'lvl-30', 'lvl-20', 'lvl-10', 'cuthead100', 'cuthead200', 'cuttail150', 'cuttail300', 'lead0', 'lead2', 'tail0']
def rs(rows):
    d = defaultdict(int)
    for r in rows:
        if r['abstain']: d[r['abstain']] += 1
    return ', '.join(f'{k} {v}' for k, v in sorted(d.items())) or '없음'
print('| 조건 | n | 오거부(낮음) % [95%] | 보류 % [95%] | 보류 이유 (전) | 보류 이유 (후) | 높음 % |'); print('|---|---|---|---|---|---|---|')
for c in ORDER:
    rb, ra = gb[c], ga[c]; n = len(rb)
    print(f"| {c} | {n} | {wil(sum(r['band'] == 'low' for r in rb), n)} | {wil(sum(r['status'] == 'abstain' for r in rb), n)} | {rs(rb)} | {rs(ra)} | {100 * sum(r['band'] == 'high' for r in rb) / n:.1f} |")
print(); print('| 조건 | n | 오수용 엄격(높음) % [95%] | 오수용 느슨(높음·보통) % [95%] | 보류 % | 낮음 % |'); print('|---|---|---|---|---|---|')
for c in ['clean', 'phone', 'aac32', 'pink20', 'babble20', 'babble10', 'tempo90', 'tempo110', 'lvl-30']:
    r = wb[c]; n = len(r)
    print(f"| {c} | {n} | {wil(sum(x['band'] == 'high' for x in r), n)} | {wil(sum(x['band'] in ('high', 'mid') for x in r), n)} | {100 * sum(x['status'] == 'abstain' for x in r) / n:.1f} | {100 * sum(x['band'] == 'low' for x in r) / n:.1f} |")
print()
for k in ('cho', 'jung'):
    r = [x for x in wb['clean'] if x['kind'] == k]; print(k, len(r), 'high', sum(x['band'] == 'high' for x in r))
print('voice | correct n | wrong n | wrong high | wrong abstain (clean)')
for v in sorted(set(x['voice'] for x in B)):
    r = [x for x in wb['clean'] if x['voice'] == v]; c = [x for x in gb['clean'] if x['voice'] == v]
    print(v, len(c), len(r), sum(x['band'] == 'high' for x in r), sum(x['status'] == 'abstain' for x in r))
print('babble10 abstain by voice'); 
for v in sorted(set(x['voice'] for x in B)):
    c = [x for x in gb['babble10'] if x['voice'] == v]; print(v, sum(x['status'] == 'abstain' for x in c), '/', len(c))
