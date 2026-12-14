import json,glob,sys,statistics as st,re
def med(v): v=[x for x in v if x is not None]; return round(st.median(v),1) if v else None
import os
names=sorted({re.sub(r'-\d+\.json$','',os.path.basename(f)) for f in glob.glob('runs/*.json')})
sel=sys.argv[1:] or names
rows=[]
for n in sel:
    runs=[json.load(open(f,encoding='utf8')) for f in sorted(glob.glob(f'runs/{n}-*.json'))]
    if not runs: continue
    cold=[r['results'][0] for r in runs]; warm=[r['results'][1] for r in runs if len(r['results'])>1]
    errs=sum(len(r['errs']) for r in runs)
    g=lambda L,k:[x.get(k) for x in L]
    ll=cold[-1].get('ll') or {}
    rows.append(f"| {n} | {len(runs)} | {med(g(cold,'readyMs'))} | {med(g(warm,'readyMs'))} | {med(g(cold,'fpsAvg'))} | {med(g(cold,'fps1pct'))} | {max(g(cold,'longMax'))} / {med([x['longMax'] for x in warm]) if warm else '-'} | {med(g(cold,'bytes'))/1e6:.1f} | {med(g(cold,'heap'))} | {ll.get('tier','-')}/{ll.get('step','-')}/{ll.get('dpr','-')}/{ll.get('head','-')} | {errs} |")
print("| 설정 | 횟수 | 보일 때까지 처음(ms) | 캐시 후(ms) | 평균 fps | 1% 최저 fps | 긴 작업 최대(ms) 처음/캐시 | 받은 MB | JS힙 MB | 단계/낮춤/DPR/머리 | 오류 |\n|---|---|---|---|---|---|---|---|---|---|---|")
print("\n".join(rows))
