"""rows_*.jsonl → 조건별 표. 맞게 읽은 말: 오거부 = '낮음'(band low), 보류 = 점수 안 냄, 정상 = 높음·보통.
틀리게 읽은 말(목표 문장은 원래 문장): 오수용 엄격 = '높음', 느슨 = '높음·보통'(보류는 수용 아님).
사용: python analyze.py rows_before.jsonl [rows_after.jsonl]"""
import json, sys, statistics as st
from collections import defaultdict

def load(p): return [json.loads(l) for l in open(p, encoding='utf-8')]
def pct(a, b): return f'{100 * a / b:.1f}' if b else '-'
def table(rows):
    g = defaultdict(list)
    for r in rows: g[(r['wrong'], r['cond'])].append(r)
    out = {}
    for (w, c), rs in g.items():
        n = len(rs); ab = sum(r['status'] == 'abstain' for r in rs); lo = sum(r['band'] == 'low' for r in rs)
        hi = sum(r['band'] == 'high' for r in rs); mid = sum(r['band'] == 'mid' for r in rs)
        ms = [r['ms'] for r in rs]
        out[(w, c)] = dict(n=n, abstain=ab, low=lo, mid=mid, high=hi, ms=st.median(ms),
                           reasons={k: sum(r['abstain'] == k for r in rs) for k in set(r['abstain'] for r in rs if r['abstain'])})
    return out
if __name__ == '__main__':
    for p in sys.argv[1:]:
        t = table(load(p)); print('==', p)
        print('맞게 읽은 말: 조건 n | 오거부(낮음)% | 보류% | 높음% | 보통% | 중앙 ms')
        for (w, c), d in sorted(t.items(), key=lambda x: x[0]):
            if not w: print(f"{c:12s} {d['n']:4d} | {pct(d['low'], d['n']):>5} | {pct(d['abstain'], d['n']):>5} | {pct(d['high'], d['n']):>5} | {pct(d['mid'], d['n']):>5} | {d['ms']:.0f}  {d['reasons']}")
        print('틀리게 읽은 말: 조건 n | 오수용 엄격(높음)% | 느슨(높음·보통)% | 보류% | 낮음%')
        for (w, c), d in sorted(t.items(), key=lambda x: x[0]):
            if w: print(f"{c:12s} {d['n']:4d} | {pct(d['high'], d['n']):>5} | {pct(d['high'] + d['mid'], d['n']):>5} | {pct(d['abstain'], d['n']):>5} | {pct(d['low'], d['n']):>5}")
