"""Throughput and latency of the scorer over HTTP on this machine, for worker counts x device (cpu / cuda).

    python scripts/bench_matrix.py --model-dir D:/models --recordings rec --devices cpu cuda --workers 1 2 4 [--seconds 30]

For each (device, workers) it starts a scorer on 127.0.0.1 (own port, own throw-away token), waits for ``ready``,
then runs two phases against it from this same machine:
  * "light": clients = workers (nobody queues) -> per-request latency of the scorer itself
  * "full":  clients = 4 x workers + 2 (always a queue) -> the most it can finish per second, and the latency then
Recordings are named ``<anything>_<sentenceId>_<anything>.wav`` next to a ``sentences.txt`` (id<TAB>text); they are
SYNTHETIC (TTS) voices, so this measures speed, not accuracy. Prints one JSON line per run and a table at the end.
"""
from __future__ import annotations

import argparse
import http.client
import json
import os
import secrets
import subprocess
import sys
import threading
import time
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parents[1]


def load_set(folder: Path) -> list[tuple[bytes, str]]:
    texts = dict(line.split("\t", 1) for line in (folder / "sentences.txt").read_text(encoding="utf-8").splitlines() if "\t" in line)
    out = []
    for wav in sorted(folder.glob("*.wav")):
        sid = wav.stem.split("_")[1] if "_" in wav.stem else wav.stem
        if sid in texts:
            out.append((wav.read_bytes(), texts[sid].strip()))
    if not out:
        raise SystemExit("no recordings matched sentences.txt")
    return out


def get(port: int, path: str) -> dict:
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    c.request("GET", path)
    r = c.getresponse()
    body = json.loads(r.read() or b"{}")
    c.close()
    return body


def phase(port: int, token: str, clips: list[tuple[bytes, str]], clients: int, seconds: float) -> dict:
    lat: list[float] = []
    outcomes: dict[str, int] = {}
    lock = threading.Lock()
    stop = time.perf_counter() + seconds

    def worker(seed: int) -> None:
        i = seed
        while time.perf_counter() < stop:
            data, text = clips[i % len(clips)]
            i += 1
            t0 = time.perf_counter()
            try:
                c = http.client.HTTPConnection("127.0.0.1", port, timeout=60)
                c.request("POST", f"/v1/score?text={quote(text)}", body=data, headers={"X-Scorer-Token": token, "Content-Type": "audio/wav"})
                r = c.getresponse()
                body = json.loads(r.read() or b"{}")
                c.close()
                key = body.get("status") if r.status == 200 else f"http{r.status}"
            except Exception as exc:  # noqa: BLE001
                key = type(exc).__name__
            dt = (time.perf_counter() - t0) * 1000
            with lock:
                outcomes[key] = outcomes.get(key, 0) + 1
                if key == "scored":
                    lat.append(dt)

    t0 = time.perf_counter()
    threads = [threading.Thread(target=worker, args=(k,)) for k in range(clients)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    wall = time.perf_counter() - t0
    lat.sort()
    pick = lambda q: round(lat[min(len(lat) - 1, int(q * len(lat)))]) if lat else None  # noqa: E731
    return {"clients": clients, "scored": len(lat), "perSec": round(len(lat) / wall, 2), "p50": pick(0.5), "p95": pick(0.95), "outcomes": outcomes}


def run_one(device: str, workers: int, args: argparse.Namespace, clips) -> dict:
    token = secrets.token_urlsafe(24)
    threads = args.threads or (max(1, (os.cpu_count() or 4) // workers) if device == "cpu" else 4)
    env = {
        **os.environ,
        "LIPLAB_SCORER_PORT": str(args.port),
        "LIPLAB_SCORER_TOKEN": token,
        "LIPLAB_SCORER_WORKERS": str(workers),
        "LIPLAB_SCORER_QUEUE": "64",
        "LIPLAB_SCORER_THREADS": str(threads),
        "LIPLAB_SCORER_DEVICE": device,
        "LIPLAB_DGOP_DIR": str(args.model_dir),
        "LIPLAB_SCORER_REQUEST_TIMEOUT_S": "120",
    }
    proc = subprocess.Popen([sys.executable, str(HERE / "run.py")], cwd=HERE, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        t0 = time.perf_counter()
        while True:
            try:
                h = get(args.port, "/health")
                if h.get("ready"):
                    break
            except OSError:
                pass
            if proc.poll() is not None:
                return {"device": device, "workers": workers, "error": f"scorer exited {proc.returncode}"}
            if time.perf_counter() - t0 > 240:
                return {"device": device, "workers": workers, "error": "not ready in 240 s"}
            time.sleep(1)
        ready_s = round(time.perf_counter() - t0, 1)
        phase(args.port, token, clips, workers, 4)  # settle
        light = phase(args.port, token, clips, workers, args.seconds)
        full = phase(args.port, token, clips, 4 * workers + 2, args.seconds)
        return {"device": device, "workers": workers, "threads": threads, "readySeconds": ready_s, "rssMb": get(args.port, "/health").get("rssMb"), "light": light, "full": full}
    finally:
        proc.terminate()
        try:
            proc.wait(15)
        except subprocess.TimeoutExpired:
            proc.kill()
        time.sleep(2)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model-dir", type=Path, required=True)
    ap.add_argument("--recordings", type=Path, required=True)
    ap.add_argument("--devices", nargs="+", default=["cpu"])
    ap.add_argument("--workers", nargs="+", type=int, default=[1, 2, 4])
    ap.add_argument("--seconds", type=float, default=30)
    ap.add_argument("--threads", type=int, default=0, help="torch threads per worker (default: cores / workers on cpu, 4 on cuda)")
    ap.add_argument("--port", type=int, default=8190)
    ap.add_argument("--out", type=Path, default=Path("bench_matrix.json"))
    args = ap.parse_args()
    clips = load_set(args.recordings)
    results = []
    for device in args.devices:
        for workers in args.workers:
            r = run_one(device, workers, args, clips)
            print(json.dumps(r, ensure_ascii=False), flush=True)
            results.append(r)
    args.out.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\ndevice workers threads | light p50/p95 ms | full scores/s p50/p95 ms | rssMB")
    for r in results:
        if "error" in r:
            print(r["device"], r["workers"], "ERROR", r["error"])
            continue
        print(f'{r["device"]:6} {r["workers"]:7} {r["threads"]:7} | {r["light"]["p50"]}/{r["light"]["p95"]} | {r["full"]["perSec"]} {r["full"]["p50"]}/{r["full"]["p95"]} | {r["rssMb"]}')


if __name__ == "__main__":
    main()
