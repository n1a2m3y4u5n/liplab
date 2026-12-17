"""python -m liplab_scorer  (or apps/scorer/run.py): load both models once, warm up, serve on 127.0.0.1."""
from __future__ import annotations

import logging
import sys
import threading
import time

import numpy as np

from . import __version__, calibration
from .server import Config, ScorerServer
from .service import Pool


def rss_mb() -> float | None:
    """Resident memory of this process (Windows working set / Linux ru_maxrss peak)."""
    try:
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            class PMC(ctypes.Structure):
                _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD), ("PeakWorkingSetSize", ctypes.c_size_t),
                            ("WorkingSetSize", ctypes.c_size_t), ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                            ("QuotaPagedPoolUsage", ctypes.c_size_t), ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                            ("QuotaNonPagedPoolUsage", ctypes.c_size_t), ("PagefileUsage", ctypes.c_size_t),
                            ("PeakPagefileUsage", ctypes.c_size_t)]

            pmc = PMC()
            pmc.cb = ctypes.sizeof(PMC)
            k32 = ctypes.WinDLL("kernel32")
            psapi = ctypes.WinDLL("psapi")
            k32.GetCurrentProcess.restype = wintypes.HANDLE
            psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(PMC), wintypes.DWORD]
            if psapi.GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(pmc), pmc.cb):
                return round(pmc.WorkingSetSize / 2**20, 1)
            return None
        import resource

        return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)
    except Exception:  # noqa: BLE001
        return None


def warm_up(engine, table, workers: int) -> None:  # noqa: ANN001
    """Run the whole scoring path on synthetic speech-like noise at a few lengths, as many times as there are workers.
    Results are thrown away; only the side effects (allocations, thread pools, kernel selection) matter."""
    from . import jamo, scoring, signal

    rng = np.random.default_rng(0)
    tokens = jamo.text_to_tokens("안녕하세요")
    for seconds in (1.0, 3.0, 6.0) * max(1, min(2, workers)):
        n = int(seconds * signal.SR)
        t = np.arange(n) / signal.SR
        envelope = 0.5 + 0.5 * np.sin(2 * np.pi * 3.5 * t)  # syllable-rate wobble
        y = (rng.standard_normal(n) * envelope * 0.1).astype(np.float32)
        a_lp, s_lp = engine.log_probs(signal.normalize(y))
        try:
            scoring.score_log_probs(tokens, a_lp, s_lp, 0.0, set(), scoring.DEFAULT, table)
        except Exception:  # noqa: BLE001 - noise may not align; the code path ran, that is the point
            pass


def warm_extra(extra) -> None:
    """세 번째 모델 첫 호출 비용(할당·양자화 커널)을 시작 때 치른다."""
    import numpy as np

    for sec in (1.0, 3.0):
        extra.log_probs(np.random.default_rng(0).standard_normal(int(16000 * sec)).astype(np.float32) * 0.1)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    log = logging.getLogger("liplab.scorer")
    cfg = Config.from_env()
    table = calibration.load_table(cfg.calibration) if cfg.calibration else calibration.PLACEHOLDER  # bad file → no start
    health: dict = {"status": "loading", "version": __version__, "calibration": table.version}
    server = ScorerServer(cfg.port, cfg.token, None, health, cfg.request_timeout_s, cfg.bind)
    threading.Thread(target=server.serve_forever, name="http", daemon=True).start()
    log.info("listening on %s:%d (loading models from LIPLAB_DGOP_DIR)", cfg.bind, cfg.port)

    from .model import Engine  # torch import after the port is bound, so /health answers while loading

    engine = Engine(cfg.model_dir / "aligner", cfg.model_dir / "scorer", threads=cfg.threads)
    t0 = time.perf_counter()
    health["status"] = "warming"  # /health says so; requests still get "loading" until the pool exists
    warm_up(engine, table, cfg.workers)  # first real request must not pay for allocations and first-use code paths
    warm = round(time.perf_counter() - t0, 2)
    info = engine.info
    health.update({
        "status": "ok",
        "models": {"aligner": info.aligner_sha256[:8], "scorer": info.scorer_sha256[:8], "sharedEncoder": info.shared_encoder},
        "loadSeconds": info.load_seconds,
        "warmupSeconds": warm,
        "threads": info.threads,
        "device": info.device,
        "rssMb": rss_mb(),
    })
    from . import recheck

    rp = recheck.load_params() if recheck.enabled() else None
    extra = None
    if rp is not None and rp.refs is not None and rp.refs.v2 is not None:
        from . import w2vbert  # SCORER3: 세 번째 모델(없거나 검증 실패면 recheck v1)

        extra = w2vbert.load(cfg.model_dir / "w2vbert", engine.device)
        if extra is not None:
            warm_extra(extra)
    health["recheck"] = (rp.version if extra is not None else rp.version.replace("+v2", "")) if rp else "off"
    if extra is not None:
        health["models"]["w2vbert"] = extra.sha256[:8]
        health["rssMb"] = rss_mb()
    server.pool = Pool(engine, workers=cfg.workers, queue=cfg.queue, lead_trim=cfg.lead_trim, table=table, recheck_params=rp, extra=extra)
    log.info("ready: load %.2fs, warm-up %.2fs, device %s, threads %d, workers %d, rss %s MB", info.load_seconds, warm,
             info.device, info.threads, server.pool.workers, health["rssMb"])
    try:
        while True:
            time.sleep(1)  # interruptible by Ctrl+C on Windows, unlike Event.wait()
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
        server.pool.close()


if __name__ == "__main__":
    main()
