"""python -m liplab_recognizer (or apps/recognizer/run.py): bind the port, load the model on the GPU, warm up, serve."""
from __future__ import annotations

import logging
import subprocess
import threading
import time

import numpy as np

from . import __version__
from .server import Config, RecognizerServer
from .service import Pool


def vram_mb() -> int | None:
    try:
        out = subprocess.check_output(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"], text=True, timeout=5)
        return int(out.strip().splitlines()[0])
    except Exception:  # noqa: BLE001
        return None


def warm_up(engine, passes: int = 3) -> None:  # noqa: ANN001
    """Run the model on synthetic speech-like noise at a few lengths so the first real request pays for nothing."""
    rng = np.random.default_rng(0)
    for seconds in (1.0, 2.5, 5.0) * passes:
        n = int(seconds * 16000)
        t = np.arange(n) / 16000
        y = (rng.standard_normal(n) * (0.5 + 0.5 * np.sin(2 * np.pi * 3.5 * t)) * 0.1).astype(np.float32)
        try:
            engine.transcribe(y, None)
            engine.transcribe(y, "안녕하세요")
        except Exception:  # noqa: BLE001 - noise may give nothing; the code path ran, which is the point
            pass


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    log = logging.getLogger("liplab.recognizer")
    cfg = Config.from_env()
    health: dict = {"status": "loading", "version": __version__, "engine": cfg.model}
    server = RecognizerServer(cfg.port, cfg.token, None, health, cfg.request_timeout_s, cfg.bind)
    threading.Thread(target=server.serve_forever, name="http", daemon=True).start()
    log.info("listening on %s:%d (loading %s %s)", cfg.bind, cfg.port, cfg.model, cfg.compute)

    from .engine import FasterWhisperEngine  # CUDA/CTranslate2 import after the port is bound, so /health answers while loading

    t0 = time.perf_counter()
    engine = FasterWhisperEngine(cfg.model, cfg.compute, cfg.models_dir)
    load_s = round(time.perf_counter() - t0, 1)
    health["status"] = "warming"
    warm_up(engine)
    health.update({"status": "ok", "loadSeconds": load_s, "compute": cfg.compute, "vramMb": vram_mb()})
    server.pool = Pool(engine, workers=cfg.workers, queue=cfg.queue)
    log.info("ready: load %.1fs, vram %s MB, workers %d", load_s, health["vramMb"], server.pool.workers)
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
        server.pool.close()


if __name__ == "__main__":
    main()
