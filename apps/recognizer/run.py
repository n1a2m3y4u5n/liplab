"""Start the recognizer on 127.0.0.1 (default port 8300). Usage (from apps/recognizer): .venv/Scripts/python run.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from liplab_recognizer.__main__ import main  # noqa: E402

if __name__ == "__main__":
    main()
