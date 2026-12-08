"""Stop guard for the LIPLAB autonomous harness.

Blocks the main session from ending its turn while unchecked goals remain in
.harness/GOALS.md, unless one of these lets it stop:
  - harness inactive, a different session, or the kill switch file .harness/STOP exists
  - every goal is checked
  - today's share of the weekly limit (budget.json, from the status line) reached the cap
  - too many consecutive blocks with no progress (GOALS.md / PROGRESS.md unchanged)
Output follows the Stop hook contract: {"decision": "block", "reason": ...} to continue.
"""
import datetime
import json
import os
import re
import sys

H = r"D:\work\liplab-next\.harness"


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def out(obj):
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(obj, ensure_ascii=False))
    sys.exit(0)


def mtime(p):
    try:
        return os.path.getmtime(p)
    except OSError:
        return 0.0


def main():
    try:
        inp = json.loads(sys.stdin.buffer.read().decode("utf-8") or "{}")
    except Exception:
        inp = {}
    spath = os.path.join(H, "state.json")
    state = load(spath, {})
    if not state.get("active"):
        sys.exit(0)
    sid = state.get("session_id")
    if sid and inp.get("session_id") != sid:
        sys.exit(0)
    if os.path.exists(os.path.join(H, "STOP")):
        out({"systemMessage": "하네스: STOP 파일이 있어 정지를 허용합니다."})

    gpath = os.path.join(H, "GOALS.md")
    try:
        goals = open(gpath, encoding="utf-8").read()
    except OSError:
        sys.exit(0)
    open_items = re.findall(r"^\s*- \[ \] (.+)$", goals, re.M)
    if not open_items:
        out({"systemMessage": "하네스: 모든 목표가 완료되어 정지를 허용합니다."})

    cap = float(state.get("daily_budget_pct", 14))
    b = load(os.path.join(H, "budget.json"), {})
    used = b.get("seven_day_used")
    pace = b.get("pace_cap")
    if used is not None and pace is not None and float(used) >= float(pace):
        out({"systemMessage": f"하네스: 주간 사용 {float(used):.0f}%가 페이스 한도 {float(pace):.0f}%({b.get('window_day')}일차×{cap:.0f}%)에 닿아 정지를 허용합니다. 크론 틱이 한도가 늘면 재개합니다."})
    used_txt = f"{float(used):.0f}/{float(pace):.0f}%" if used is not None and pace is not None else "측정 전"

    prog = max(mtime(gpath), mtime(os.path.join(H, "PROGRESS.md")))
    guard = state.get("guard") or {}
    if prog > float(guard.get("last_progress", 0)):
        guard = {"last_progress": prog, "blocks": 0}
    guard["blocks"] = int(guard.get("blocks", 0)) + 1
    state["guard"] = guard
    save(spath, state)
    limit = int(state.get("max_blocks_without_progress", 3))
    if guard["blocks"] > limit:
        out({"systemMessage": f"하네스: 진행 기록 없이 {limit}회 연속 정지 시도. 정지를 허용합니다(크론 틱이 재개)."})

    nxt = "\n".join(f"  {i + 1}. {t.strip()}" for i, t in enumerate(open_items[:4]))
    reason = (
        f"[하네스] 미완료 목표 {len(open_items)}개 · 주간 페이스 {used_txt} · 무진행 차단 {guard['blocks']}/{limit}\n"
        f"다음 목표:\n{nxt}\n"
        "규칙: 멈추지 말고 다음 목표를 이어서 진행한다(사용자 승인 불필요, 배포 금지). "
        "실제 진척이 있을 때만 .harness/PROGRESS.md에 한 줄 기록하고 GOALS.md를 체크한다. "
        "백그라운드 에이전트를 기다리는 중이면 그 결과와 무관한 다음 목표를 먼저 진행한다. "
        "규칙·맥락은 .harness/CONTEXT.md."
    )
    out({"decision": "block", "reason": reason})


if __name__ == "__main__":
    main()
