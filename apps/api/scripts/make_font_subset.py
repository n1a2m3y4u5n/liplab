"""Subset Pretendard Variable (SIL OFL 1.1) to the characters the public pages use -> src/liplab_api/static/.

    pip install fonttools brotli
    .venv/Scripts/python scripts/make_font_subset.py [path/to/PretendardVariable.woff2]

The characters are every string literal in the modules that write pages, plus ASCII and the usual punctuation, so adding
a sentence to a page only needs this script run again (tests/test_font_subset.py fails until it is).
"""
from __future__ import annotations

import ast
import sys
from pathlib import Path

from fontTools import subset

API = Path(__file__).resolve().parents[1]
SRC = API / "src" / "liplab_api"
PAGE_MODULES = [
    "webpages.py", "modules/privacy/web_delete.py", "modules/auth/email_flow.py",
    "modules/legal/pages.py", "modules/legal/contact.py",
]
PAGE_TEXTS = "modules/legal/texts"  # 이용약관·개인정보 처리방침 본문(*.html)
DEFAULT_SOURCE = API.parents[1] / "apps" / "app" / "web" / "brand" / "assets" / "PretendardVariable.woff2"


def page_characters() -> str:
    chars = {chr(c) for c in range(0x20, 0x7F)} | set("·…“”‘’—–×→←")
    for name in PAGE_MODULES:
        for node in ast.walk(ast.parse((SRC / name).read_text(encoding="utf-8"))):
            if isinstance(node, ast.Constant) and isinstance(node.value, str):
                chars |= {c for c in node.value if not c.isspace() or c == " "}
    for f in sorted((SRC / PAGE_TEXTS).glob("*.html")):
        chars |= {c for c in f.read_text(encoding="utf-8") if not c.isspace() or c == " "}
    return "".join(sorted(chars))


def main() -> None:
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    out = SRC / "static" / "PretendardVariable-subset.woff2"
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.notdef_outline = True
    opts.name_IDs = ["*"]  # keep the font's name table with its license text
    font = subset.load_font(str(source), opts)
    sub = subset.Subsetter(opts)
    sub.populate(text=page_characters())
    sub.subset(font)
    subset.save_font(font, str(out), opts)
    print(f"{out.name}: {out.stat().st_size} bytes, {len(page_characters())} characters")


if __name__ == "__main__":
    main()
