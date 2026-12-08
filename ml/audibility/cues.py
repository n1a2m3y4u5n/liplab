"""Per-phoneme spectral cue regions (the 'which bands carry this sound' half of the baseline). Public numbers only.

Each Korean phoneme (position-tagged like the D-GOP vocab: ``o:`` initial, ``n:`` vowel, ``c:`` final) is a short list
of cue components ``(centre Hz, spread in octaves, weight, level dB)``:

- centre/spread: where the cue lives. Vowels: F1/F2 from published Korean adult vowel formants (Yang 1996, J. Phonetics
  24; male–female mean, rounded to the nearest 10–50 Hz — only the band matters). Consonants: textbook acoustic
  phonetics (Stevens 1998; Kent & Read 2002) and Korean laryngeal-contrast studies (Cho, Jun & Ladefoged 2002, J.
  Phonetics 30: lenis/aspirated/tense differ in VOT, aspiration noise and F0 at vowel onset): bursts (labial ~1 kHz
  diffuse, velar ~2 kHz compact, alveolar ~4 kHz), F2 transitions (labial 1.1, alveolar 1.7, velar 2.1, palatal
  2.2 kHz), aspiration noise (~2 kHz, broad), sibilant frication (ㅅ/ㅆ ~5.5 kHz, ㅈ/ㅊ/ㅉ ~3.5 kHz), nasal murmur
  (~250 Hz), F0 / voicing onset (~250 Hz).
- weight: the component's share of the phoneme's cues (sums to 1 per phoneme).
- level: dB relative to the SII standard speech spectrum in that band (normal effort, H-units E − X). Vowel F1 peaks
  sit above the long-term spectrum (+5), sibilant frication above it at high frequencies (ㅅ +4, ㅆ +7, as on the
  counselling 'speech banana' where ㅅ sits near 25–30 dB HL at 4–8 kHz), bursts and aspiration well below (−6 … −14),
  nasal murmur and transitions a little below (−3 … −4).

These are coarse, reviewable numbers, not measurements; the machine-listener experiment is the independent check.
Everything below is exported verbatim to apps/web/src/data/audibility.json and recomputed there.
"""
from __future__ import annotations

import numpy as np

from sii import FREQS, IMPORTANCE

Comp = tuple[float, float, float, float]  # (fc Hz, sd octaves, weight, level dB re LTASS)

# shared pieces
F0 = (250.0, 0.6)          # F0 / low harmonics at voicing onset
ASP = (2000.0, 0.9)        # aspiration noise
BURST = {"lab": (1000.0, 1.0), "alv": (4000.0, 0.6), "vel": (2000.0, 0.4), "pal": (3500.0, 0.6)}
TRANS = {"lab": (1100.0, 0.5), "alv": (1700.0, 0.5), "vel": (2100.0, 0.5), "pal": (2200.0, 0.5)}


def _stop(place: str, kind: str) -> list[Comp]:
    b, t = BURST[place], TRANS[place]
    if kind == "lenis":  # short VOT, low F0 onset, weak burst
        return [(*b, 0.25, -12.0), (*t, 0.30, -3.0), (*F0, 0.30, 0.0), (*ASP, 0.15, -14.0)]
    if kind == "asp":  # long VOT: aspiration noise, high F0 onset
        return [(*b, 0.20, -8.0), (*t, 0.15, -3.0), (*F0, 0.20, 0.0), (*ASP, 0.45, -6.0)]
    # tense: short VOT, strong burst, high F0 and tense voice at onset
    return [(*b, 0.30, -6.0), (*t, 0.25, -3.0), (*F0, 0.45, 2.0)]


def _vowel(f1: float, f2: float, f2_level: float = 0.0) -> list[Comp]:
    return [(f1, 0.35, 0.55, 5.0), (f2, 0.35, 0.45, f2_level)]


def _coda_stop(place: str) -> list[Comp]:  # unreleased: only the vowel's formant transitions and an abrupt offset
    return [(*TRANS[place], 0.55, -3.0), (500.0, 0.6, 0.45, 0.0)]


def _nasal(place: str, coda: bool) -> list[Comp]:
    return [(250.0, 0.5, 0.50 if coda else 0.45, -2.0 if coda else -4.0), (*TRANS[place], 0.50 if coda else 0.55, -4.0)]


