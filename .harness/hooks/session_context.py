"""SessionStart hook: re-inject the LIPLAB harness context after compaction or resume.

Adds .harness/CONTEXT.md and the open goals as additionalContext, only for the
harness session (or a session whose cwd is a LIPLAB folder).
"""
import json
import os
import re
import sys

H = r"D:\work\liplab-next\.harness"


def main():
    try:
        inp = json.loads(sys.stdin.buffer.read().decode("utf-8") or "{}")
    except Exception:
        inp = {}
    try:
        state = json.load(open(os.path.join(H, "state.json"), encoding="utf-8"))
    except Exception:
        sys.exit(0)
    if not state.get("active"):
        sys.exit(0)
    cwd = (inp.get("cwd") or "").lower().replace("/", "\\")
    same = inp.get("session_id") == state.get("session_id")
    if not same and not cwd.startswith(r"d:\work\liplab"):
        sys.exit(0)
    try:
        ctx = open(os.path.join(H, "CONTEXT.md"), encoding="utf-8").read()
        goals = open(os.path.join(H, "GOALS.md"), encoding="utf-8").read()
    except OSError:
        sys.exit(0)
    open_items = re.findall(r"^\s*- \[ \] (.+)$", goals, re.M)
    nxt = "\n".join(f"- {t.strip()}" for t in open_items[:8])
    text = f"{ctx}\n\n## 지금 미완료 목표(앞 8개, 전체 {len(open_items)}개)\n{nxt}\n"
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "SessionStart",
                                             "additionalContext": text}}, ensure_ascii=False))


if __name__ == "__main__":
    main()
