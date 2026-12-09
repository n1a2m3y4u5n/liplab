"""CPU int8 (the service's path) vs the device the batch ran on: same read-back within float noise."""
from __future__ import annotations

import json

from . import audio, library, measure
from .engine import Models


def main(models: Models, n: int) -> dict:
    cpu = models if models.device == "cpu" else Models("cpu")
    cs = library.clips()
    pick = cs[:: max(1, len(cs) // n)][:n]
    worst = {"cer": 0.0, "llr": 0.0, "gop": 0.0, "minConf": 0.0, "lastConf": 0.0, "sylMs": 0}
    for c in pick:
        y = audio.load_cached(c.path)
        a, b = measure.measure(y, c.text, models), measure.measure(y, c.text, cpu)
        for k in ("cer", "llr", "gop", "minConf", "lastConf"):
            if k in a and k in b:
                worst[k] = max(worst[k], abs(a[k] - b[k]))
        if a.get("syl") and b.get("syl"):
            worst["sylMs"] = max(worst["sylMs"], max(abs(x - y) for p, q in zip(a["syl"], b["syl"]) for x, y in zip(p, q)))
    out = {"clips": len(pick), "device": models.device, "maxAbsDiff": worst}
    print(json.dumps(out, ensure_ascii=False))
    return out
