"""조건별 채점. takes/<조건>/<목소리>/<글 id>.wav 를 실제 서비스 경로(service.score_wav)로 채점해 JSONL로 쓴다.
점수 숫자는 사용자에게 안 보이지만 분석용으로 기계 점수를 적는다(var 밖으로 안 나감, 문서엔 집계만).
실행: ml/.venv python -I run_robust.py --src <채점기 src 폴더> --var <var/robust> --out <rows.jsonl> [--wrong-as-target]
(오수용: 틀린 글로 만든 녹음을 원래 문장을 목표로 채점)"""
import argparse, json, sys, time
from pathlib import Path
ap = argparse.ArgumentParser(); ap.add_argument('--src', required=True); ap.add_argument('--var', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--tag', default='run'); a = ap.parse_args()
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, a.src); sys.path.insert(0, str(ROOT / 'ml/dgop-robust'))
from liplab_scorer import service  # noqa: E402
from robust.engine import GpuEngine  # noqa: E402
VAR = Path(a.var); texts = {t['id']: t for t in json.load(open(VAR / 'texts.json', encoding='utf-8'))}
sents = {t['id']: t['text'] for t in texts.values() if not t['wrong']}
eng = GpuEngine('base', device='cuda')
service.score_wav(eng, (VAR / 'takes/clean').rglob('*.wav').__next__().read_bytes(), sents['daily.01'])  # 예열
out = open(a.out, 'w', encoding='utf-8'); n = 0; t0 = time.perf_counter()
for f in sorted((VAR / 'takes').rglob('*.wav')):
    cond, voice, tid = f.parent.parent.name, f.parent.name, f.stem
    t = texts[tid]; target = sents[t['target']]
    t1 = time.perf_counter(); r = service.score_wav(eng, f.read_bytes(), target, lead_trim=True); ms = (time.perf_counter() - t1) * 1000
    q = r.get('quality', {})
    out.write(json.dumps({'cond': cond, 'voice': voice, 'id': tid, 'wrong': t['wrong'], 'kind': t.get('kind', ''), 'status': r['status'],
                          'abstain': r.get('abstain', ''), 'band': r.get('band', ''), 'display': (r.get('therapist') or {}).get('display'),
                          'snr': q.get('snrDb'), 'noisy': q.get('noisy'), 'ms': round(ms, 1), 'src': a.tag}, ensure_ascii=False) + '\n'); n += 1
out.close(); print(n, 'rows', round(time.perf_counter() - t0), 's')
