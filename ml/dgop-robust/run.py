"""Launcher: python -I run.py <command> … (isolated mode: the downloaded corpora are untrusted input).

Puts this folder and apps/scorer/src on sys.path explicitly, since -I ignores PYTHONPATH and the script directory.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.normpath(os.path.join(HERE, "..", "..", "apps", "scorer", "src")))

from robust.cli import main  # noqa: E402

for _s in (sys.stdout, sys.stderr):  # -I ignores PYTHONIOENCODING; the Windows console code page cannot print − or Δ
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except AttributeError:
        pass

if __name__ == "__main__":
    main(sys.argv[1:])
