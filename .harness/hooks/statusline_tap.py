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
            now = time.time()
            bpath = os.path.join(H, "budget.json")
            b = load(bpath, {})
            today = datetime.date.today().isoformat()
            resets = sd.get("resets_at")
            # Per-day delta (informational). Only a moved resets_at means a weekly reset;
            # a lower reading inside the same window is noise from another session and is ignored.
            if b.get("date") != today:
                b["date"], b["today_used"] = today, 0.0
            last = b.get("last_seen")
            if last is None:
                delta = 0.0
            elif resets and b.get("seven_day_resets_at") and resets > b["seven_day_resets_at"] + 3600:
                delta, last = cur, 0.0
            else:
                delta = max(0.0, cur - float(last))
            b["today_used"] = round(float(b.get("today_used", 0.0)) + delta, 3)
            b["last_seen"] = cur if last is None else max(cur, float(last))
            # Pace budget: day k of the 7-day window may use up to cap*k of the weekly limit.
            day = None
            if resets:
                start = float(resets) - 7 * 86400
                day = max(1, min(7, int((now - start) // 86400) + 1))
                b["window_day"] = day
                b["pace_cap"] = round(max(cap * day, float(state.get("weekly_free_pct", 0))), 1)
            b["seven_day_used"] = b["last_seen"]  # max seen in this window
            b["seven_day_resets_at"] = resets
            b["five_hour_used"] = fh.get("used_percentage")
            b["updated"] = int(now)
            b["cap"] = cap
            save(bpath, b)
            cur = b["last_seen"]
            line = f"7d {cur:.0f}%"
            if day:
                line += f" · 한도 {cur:.0f}/{b['pace_cap']:.0f}% ({day}일차)"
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
