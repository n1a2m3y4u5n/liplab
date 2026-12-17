"""SCORER(2026-12-17): 재현율·거짓 표시율 평가 공통. 캐시된 후보 표(llr_table·real_*.pkl)만 읽고 GPU를 쓰지 않는다.
사전등록: docs/03-eval/scorer-recall-prereg-2026-12-17.md"""
import json, pickle, sys
from collections import defaultdict
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'apps/scorer/src'))
from liplab_scorer import jamo
VAR = ROOT / 'apps/scorer/var'


def load_set(name, tag=''):
    rows = pickle.load(open(VAR / name / f'llr_table{tag}.pkl', 'rb'))
    texts = {t['id']: t for t in json.load(open(VAR / name / 'texts.json', encoding='utf-8'))}
    for r in rows:
        tgt = texts[r['target']]['text']; r['text'] = tgt
        r['syl'] = jamo.token_syllable_index(tgt)
        r['wrong_tok'] = None
        if r['wrong']:
            tg = jamo.text_to_tokens(tgt); wr = jamo.text_to_tokens(texts[r['id']]['text'])
            if len(tg) == len(wr):
                d = [i for i, (x, y) in enumerate(zip(tg, wr)) if x != y]
                if len(d) == 1: r['wrong_tok'] = (d[0], wr[d[0]])
    return rows


def load_real(tag='base'):
    d = pickle.load(open(VAR / f'real_{tag}.pkl', 'rb'))
    return d['zeroth-dev'], d['zeroth-test']


def prod_feats(r, null):
    """운영 recheck.candidate_scores 와 같은 14개 값(캐시 행에서)."""
    m = r['meta']; la = r['llr_a']; ls = r['llr_s']; n = len(m)
    pos = np.array([x[0] for x in m])
    F = np.zeros((n, 14), np.float32)
    F[:, 0] = la / 10; F[:, 1] = ls / 10; F[:, 2] = [1.0 if x[3] else 0.0 for x in m]
    for k, x in enumerate(m):
        F[k, 3 + 'onc'.index(x[1][0])] = 1.0
        s = null.get((x[1], x[2]))
        if s: F[k, 6] = (ls[k] - s[0]) / s[1]; F[k, 7] = (la[k] - s[2]) / s[3]
    for p in set(pos.tolist()):
        idx = np.nonzero(pos == p)[0]
        for w, col in ((ls, 8), (la, 9)):
            v = w[idx]; F[idx, col] = (v - v.max()) / 10; F[idx, col + 2] = 1.0 / (1.0 + np.exp(-v).sum())
    F[:, 12] = r['T'] / 300; F[:, 13] = len(set(pos.tolist())) / 30
    return F


def load_params(path):
    d = json.loads(Path(path).read_text(encoding='utf-8'))
    null = {tuple(k.split('|', 1)): tuple(v) for k, v in d['null'].items()}
    return d, null


def prod_z(r, params, null):
    F = prod_feats(r, null); mu = np.array(params['mu']); sd = np.array(params['sd']); p = np.array(params['p'])
    return ((F - mu) / sd) @ p[:-1] + p[-1]


def outcome(r, z, tau):
    """→ (짚음 여부, 바뀐 글자를 짚음, 대신 소리까지 맞음)"""
    if r.get('snr', 99) < 25 or not len(z) or z.max() <= tau: return False, False, False
    k = int(z.argmax()); i, tk, a, _ = r['meta'][k]
    if not r['wrong'] or not r['wrong_tok']: return True, False, False
    wi, wa = r['wrong_tok']; syl = r['syl']
    loc = syl[i] >= 0 and syl[i] == syl[wi]
    return True, bool(loc), bool(loc and i == wi and a == wa)


def table(rows, zs, tau, by=('cond',)):
    acc = defaultdict(lambda: [0, 0, 0, 0, 0])  # 맞은 녹음 수, 거짓 표시, 틀린 녹음 수, 짚음(주), 아무거나
    for r, z in zip(rows, zs):
        key = tuple(r.get(b, '') for b in by); f, loc, _ = outcome(r, z, tau); a = acc[key]
        if not r['wrong']: a[0] += 1; a[1] += f
        elif r['wrong_tok']: a[2] += 1; a[3] += loc; a[4] += f
    return {k: {'fp': v[1] / max(v[0], 1), 'rec': v[3] / max(v[2], 1), 'any': v[4] / max(v[2], 1), 'n_ok': v[0], 'n_bad': v[2]} for k, v in sorted(acc.items())}


def boot_rec(rows, zs, tau, n=1000, seed=0):
    """문장 묶음 부트스트랩 95% 구간 (재현율, 거짓 표시율)"""
    by = defaultdict(list)
    for r, z in zip(rows, zs): by[r['target']].append(outcome(r, z, tau) + (r['wrong'], r['wrong_tok'] is not None))
    keys = list(by); rng = np.random.default_rng(seed); R, F = [], []
    for _ in range(n):
        s = [x for k in rng.choice(keys, len(keys)) for x in by[k]]
        bad = [x for x in s if x[3] and x[4]]; ok = [x for x in s if not x[3]]
        R.append(np.mean([x[1] for x in bad]) if bad else 0); F.append(np.mean([x[0] for x in ok]) if ok else 0)
    return np.percentile(R, [2.5, 97.5]), np.percentile(F, [2.5, 97.5])
