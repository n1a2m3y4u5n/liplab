"""PostToolUse hook: append a one-line trace of file edits and git commits in LIPLAB to
.harness/activity.log (raw trace; the curated record is docs/worklog/).
Only logs for the harness session or LIPLAB paths. Never blocks; always exits 0."""
import datetime
import json
import os
import sys

H = r"D:\work\liplab-next\.harness"
ROOT = r"D:\work\liplab-next"


def main():
    try:
        inp = json.loads(sys.stdin.buffer.read().decode("utf-8") or "{}")
    except Exception:
        return
    tool = inp.get("tool_name") or ""
    ti = inp.get("tool_input") or {}
    line = None
    if tool in ("Write", "Edit", "NotebookEdit"):
        p = (ti.get("file_path") or "").replace("/", "\\")
        if p.lower().startswith(r"d:\work\liplab-next") and r"\.harness\activity.log" not in p:
            line = f"{tool} {p[len(ROOT) + 1:]}"
    elif tool in ("Bash", "PowerShell"):
        cmd = ti.get("command") or ""
        if "liplab-next" in cmd and ("git commit" in cmd or "git push" in cmd):
            first = cmd.strip().splitlines()[-1][:160]
            line = f"{tool} git: {first}"
    elif tool == "Agent":
        line = f"Agent start: {ti.get('description', '')} ({ti.get('model', 'default')})"
    if not line:
        return
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with open(os.path.join(H, "activity.log"), "a", encoding="utf-8") as f:
        f.write(f"{ts} {line}\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