CUES: dict[str, list[Comp]] = {
    # initial consonants (the silent initial ㅇ carries no cue)
    "o:ㄱ": _stop("vel", "lenis"), "o:ㅋ": _stop("vel", "asp"), "o:ㄲ": _stop("vel", "tense"),
    "o:ㄷ": _stop("alv", "lenis"), "o:ㅌ": _stop("alv", "asp"), "o:ㄸ": _stop("alv", "tense"),
    "o:ㅂ": _stop("lab", "lenis"), "o:ㅍ": _stop("lab", "asp"), "o:ㅃ": _stop("lab", "tense"),
    "o:ㅈ": [(3500.0, 0.45, 0.35, -4.0), (*BURST["pal"], 0.10, -8.0), (*TRANS["pal"], 0.25, -3.0), (*F0, 0.30, 0.0)],
    "o:ㅊ": [(3500.0, 0.50, 0.45, 1.0), (*ASP, 0.20, -6.0), (*TRANS["pal"], 0.15, -3.0), (*F0, 0.20, 0.0)],
    "o:ㅉ": [(3500.0, 0.45, 0.30, -2.0), (*BURST["pal"], 0.15, -4.0), (*TRANS["pal"], 0.15, -3.0), (*F0, 0.40, 2.0)],
    "o:ㅅ": [(5500.0, 0.45, 0.70, 4.0), (*TRANS["alv"], 0.15, -4.0), (*F0, 0.15, 0.0)],
    "o:ㅆ": [(5500.0, 0.45, 0.60, 7.0), (*TRANS["alv"], 0.10, -4.0), (*F0, 0.30, 2.0)],
    "o:ㅎ": [(1800.0, 0.80, 0.75, -8.0), (*F0, 0.25, -2.0)],
    "o:ㅁ": _nasal("lab", False), "o:ㄴ": _nasal("alv", False),
    "o:ㄹ": [(1800.0, 0.6, 0.45, -4.0), (350.0, 0.6, 0.35, -3.0), (1000.0, 0.6, 0.20, -6.0)],
    # vowels (monophthongs; ㅐ/ㅔ merged in present-day Seoul Korean)
    "n:ㅏ": _vowel(850, 1450), "n:ㅐ": _vowel(520, 2050, -2.0), "n:ㅔ": _vowel(520, 2050, -2.0),
    "n:ㅓ": _vowel(620, 1050), "n:ㅗ": _vowel(410, 800), "n:ㅜ": _vowel(370, 1000),
    "n:ㅡ": _vowel(380, 1550), "n:ㅣ": _vowel(310, 2500, -2.0),
    # finals (the seven representative codas)
    "c:ㄱ": _coda_stop("vel"), "c:ㄷ": _coda_stop("alv"), "c:ㅂ": _coda_stop("lab"),
    "c:ㅁ": _nasal("lab", True), "c:ㄴ": _nasal("alv", True), "c:ㅇ": _nasal("vel", True),
    "c:ㄹ": [(350.0, 0.4, 0.35, -2.0), (1100.0, 0.5, 0.30, -4.0), (2700.0, 0.5, 0.35, -6.0)],
}

# diphthongs and rare vowels → the monophthong that carries most of their steady part
VOWEL_ALIAS = {"ㅑ": "ㅏ", "ㅘ": "ㅏ", "ㅒ": "ㅐ", "ㅙ": "ㅐ", "ㅕ": "ㅓ", "ㅝ": "ㅓ", "ㅖ": "ㅔ", "ㅚ": "ㅔ", "ㅞ": "ㅔ",
               "ㅛ": "ㅗ", "ㅠ": "ㅜ", "ㅟ": "ㅣ", "ㅢ": "ㅡ"}


def key_of(token: str) -> str | None:
    """D-GOP token ('o:ㅅ', 'n:ㅑ', 'c:ㄴ') → cue key, or None (blank, delimiter, unknown)."""
    if len(token) < 3 or token[1] != ":":
        return None
    if token[0] == "n":
        token = "n:" + VOWEL_ALIAS.get(token[2], token[2])
    return token if token in CUES else None


def band_profile(comps: list[Comp]) -> tuple[np.ndarray, np.ndarray]:
    """(cue weight per band c_i, Σ c_i = 1; level per band L_i in dB re LTASS).

    Each component spreads over the bands as a Gaussian in log-frequency, times the SII band importance, normalised
    to its weight. The level in a band is the weight-averaged level of the components there."""
    x = np.log2(FREQS)
    c = np.zeros(len(FREQS))
    lw = np.zeros(len(FREQS))
    for fc, sd, w, lev in comps:
        g = np.exp(-0.5 * ((x - np.log2(fc)) / sd) ** 2) * IMPORTANCE
        g = w * g / g.sum()
        c += g
        lw += g * lev
    level = np.where(c > 0, lw / np.maximum(c, 1e-12), 0.0)
    return c / c.sum(), level


PROFILES = {k: band_profile(v) for k, v in CUES.items()}


def centroid_hz(key: str) -> float:
    """Cue-weighted centre frequency (geometric), for 'high/mid/low sound' wording."""
    c, _ = PROFILES[key]
    return float(2 ** np.sum(c * np.log2(FREQS)))
