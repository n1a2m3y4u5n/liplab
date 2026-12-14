"""Continue training the shipped aligner or scorer on Zeroth-Korean train with channel augmentation.

What changes: rooms (synthetic reverberation), devices (random EQ, band limits), background noise (babble of other
Zeroth train speakers, coloured noise; SNR 5–30 dB) and speed perturbation (0.9–1.1, tempo and pitch together).
What never changes: the words, the labels (the same jamo labels the models were trained on), the articulation.
A share of every batch stays clean so the clean-speech reference is kept. The CNN feature encoder stays frozen in
both models, so the aligner and scorer still share it bit for bit (apps/scorer's one-CNN-pass trick keeps working).

Held out of the augmentation on purpose, so the evaluation has families the model never saw: dynamic range
compression, WSOLA tempo and pitch changes, and the evaluation's babble talkers (Zeroth *test* speakers). The six
dev speakers (segments.dev_speakers) are never trained on.

Start point: the shipped int8 matrices dequantised to fp32 (re-quantising an untouched model gives back the same
int8 file, so 'base' and 'candidate' are compared in the product's own format).
"""
from __future__ import annotations

import json
import math
import shutil
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn

from liplab_scorer import jamo
from liplab_scorer import model as dmodel

from . import augment, confusion, data, paths, segments
from .engine import _dequantise

SR = 16000


class FakeQuantLinear(nn.Linear):
    """nn.Linear whose forward uses the weight exactly as ``liplab_scorer.model.Int8Linear`` will store it (symmetric
    per-output-channel int8, scale = max|w| / 127, recomputed from the current weight), with a straight-through
    gradient to the fp32 weight. Training then optimises the model the product will run: plain fine-tuning at a small
    learning rate moves most weights by less than half an int8 step, and the export rounds the change away (12-09:
    0.087% of the scorer's int8 values changed)."""

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        w = self.weight
        s = (w.detach().float().abs().amax(dim=1).clamp(min=1e-12) / 127.0)[:, None]
        wq = w + (torch.round(w.detach().float() / s).clamp(-127, 127) * s - w.detach()).to(w.dtype)
        return nn.functional.linear(x, wq, self.bias)


def fake_quantise(m: nn.Module, skip: tuple[str, ...] = ("lm_head",)) -> int:
    """Same targets as liplab_scorer.model.quantize_linears (every nn.Linear except lm_head)."""
    n = 0
    for parent, _name, child in list(dmodel._linear_targets(m, skip)):
        child.__class__ = FakeQuantLinear
        n += 1
    return n


def load_trainable(which: str, init: str) -> nn.Module:
    src = paths.MODEL_DIR / which if init == "base" else Path(init)
    if init == "base":
        m, _ = dmodel.load_int8_ctc(src, dmodel.PINNED_SHA256[which])
        _dequantise(m)
    else:
        from safetensors.torch import load_file
        from transformers import Wav2Vec2Config, Wav2Vec2ForCTC
        m = Wav2Vec2ForCTC(Wav2Vec2Config.from_pretrained(str(src)))
        m.load_state_dict(load_file(str(src / "model.safetensors")))
    for p in m.parameters():
        p.requires_grad_(True)
    m.freeze_feature_encoder()
    m.config.ctc_zero_infinity = True
    return m


def contrast_loss(model: nn.Module, logits: torch.Tensor, mask: torch.Tensor, lab: list[list[int]], k: int, margin: float, rng: np.random.Generator) -> torch.Tensor:
    """SPEAK3: log(1 + Σ_k exp(margin + NLL(y) − NLL(y_k))) per utterance, y_k = y with one scorable token swapped for a
    near sound (confusion.NEAR). Pushes the true label's CTC likelihood above its one-sound neighbours by ``margin`` nats,
    which is what the 'sound to listen again' signal reads (apps/scorer/scripts/robust/explore_llr.py)."""
    lp = torch.log_softmax(logits.float(), dim=-1).transpose(0, 1)  # (T, B, C)
    frames = model._get_feat_extract_output_lengths(mask.sum(1)).clamp(max=lp.shape[0]).cpu()
    rows, owner, alts = [], [], []
    for b, l in enumerate(lab):
        cand = [i for i, t in enumerate(l) if t in confusion.NEAR]
        if not cand:
            continue
        for i in rng.choice(cand, size=min(k, len(cand)), replace=False):
            s2 = list(l)
            s2[i] = int(rng.choice(confusion.NEAR[l[i]]))
            alts.append(s2)
            owner.append(b)
    if not alts:
        return logits.sum() * 0.0
    def nll(seqs: list[list[int]], who: list[int]) -> torch.Tensor:
        L = max(len(s) for s in seqs)
        tg = torch.zeros(len(seqs), L, dtype=torch.long)
        for r, s in enumerate(seqs):
            tg[r, : len(s)] = torch.tensor(s)
        w = torch.tensor(who)
        return torch.nn.functional.ctc_loss(lp[:, w.cuda(), :], tg.cuda(), frames[w], torch.tensor([len(s) for s in seqs]), blank=0, reduction="none", zero_infinity=True)
    pos_b = sorted(set(owner))
    pos = nll([lab[b] for b in pos_b], pos_b)
    neg = nll(alts, owner)
    pos_of = {b: i for i, b in enumerate(pos_b)}
    d = margin + pos[torch.tensor([pos_of[b] for b in owner]).cuda()] - neg  # margin + NLL(y) − NLL(y_k)
    # per-utterance log(1 + Σ exp(d_k)) via a padded logsumexp
    out = torch.zeros(len(pos_b), device=d.device).index_add(0, torch.tensor([pos_of[b] for b in owner]).cuda(), torch.exp(d.clamp(max=30.0)))
    return torch.log1p(out).mean()


