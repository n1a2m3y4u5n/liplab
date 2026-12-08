"""Start the D-GOP scorer on 127.0.0.1 (default port 8100). Usage (from apps/scorer): .venv/Scripts/python run.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from liplab_scorer.__main__ import main  # noqa: E402

if __name__ == "__main__":
    main()
