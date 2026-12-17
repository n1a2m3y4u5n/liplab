"""SCORER2: facebook/w2v-bert-2.0(MIT)을 Zeroth-Korean train(CC BY 4.0, 개발 화자 6명 제외)으로 자모 49개 CTC 이어 학습.
라벨은 지금 채점기와 같은 위치 표시 자모(liplab_scorer.jamo, 발음 규칙 적용, blank=0). lab PC 전용(main-desk 금지).
GTX 1080(8GB, fp32): 아래 층은 얼리고 위 N층 + 머리만 학습, 기울기 체크포인트.
사용: python train_w2vbert.py --data <dir: zeroth_train.i16/.json> --base <w2v-bert-2.0 폴더> --out <dir> [--steps 6000]
"""
from __future__ import annotations

import argparse, json, math, sys, time
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / 'apps/scorer/src'))
from liplab_scorer import jamo  # noqa: E402

SR = 16000
DEV_SEED = 20261209  # ml/dgop-robust/robust/segments.dev_speakers 와 같은 규칙


def dev_speakers(all_spk, k=6):
    rng = np.random.default_rng(DEV_SEED)
    s = sorted(set(all_spk))
    return sorted(str(x) for x in rng.choice(s, size=k, replace=False))


def load_items(d: Path):
    meta = json.loads((d / 'zeroth_train.json').read_text(encoding='utf-8'))['items']
    audio = np.memmap(d / 'zeroth_train.i16', dtype=np.int16, mode='r')
    dev = set(dev_speakers([it['spk'] for it in meta]))
    tr, dv = [], []
    for it in meta:
        toks = jamo.text_to_tokens(it['text']) if not jamo.unsupported_chars(it['text']) else []
        if not toks or it['n'] > SR * 16:
            continue
        x = dict(it, lab=[jamo.VOCAB[t] for t in toks])
        (dv if it['spk'] in dev else tr).append(x)
    return tr, dv, audio, sorted(dev)


def wav(audio, it):
    return np.asarray(audio[it['off']: it['off'] + it['n']], dtype=np.float32) / 32768.0


def batches(items, max_s, rng):
    idx = rng.permutation(len(items))
    # 길이가 비슷한 것끼리(100개 묶음 안에서 정렬)
    for c in range(0, len(idx), 400):
        chunk = sorted(idx[c:c + 400], key=lambda i: items[i]['n'])
        b, tot = [], 0
        for i in chunk:
            n = items[i]['n']
            if b and (len(b) + 1) * max(n, max(items[j]['n'] for j in b)) > max_s * SR:
                yield b; b = []
            b.append(i)
        if b:
            yield b


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True); ap.add_argument('--base', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--steps', type=int, default=6000); ap.add_argument('--train_layers', type=int, default=8)
    ap.add_argument('--max_s', type=float, default=40.0); ap.add_argument('--lr', type=float, default=5e-5)
    ap.add_argument('--head_lr', type=float, default=1e-3); ap.add_argument('--eval_every', type=int, default=500)
    ap.add_argument('--smoke', action='store_true')
    a = ap.parse_args()
    from transformers import AutoFeatureExtractor, Wav2Vec2BertForCTC
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    tr, dv, audio, devspk = load_items(Path(a.data))
    print(f'train {len(tr)} dev {len(dv)} dev_speakers {devspk}', flush=True)
    fe = AutoFeatureExtractor.from_pretrained(a.base)
    m = Wav2Vec2BertForCTC.from_pretrained(a.base, vocab_size=jamo.VOCAB_SIZE, pad_token_id=0, ctc_loss_reduction='mean',
                                           layerdrop=0.0, mask_time_prob=0.05, ctc_zero_infinity=True)
    for p in m.parameters():
        p.requires_grad = False
    layers = m.wav2vec2_bert.encoder.layers
    for l in layers[len(layers) - a.train_layers:]:
        for p in l.parameters():
            p.requires_grad = True
    for p in m.lm_head.parameters():
        p.requires_grad = True
    m.gradient_checkpointing_enable()
    m.config.use_cache = False
    dev = 'cuda'; m.to(dev).train()
    body = [p for l in layers[len(layers) - a.train_layers:] for p in l.parameters()]
    opt = torch.optim.AdamW([{'params': body, 'lr': a.lr}, {'params': list(m.lm_head.parameters()), 'lr': a.head_lr}], weight_decay=0.01)
    warm = 300
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1.0, (s + 1) / warm) * max(0.05, 1 - s / a.steps))
    ntrain = sum(p.numel() for p in m.parameters() if p.requires_grad)
    print(f'trainable {ntrain/1e6:.1f}M of {sum(p.numel() for p in m.parameters())/1e6:.1f}M', flush=True)

    def feats(ws):
        f = fe(ws, sampling_rate=SR, return_tensors='pt', padding=True, return_attention_mask=True)
        return f['input_features'].to(dev), f['attention_mask'].to(dev)

    def evaluate(n=150):
        m.eval(); errs = tot = 0
        with torch.no_grad():
            for it in dv[:n]:
                x, am = feats([wav(audio, it)])
                ids = m(input_features=x, attention_mask=am).logits[0].argmax(-1).tolist()
                hyp, prev = [], None
                for t in ids:
                    if t != prev and t != 0: hyp.append(t)
                    prev = t
                errs += _ed(hyp, it['lab']); tot += len(it['lab'])
        m.train(); return errs / max(tot, 1)

    rng = np.random.default_rng(0); step = 0; t0 = time.time(); run = 0.0
    print(f'step 0 dev PER {evaluate(30 if a.smoke else 150):.4f}', flush=True)
    while step < a.steps:
        for b in batches(tr, a.max_s, rng):
            ws = [wav(audio, tr[i]) for i in b]
            x, am = feats(ws)
            L = max(len(tr[i]['lab']) for i in b)
            lab = torch.full((len(b), L), -100, dtype=torch.long)
            for k, i in enumerate(b):
                lab[k, :len(tr[i]['lab'])] = torch.tensor(tr[i]['lab'])
            loss = m(input_features=x, attention_mask=am, labels=lab.to(dev)).loss
            opt.zero_grad(set_to_none=True); loss.backward()
            torch.nn.utils.clip_grad_norm_([p for p in m.parameters() if p.requires_grad], 1.0)
            opt.step(); sched.step(); step += 1; run = 0.98 * run + 0.02 * float(loss) if step > 1 else float(loss)
            if step % 50 == 0 or a.smoke:
                print(f'step {step} loss {run:.3f} {time.time()-t0:.0f}s mem {torch.cuda.max_memory_allocated()/2**30:.1f}G', flush=True)
            if a.smoke and step >= 5:
                return
            if step % a.eval_every == 0 or step >= a.steps:
                per = evaluate(); print(f'step {step} dev PER {per:.4f}', flush=True)
                ck = out / f'step{step}'; m.save_pretrained(ck); fe.save_pretrained(ck)
            if step >= a.steps:
                break


def _ed(a, b):
    d = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        p, d[0] = d[0], i
        for j in range(1, len(b) + 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] != b[j - 1]))
    return d[len(b)]


if __name__ == '__main__':
    main()
