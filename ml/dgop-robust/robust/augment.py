"""Training augmentation, in its own module so the data-loading worker processes never import torch (on Windows each
process that imports torch's CUDA libraries commits gigabytes; ten of them ran the machine out of memory on 12-09).

What changes: rooms (synthetic reverberation), devices (random EQ, band limits), background noise (babble of other
Zeroth train speakers, coloured noise; SNR 5–30 dB) and speed perturbation (0.9–1.1, tempo and pitch together).
What never changes: the words, the labels, the articulation. ``clean_p`` of the utterances stay as they are.
"""
from __future__ import annotations

import numpy as np
from scipy import signal as ss

from . import data, perturb

SR = 16000


class Augment:
    """One utterance → one augmented utterance."""

    def __init__(self, tr: data.ZerothTrain, train_idx: list[int], clean_p: float):
        self.tr = tr
        self.idx = train_idx
        self.clean_p = clean_p

    def __call__(self, i: int, rng: np.random.Generator) -> np.ndarray:
        y = self.tr.wav(i)
        if rng.random() < self.clean_p:
            return y
        if rng.random() < 0.5:
            y = perturb.speed(y, float(rng.uniform(0.9, 1.1)))
        lvl = perturb.active_rms(y)
        if rng.random() < 0.3:
            y = perturb.reverb(y, perturb.rir(rng, float(rng.uniform(0.15, 0.9)), float(rng.uniform(-2, 12))))
        u = rng.random()
        if u < 0.4:
            y = perturb.random_eq(y, rng)
        elif u < 0.5:
            lo, hi = float(rng.uniform(200, 500)), float(rng.uniform(3000, 4000))
            y = ss.sosfilt(ss.butter(4, [lo, hi], btype="bandpass", fs=SR, output="sos"), y).astype(np.float32)
        if rng.random() < 0.6:
            v = rng.random()
            spk = self.tr.items[i]["spk"]
            if v < 0.7:
                talkers = []
                while len(talkers) < int(rng.integers(3, 7)):
                    j = self.idx[int(rng.integers(0, len(self.idx)))]
                    if self.tr.items[j]["spk"] != spk:
                        talkers.append(self.tr.wav(j))
                noise = perturb.babble(len(y), talkers, rng)
                if v >= 0.5:
                    noise = noise + 0.5 * perturb.colored_noise(len(y), rng, float(rng.uniform(0, 2)))
            else:
                noise = perturb.colored_noise(len(y), rng, float(rng.uniform(0, 2)))
            y = perturb.add_noise(y, noise, float(rng.uniform(5, 30)), lvl)
        peak = float(np.max(np.abs(y))) or 1.0
        y = y * min(1.0, 0.99 / peak)
        return perturb.to_pcm16(y)


_AUG: Augment | None = None


def init_worker(train_idx: list[int], clean_p: float) -> None:
    global _AUG
    _AUG = Augment(data.ZerothTrain(), train_idx, clean_p)  # each worker maps the cache itself


def work(args):
    pos, seed = args
    rng = np.random.default_rng(seed)
    return [_AUG(int(i), rng) for i in pos]
