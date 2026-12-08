"""Hearing-loss simulation for a machine listener (torch, batched over listening conditions, GPU if present).

One clean clip (16 kHz) → B degraded versions, one per (audiogram, presentation level). Steps, per STFT frame
(32 ms Hann, 8 ms hop):

1. **Calibrate.** Scale so the clip's active-speech level (frames within 35 dB of the loudest) is the condition's
   presentation level in dB SPL (SII efforts: 62.35 / 68.34 / 74.85 / 82.30).
2. **Spectral smearing** (Baer & Moore 1993, simplified). Impaired auditory filters are broader by a factor
   b(T) = 1 + 2·clamp((T − 20)/40, 0, 1) (×1 up to 20 dB HL, ×3 from 60 dB HL; Moore 2007 ch. 3 reports roughly
   ×2 at 40–50 dB HL and ×3–4 above 60). Each frame's power spectrum is spread with roex(p) weights of equivalent
   bandwidth ERB(f)·√(b² − 1) (so normal filters ∘ smear ≈ broadened filters), energy-preserving; phase is kept.
3. **Loudness recruitment** (Moore & Glasberg 1993 style envelope expansion). In each 1/3-octave band the frame level
   L (dB SPL) maps to L' = N₀ + (L − N_T)·(UCL − N₀)/(UCL − N_T), where N_T = X_i + T_i + 10·log10(BW_i) is the
   impaired listener's internal-noise band level (SII), N₀ the same with T = 0, UCL = 100 dB SPL (complete
   recruitment there). Sounds at the impaired threshold land on the normal threshold; anything below it falls under.
4. **Threshold noise.** Add steady noise at the normal internal-noise level N₀ per band (SII X_i), so what fell below
   threshold is really gone for the recogniser (it normalises its input; an attenuated band would otherwise come back).

So a flat loss is not just a volume change: it removes what is below threshold and compresses what is left into a
narrower range, which is what the SII's audibility term models. Seeds are fixed (noise generator per call).
"""
from __future__ import annotations

import math

import numpy as np
import torch

import sii

SR = 16000
N_FFT = 512
HOP = 128
UCL_DB = 100.0
ACTIVE_RANGE_DB = 35.0


def erb(f: np.ndarray) -> np.ndarray:
    return 24.7 * (4.37 * f / 1000.0 + 1.0)


def broadening(t_hl: np.ndarray) -> np.ndarray:
    return 1.0 + 2.0 * np.clip((t_hl - 20.0) / 40.0, 0.0, 1.0)


