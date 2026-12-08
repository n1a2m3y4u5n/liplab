"""Status line tap: records Claude usage limits for the LIPLAB harness, then forwards to Orca.

Reads the status-line JSON on stdin, updates .harness/budget.json (today's share of the
7-day limit, accumulated from positive deltas so a weekly reset does not lose usage),
forwards the same payload to Orca's status-line script, and prints one short line.
Never fails loudly: any error still prints a line and exits 0.
"""
import datetime
import json
import os
import subprocess
import sys
import time

H = r"D:\work\liplab-next\.harness"
ORCA = r"C:\Users\korea\.orca\agent-hooks\claude-statusline.cmd"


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


def main():
    raw = sys.stdin.buffer.read()
    line = ""
    try:
        inp = json.loads(raw.decode("utf-8") or "{}")
        rl = inp.get("rate_limits") or {}
        sd = rl.get("seven_day") or {}
        fh = rl.get("five_hour") or {}
        cur = sd.get("used_percentage")
        state = load(os.path.join(H, "state.json"), {})
        cap = float(state.get("daily_budget_pct", 14))
        if cur is not None:
            cur = float(cur)
            bpath = os.path.join(H, "budget.json")
            b = load(bpath, {})
            today = datetime.date.today().isoformat()
            if b.get("date") != today:
                b = {"date": today, "today_used": 0.0, "last_seen": b.get("last_seen")}
            last = b.get("last_seen")
            if last is None:
                delta = 0.0
            elif cur >= last:
                delta = cur - float(last)
            else:  # weekly window reset
                delta = cur
            b["today_used"] = round(float(b.get("today_used", 0.0)) + delta, 3)
            b["last_seen"] = cur
            b["seven_day_resets_at"] = sd.get("resets_at")
            b["five_hour_used"] = fh.get("used_percentage")
            b["five_hour_resets_at"] = fh.get("resets_at")
            b["updated"] = int(time.time())
            b["cap"] = cap
            save(bpath, b)
            line = f"7d {cur:.0f}% · 오늘 {b['today_used']:.1f}/{cap:.0f}%"
            if fh.get("used_percentage") is not None:
                line += f" · 5h {float(fh['used_percentage']):.0f}%"
        model = (inp.get("model") or {}).get("display_name")
        if model:
            line = f"{model} · {line}" if line else model
    except Exception as e:  # keep the status line alive
        line = line or f"harness tap err: {type(e).__name__}"
    try:
        subprocess.run(["cmd.exe", "/d", "/c", ORCA], input=raw, timeout=3,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass
    sys.stdout.reconfigure(encoding="utf-8")
    print(line)


if __name__ == "__main__":
    main()