def batches(lengths: np.ndarray, batch_seconds: float, rng: np.random.Generator) -> list[list[int]]:
    """Length-bucketed batches of about ``batch_seconds`` of audio, shuffled."""
    order = rng.permutation(len(lengths))
    out = []
    for k in range(0, len(order), 2000):  # sort within random chunks so batches are similar in length
        chunk = sorted(order[k : k + 2000], key=lambda i: lengths[i])
        cur, tot = [], 0.0
        for i in chunk:
            s = lengths[i] / SR
            if cur and (tot + s > batch_seconds or len(cur) >= 32):
                out.append(cur)
                cur, tot = [], 0.0
            cur.append(int(i))
            tot += s
        if cur:
            out.append(cur)
    rng.shuffle(out)
    return out


def main(a) -> None:
    torch.manual_seed(a.seed)
    tr = data.ZerothTrain()
    devs = set(segments.dev_speakers([it["spk"] for it in tr.items]))
    train_idx = [i for i, it in enumerate(tr.items) if it["spk"] not in devs]
    labels = {i: [jamo.VOCAB[t] for t in jamo.text_to_tokens(tr.items[i]["text"])] for i in train_idx}
    train_idx = [i for i in train_idx if labels[i] and all(0 <= x < 49 for x in labels[i])]
    lengths = np.array([tr.items[i]["n"] for i in train_idx])
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    log = open(out / "train.log", "a", encoding="utf-8")

    def say(msg: str) -> None:
        line = f"{time.strftime('%H:%M:%S')} {msg}"
        print(line, flush=True)
        log.write(line + "\n")
        log.flush()

    model = load_trainable(a.which, a.init)
    if a.qat:
        say(f"int8-aware training: {fake_quantise(model)} linear layers see their int8 weights")
    model = model.cuda()
    model.gradient_checkpointing_enable()
    model.train()
    params = [p for p in model.parameters() if p.requires_grad]
    say(f"{a.which}: {len(train_idx)} utterances ({lengths.sum() / SR / 3600:.1f} h), dev speakers held out {sorted(devs)}, trainable {sum(p.numel() for p in params) / 1e6:.1f}M")
    opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.0, betas=(0.9, 0.98), eps=1e-8)
    rng = np.random.default_rng(a.seed)
    n_epochs = math.ceil(a.epochs)
    plan = []
    for ep in range(n_epochs):
        bs = batches(lengths, a.batch_seconds, rng)
        if ep + 1 > a.epochs:
            bs = bs[: int(len(bs) * (a.epochs - ep))]
        plan += [(ep, b) for b in bs]
    total = a.max_steps or len(plan)
    plan = plan[:total]
    warm = min(300, total // 10)
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: (s + 1) / warm if s < warm else max(0.0, (total - s) / max(1, total - warm)))

    from concurrent.futures import ProcessPoolExecutor
    pool = ProcessPoolExecutor(max_workers=a.workers, initializer=augment.init_worker, initargs=(train_idx, a.clean_p))
    look = 6
    futs = {}

    def submit(k: int) -> None:
        if k < len(plan) and k not in futs:
            pos = [train_idx[j] for j in plan[k][1]]
            futs[k] = pool.submit(augment.work, (pos, int(a.seed * 1_000_003 + k)))

    start = 0
    ck = out / "resume.pt"
    if ck.exists():  # the plan and every batch's augmentation seed depend only on the seed, so a resumed run is the same run
        st = torch.load(ck, map_location="cpu", weights_only=False)
        model.load_state_dict(st["model"])
        opt.load_state_dict(st["opt"])
        sched.load_state_dict(st["sched"])
        start = st["step"]
        say(f"resumed at step {start}")
    np.random.seed((a.seed + start) % 2**32)  # transformers draws the SpecAugment time masks from numpy's global RNG
    for k in range(start, start + look):
        submit(k)
    t0 = time.perf_counter()
    ema = None
    seen_s = 0.0
    for step in range(start, len(plan)):
        submit(step + look)
        waves = futs.pop(step).result()
        ep, b = plan[step]
        lab = [labels[train_idx[j]] for j in b]
        maxlen = max(len(w) for w in waves)
        x = torch.zeros(len(waves), maxlen)
        mask = torch.zeros(len(waves), maxlen, dtype=torch.long)
        for r, w in enumerate(waves):
            w = (w - w.mean()) / np.sqrt(w.var() + 1e-7)
            x[r, : len(w)] = torch.from_numpy(w)
            mask[r, : len(w)] = 1
        L = max(len(l) for l in lab)
        y = torch.full((len(lab), L), -100, dtype=torch.long)
        for r, l in enumerate(lab):
            y[r, : len(l)] = torch.tensor(l)
        with torch.autocast("cuda", dtype=torch.bfloat16):
            out_m = model(x.cuda(non_blocking=True), attention_mask=mask.cuda(non_blocking=True), labels=y.cuda(non_blocking=True))
            loss = out_m.loss
        clv = 0.0
        if a.contrast > 0:
            cl = contrast_loss(model, out_m.logits, mask, lab, a.contrast_k, a.contrast_margin, np.random.default_rng(int(a.seed * 7_919 + step)))
            loss = loss + a.contrast * cl
            clv = float(cl.detach())
        opt.zero_grad(set_to_none=True)
        loss.backward()
        gn = torch.nn.utils.clip_grad_norm_(params, 1.0)
        opt.step()
        sched.step()
        lv = float(loss.detach())
        ema = lv if ema is None else 0.98 * ema + 0.02 * lv
        seen_s += sum(len(w) for w in waves) / SR
        if step % 50 == 0 or step == len(plan) - 1:
            el = time.perf_counter() - t0
            say(f"step {step + 1}/{len(plan)} ep {ep} loss {lv:.4f} contrast {clv:.3f} ema {ema:.4f} gn {float(gn):.2f} lr {sched.get_last_lr()[0]:.2e} {seen_s / max(el, 1):.0f}x realtime, {el / 60:.1f} min, eta {(len(plan) - step - 1) * el / (step + 1 - start) / 60:.0f} min")
        if not math.isfinite(lv):
            say("non-finite loss: stopping")
            break
        if (step + 1) % 500 == 0 and step + 1 < len(plan):
            torch.save({"model": model.state_dict(), "opt": opt.state_dict(), "sched": sched.state_dict(), "step": step + 1}, out / "resume.tmp")
            (out / "resume.tmp").replace(ck)
        if a.save_every and (step + 1) % a.save_every == 0 and step + 1 < len(plan):
            save(model, out / f"step{step + 1}", a.which)
        if step + 1 == len(plan):
            save(model, out / "final", a.which)
            ck.unlink(missing_ok=True)
    pool.shutdown(cancel_futures=True)
    say("done")