class Simulator:
    def __init__(self, device: str = "cuda" if torch.cuda.is_available() else "cpu"):
        self.device = device
        self.freqs = np.arange(N_FFT // 2 + 1) * SR / N_FFT
        self.window = torch.hann_window(N_FFT, device=device)
        lo, hi = sii.FREQS * 2 ** (-1 / 6), sii.FREQS * 2 ** (1 / 6)
        band = np.full(len(self.freqs), -1)
        for i in range(len(sii.FREQS)):
            band[(self.freqs >= lo[i]) & (self.freqs < hi[i])] = i
        band[(self.freqs > 0) & (self.freqs < lo[0])] = 0  # below 141 Hz: treat as the 160 Hz band
        band[self.freqs >= hi[-1]] = len(sii.FREQS) - 1
        self.band_np = band
        self.band = torch.tensor(np.maximum(band, 0), device=device)
        self.in_band = torch.tensor(band >= 0, device=device)
        nb = len(sii.FREQS)
        onehot = np.zeros((len(self.freqs), nb), dtype=np.float32)
        onehot[np.arange(len(self.freqs))[band >= 0], band[band >= 0]] = 1.0
        self.onehot = torch.tensor(onehot, device=device)  # (K, nb)
        self.bins_per_band = torch.tensor(np.maximum(onehot.sum(0), 1.0), device=device)

    # ── per-condition tables ────────────────────────────────────────────────────────────
    def smear_matrix(self, t_bins: np.ndarray) -> np.ndarray:
        """(K, K) energy-preserving spread: column j spreads bin j's power with a roex of ERB·√(b²−1) at f_j."""
        f = self.freqs
        K = len(f)
        b = broadening(t_bins)
        M = np.eye(K, dtype=np.float64)
        for j in range(1, K):
            if b[j] <= 1.0001:
                continue
            w_erb = erb(f[j]) * math.sqrt(b[j] ** 2 - 1.0)
            p = 4.0 * f[j] / w_erb
            g = np.abs(f - f[j]) / f[j]
            col = (1.0 + p * g) * np.exp(-p * g)
            col[0] = 0.0
            M[:, j] = col / col.sum()
        return M

    def tables(self, audiograms: list[np.ndarray]) -> dict[str, torch.Tensor]:
        """audiograms at sii.AUDIOGRAM_FREQS → smear matrices, impaired/normal band noise levels."""
        mats, nt = [], []
        for th in audiograms:
            pts = list(zip(map(float, sii.AUDIOGRAM_FREQS), map(float, th)))
            t_band = sii.band_thresholds(pts)
            f = np.maximum(self.freqs, 1.0)
            t_bins = np.interp(np.log2(f), np.log2([p[0] for p in pts]), [p[1] for p in pts])
            mats.append(self.smear_matrix(t_bins))
            nt.append(sii.INTERNAL_NOISE + t_band + 10 * np.log10(sii.BANDWIDTH))
        n0 = sii.INTERNAL_NOISE + 10 * np.log10(sii.BANDWIDTH)
        return {
            "M": torch.tensor(np.stack(mats), dtype=torch.float32, device=self.device),  # (A, K, K)
            "NT": torch.tensor(np.stack(nt), dtype=torch.float32, device=self.device),  # (A, nb)
            "N0": torch.tensor(n0, dtype=torch.float32, device=self.device),  # (nb,)
        }

    # ── the simulation ──────────────────────────────────────────────────────────────────
    @torch.no_grad()
    def run(self, y: np.ndarray, tabs: dict[str, torch.Tensor], conds: list[tuple[int, float]], seed: int) -> torch.Tensor:
        """y: clean 16 kHz clip. conds: [(audiogram index into tabs, presentation level dB SPL)] → (B, N) waves."""
        x = torch.tensor(y, dtype=torch.float32, device=self.device)
        X = torch.stft(x, N_FFT, HOP, window=self.window, return_complex=True)  # (K, F)
        P = X.real ** 2 + X.imag ** 2
        frame = P.sum(0)
        fdb = 10 * torch.log10(frame + 1e-20)
        active = fdb > fdb.max() - ACTIVE_RANGE_DB
        p_ref = frame[active].mean()
        phase = X / torch.clamp(X.abs(), min=1e-12)

        a_idx = torch.tensor([c[0] for c in conds], device=self.device)
        lev = torch.tensor([c[1] for c in conds], dtype=torch.float32, device=self.device)
        C = (lev - 10 * torch.log10(p_ref))[:, None, None]  # dB SPL = 10·log10(power) + C
        M = tabs["M"][a_idx]  # (B, K, K)
        Ps = torch.einsum("bkj,jf->bkf", M, P)  # smeared power, (B, K, F)
        band_pow = torch.einsum("bkf,kn->bnf", Ps, self.onehot)  # (B, nb, F)
        L = 10 * torch.log10(band_pow + 1e-20) + C  # band level dB SPL
        NT = tabs["NT"][a_idx][:, :, None]
        N0 = tabs["N0"][None, :, None]
        k = (UCL_DB - N0) / torch.clamp(UCL_DB - NT, min=5.0)
        Lp = N0 + (L - NT) * k
        gain_db = Lp - L  # (B, nb, F)
        g_bins = torch.einsum("bnf,kn->bkf", gain_db, self.onehot)
        mag = torch.sqrt(Ps) * torch.pow(10.0, g_bins / 20.0)
        # threshold noise at the normal internal-noise band level: seeded white noise → STFT → per-bin gain, so the
        # noise is a consistent STFT (its level survives the overlap-add). E|STFT(white)|² = Σ window² per bin.
        g = torch.Generator(device=self.device).manual_seed(seed)
        white = torch.randn((len(conds), len(y)), generator=g, device=self.device)
        Wn = torch.stft(white, N_FFT, HOP, window=self.window, return_complex=True)  # (B, K, F)
        n_pow_bin = torch.einsum("n,kn->k", torch.pow(10.0, tabs["N0"] / 10.0) / self.bins_per_band, self.onehot)
        target = n_pow_bin[None, :, None] * torch.pow(10.0, -C / 10.0)  # per-bin power in this clip's units
        noise = Wn * torch.sqrt(target / float((self.window ** 2).sum()))
        Y = mag * phase[None] + noise
        out = torch.istft(Y, N_FFT, HOP, window=self.window, length=len(y))
        return out  # (B, N)
