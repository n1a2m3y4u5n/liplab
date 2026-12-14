"""CPU 채점기(HTTP) 1회 시간: 조건·목소리를 섞은 takes 를 순서대로 보내 중앙값·p95. 사용: python http_time.py <var/robust> <port> <n>"""
import json, sys, time, urllib.request, urllib.parse, random, statistics as st
from pathlib import Path
V = Path(sys.argv[1]); port = sys.argv[2]; n = int(sys.argv[3])
tok = (V.parent / 'scorer.token').read_text().strip()
texts = {t['id']: t for t in json.load(open(V / 'texts.json', encoding='utf-8'))}
files = [f for f in (V / 'takes').rglob('*.wav') if not texts[f.stem]['wrong']]
random.Random(7).shuffle(files); ms = []; kinds = {}
for f in files[:n]:
    text = texts[texts[f.stem]['target']]['text']
    req = urllib.request.Request(f'http://127.0.0.1:{port}/v1/score?text=' + urllib.parse.quote(text), data=f.read_bytes(), headers={'X-Scorer-Token': tok, 'Content-Type': 'audio/wav'}, method='POST')
    t = time.perf_counter(); r = json.load(urllib.request.urlopen(req)); ms.append((time.perf_counter() - t) * 1000)
    k = r['status'] if r['status'] == 'scored' else 'abstain:' + r['abstain']; kinds[k] = kinds.get(k, 0) + 1
ms.sort(); print(json.dumps({'n': len(ms), 'median_ms': round(st.median(ms)), 'p95_ms': round(ms[int(.95 * len(ms))]), 'max_ms': round(ms[-1]), 'kinds': kinds}, ensure_ascii=False))