def save(model: nn.Module, d: Path, which: str) -> None:
    from safetensors.torch import save_file
    d.mkdir(parents=True, exist_ok=True)
    sd = {k: v.detach().float().cpu().contiguous() for k, v in model.state_dict().items()}
    save_file(sd, str(d / "model.safetensors"))
    model.config.save_pretrained(str(d))
    for f in ("vocab.json", "added_tokens.json", "processor_config.json", "tokenizer_config.json"):
        shutil.copy(paths.MODEL_DIR / which / f, d / f)


def export(ckpt: str, out: str) -> None:
    """fp32 checkpoint → ``model.int8.safetensors`` in apps/scorer's format (liplab_scorer.model.export_int8)."""
    from safetensors.torch import load_file
    from transformers import Wav2Vec2Config, Wav2Vec2ForCTC
    src, dst = Path(ckpt), Path(out)
    cfg = Wav2Vec2Config.from_pretrained(str(src))
    cfg.ctc_zero_infinity = False
    m = Wav2Vec2ForCTC(cfg)
    m.load_state_dict(load_file(str(src / "model.safetensors")))
    m.eval()
    p = dmodel.export_int8(m, dst)
    for f in ("vocab.json", "added_tokens.json", "processor_config.json", "tokenizer_config.json"):
        shutil.copy(src / f, dst / f)
    import hashlib
    print(json.dumps({"out": str(p), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}))
