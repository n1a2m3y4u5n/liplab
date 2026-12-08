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


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    log = logging.getLogger("liplab.scorer")
    cfg = Config.from_env()
    table = calibration.load_table(cfg.calibration) if cfg.calibration else calibration.PLACEHOLDER  # bad file → no start
    health: dict = {"status": "loading", "version": __version__, "calibration": table.version}
    server = ScorerServer(cfg.port, cfg.token, None, health, cfg.request_timeout_s)
    threading.Thread(target=server.serve_forever, name="http", daemon=True).start()
    log.info("listening on 127.0.0.1:%d (loading models from LIPLAB_DGOP_DIR)", cfg.port)

    from .model import Engine  # torch import after the port is bound, so /health answers while loading

    engine = Engine(cfg.model_dir / "aligner", cfg.model_dir / "scorer", threads=cfg.threads)
    t0 = time.perf_counter()
    engine.log_probs(np.zeros(16000, dtype=np.float32))  # warm-up: first forward allocates
    warm = round(time.perf_counter() - t0, 2)
    info = engine.info
    health.update({
        "status": "ok",
        "models": {"aligner": info.aligner_sha256[:8], "scorer": info.scorer_sha256[:8], "sharedEncoder": info.shared_encoder},
        "loadSeconds": info.load_seconds,
        "warmupSeconds": warm,
        "threads": info.threads,
        "rssMb": rss_mb(),
    })
    server.pool = Pool(engine, workers=cfg.workers, queue=cfg.queue, lead_trim=cfg.lead_trim, table=table)
    log.info("ready: load %.2fs, warm-up %.2fs, threads %d, workers %d, rss %s MB", info.load_seconds, warm, info.threads,
             server.pool.workers, health["rssMb"])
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
