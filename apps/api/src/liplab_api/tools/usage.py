"""사용 기록 운영 명령 (docs/ops/usage-report.md). 관리 화면은 없고, 서버 컴퓨터에서 명령 한 줄로 한다.

  python -m liplab_api.tools.usage report [--days 14 | --from 2026-12-01 --to 2026-12-14] [--format md|json] [--min-n 5] [--top 20]
  python -m liplab_api.tools.usage prune [--keep-days 395]     # 13개월 지난 원본 이벤트를 하루 단위 집계로 바꾸고 지움

LIPLAB_DATABASE_URL 을 서버와 같게 둔다(desk: secrets\\api.env). 날짜는 한국 시간(UTC+9)의 하루.
출력에는 화면 경로·문항 id·횟수·평균만 있고, 기기 id·학습자 id·세션 id 는 나오지 않는다.
집계는 원본이 남은 날은 원본에서, 지워진 날은 usage_daily(집계만)에서 읽는다.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections import defaultdict
from collections.abc import Iterable
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import Settings
from ..db import make_engine, make_sessionmaker
from ..ids import utcnow
from ..modules.usage.models import UsageDaily, UsageEvent

KST = timedelta(hours=9)
Row = tuple[str, str, str, str, int, int]  # (day, metric, k1, k2, n, total)


def kst_day(t: datetime) -> str:
    return (t.astimezone(UTC) + KST).strftime("%Y-%m-%d")


def day_start_utc(day: str) -> datetime:
    return datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=UTC) - KST


def _p(e: Any) -> dict[str, Any]:
    p = e["props"]
    return p if isinstance(p, dict) else (json.loads(p) if p else {})


def rollup(events: Iterable[dict[str, Any]]) -> list[Row]:
    """Counts per KST day from raw events. The same function feeds the live report and ``prune`` (what is kept)."""
    acc: dict[tuple[str, str, str, str], list[int]] = defaultdict(lambda: [0, 0])
    devices: dict[str, set[str]] = defaultdict(set)
    learners: dict[str, set[Any]] = defaultdict(set)
    sessions: dict[str, set[str]] = defaultdict(set)

    def add(day: str, metric: str, k1: str = "", k2: str = "", n: int = 1, total: int = 0) -> None:
        a = acc[(day, metric, k1[:96], k2[:96])]
        a[0] += n
        a[1] += total

    for e in events:
        day = kst_day(e["t"])
        p = _p(e)
        name = e["name"]
        devices[day].add(e["device_id"])
        sessions[day].add(e["session_id"])
        if e["learner_id"] is not None:
            learners[day].add(e["learner_id"])
        if name == "screen" and e["screen"]:
            add(day, "screen", e["screen"], n=0 if p.get("via") == "auto" else 1, total=int(p.get("ms", 0)))  # 'auto' = time written down when the app went to the background
        elif name == "session_start":
            add(day, "env", str(p.get("app", "?")), str(p.get("os", "?"))[:40])
        elif name == "session_end":
            add(day, "sess", "", "", 1, int(p.get("dur", 0)))
        elif name == "practice_start":
            add(day, "pstart", str(p.get("kind", "?")))
        elif name == "practice_end":
            add(day, "pend", str(p.get("kind", "?")), "", 1, int(p.get("ms", 0)))
        elif name == "practice_quit":
            add(day, "quit", str(p.get("kind", "?")), str(p.get("at", 0)))
        elif name == "q":
            key = f"{p.get('kind', '?')}:{p.get('item', '')}"
            add(day, "q", key, "", 1, 1 if p.get("ok") else 0)
            if "ms" in p:
                add(day, "q_ms", key, "", 1, int(p["ms"]))
        elif name == "err_js":
            add(day, "err", "err_js", str(p.get("msg", ""))[:80])
        elif name == "err_api":
            add(day, "err", "err_api", f"{p.get('m', '')} {p.get('path', '')} {p.get('status', '')} {p.get('code', '')}".strip())
    for day, ds in devices.items():
        add(day, "dau", "", "", len(ds), len(learners[day]))
        add(day, "sessions", "", "", len(sessions[day]), 0)
    return [(d, m, k1, k2, n, t) for (d, m, k1, k2), (n, t) in sorted(acc.items())]


def build_report(rows: list[Row], min_n: int = 5, top: int = 20) -> dict[str, Any]:
    dau = [{"day": d, "devices": n, "learners": t} for d, m, _a, _b, n, t in sorted(rows) if m == "dau"]
    screens: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    quits: dict[tuple[str, int], int] = defaultdict(int)
    qn: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    qms: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    errs: dict[tuple[str, str], int] = defaultdict(int)
    env: dict[tuple[str, str], int] = defaultdict(int)
    sess = [0, 0]
    practice: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
    for _d, m, k1, k2, n, t in rows:
        if m == "screen":
            screens[k1][0] += n
            screens[k1][1] += t
        elif m == "quit":
            quits[(k1, int(k2 or 0))] += n
        elif m == "q":
            qn[k1][0] += n
            qn[k1][1] += t
        elif m == "q_ms":
            qms[k1][0] += n
            qms[k1][1] += t
        elif m == "err":
            errs[(k1, k2)] += n
        elif m == "env":
            env[(k1, k2)] += n
        elif m == "sess":
            sess[0] += n
            sess[1] += t
        elif m == "pstart":
            practice[k1][0] += n
        elif m == "pend":
            practice[k1][1] += n
            practice[k1][2] += t
    return {
        "dailyUsers": dau,
        "screens": [
            {"screen": s, "views": v[0], "avgSec": round(v[1] / v[0] / 1000, 1) if v[0] else 0.0, "totalSec": round(v[1] / 1000)}
            for s, v in sorted(screens.items(), key=lambda kv: -kv[1][1])[:top]
        ],
        "practice": [
            {"kind": k, "started": v[0], "finished": v[1], "avgMin": round(v[2] / v[1] / 60000, 1) if v[1] else 0.0}
            for k, v in sorted(practice.items())
        ],
        "quitPoints": [{"kind": k, "at": at, "count": c} for (k, at), c in sorted(quits.items(), key=lambda kv: -kv[1])[:top]],
        "questions": [
            {
                "item": k, "answers": v[0], "rate": round(v[1] / v[0], 3),
                "avgSec": round(qms[k][1] / qms[k][0] / 1000, 1) if qms[k][0] else None,
            }
            for k, v in sorted(qn.items(), key=lambda kv: (kv[1][1] / kv[1][0], -kv[1][0])) if v[0] >= min_n
        ][:top],
        "errors": [{"kind": k, "what": w, "count": c} for (k, w), c in sorted(errs.items(), key=lambda kv: -kv[1])[:top]],
        "sessions": {"count": sess[0], "avgMin": round(sess[1] / sess[0] / 60, 1) if sess[0] else 0.0},
        "environments": [{"app": a, "os": o, "sessions": c} for (a, o), c in sorted(env.items(), key=lambda kv: -kv[1])[:top]],
    }


def to_markdown(rep: dict[str, Any], span: str) -> str:
    out = [f"# 사용 기록 집계 ({span})", ""]

    def table(title: str, head: list[str], body: list[list[Any]]) -> None:
        out.append(f"## {title}")
        if not body:
            out += ["(기록 없음)", ""]
            return
        out.append("| " + " | ".join(head) + " |")
        out.append("|" + "---|" * len(head))
        out += ["| " + " | ".join("" if c is None else str(c) for c in r) + " |" for r in body]
        out.append("")

    table("일별 사용자 수", ["날짜", "기기 수", "로그인한 학습자 수"], [[d["day"], d["devices"], d["learners"]] for d in rep["dailyUsers"]])
    s = rep["sessions"]
    out += [f"세션 {s['count']}회, 평균 {s['avgMin']}분(끝 기록이 온 것만)", ""]
    table("화면별 머문 시간(긴 순)", ["화면", "열린 횟수", "평균 초", "합계 초"], [[r["screen"], r["views"], r["avgSec"], r["totalSec"]] for r in rep["screens"]])
    table("연습 시작·마침", ["유형", "시작", "마침", "평균 분"], [[r["kind"], r["started"], r["finished"], r["avgMin"]] for r in rep["practice"]])
    table("연습 중단 지점 상위", ["유형", "몇 문항 푼 뒤", "횟수"], [[r["kind"], r["at"], r["count"]] for r in rep["quitPoints"]])
    table("문항별 정답률(낮은 순)", ["문항", "답한 횟수", "정답률", "평균 풀이 초"], [[r["item"], r["answers"], r["rate"], r["avgSec"]] for r in rep["questions"]])
    table("오류 상위", ["종류", "내용", "횟수"], [[r["kind"], r["what"], r["count"]] for r in rep["errors"]])
    table("기기 환경", ["앱", "OS", "세션"], [[r["app"], r["os"], r["sessions"]] for r in rep["environments"]])
    return "\n".join(out)


async def _events(db: AsyncSession, lo: datetime, hi: datetime) -> list[dict[str, Any]]:
    """Only the columns the counts need (no ORM objects), for the time window lo <= t < hi."""
    q = select(
        UsageEvent.t, UsageEvent.name, UsageEvent.screen, UsageEvent.props, UsageEvent.device_id, UsageEvent.session_id, UsageEvent.learner_id
    ).where(UsageEvent.t >= lo, UsageEvent.t < hi)
    return [
        {"t": t, "name": n, "screen": sc, "props": p, "device_id": d, "session_id": s, "learner_id": lr}
        for t, n, sc, p, d, s, lr in (await db.execute(q)).all()
    ]


async def load_rows(db: AsyncSession, first: str, last: str) -> list[Row]:
    """Rollup rows for KST days first..last: raw days are computed from events, older days come from ``usage_daily``."""
    lo, hi = day_start_utc(first), day_start_utc(last) + timedelta(days=1)
    raw = rollup(await _events(db, lo, hi))
    raw_days = {r[0] for r in raw}
    kept = [
        (d.day, d.metric, d.k1, d.k2, d.n, d.total)
        for d in (await db.execute(select(UsageDaily).where(UsageDaily.day >= first, UsageDaily.day <= last))).scalars()
        if d.day not in raw_days
    ]
    return raw + kept


async def prune(db: AsyncSession, keep_days: int, now: datetime | None = None) -> tuple[int, int]:
    """Roll whole KST days older than ``keep_days`` up into ``usage_daily`` and delete their raw events. Returns (days, events)."""
    now = now or utcnow()
    cutoff = day_start_utc(kst_day(now - timedelta(days=keep_days)))  # the start of the first day that is kept
    old = (await db.execute(select(UsageEvent.t).where(UsageEvent.t < cutoff))).scalars().all()
    days = sorted({kst_day(t) for t in old})
    deleted = 0
    for day in days:
        lo, hi = day_start_utc(day), day_start_utc(day) + timedelta(days=1)
        events = await _events(db, lo, hi)
        await db.execute(delete(UsageDaily).where(UsageDaily.day == day))
        db.add_all(UsageDaily(day=d, metric=m, k1=k1, k2=k2, n=n, total=t) for d, m, k1, k2, n, t in rollup(events))
        res = await db.execute(delete(UsageEvent).where(UsageEvent.t >= lo, UsageEvent.t < hi))
        deleted += res.rowcount or 0
        await db.commit()
    return len(days), deleted


async def run(args: argparse.Namespace) -> int:
    settings = Settings()
    engine = make_engine(settings.database_url, pool_size=2, max_overflow=0)
    maker = make_sessionmaker(engine)
    try:
        async with maker() as db:
            if args.cmd == "report":
                if args.start or args.end:
                    last = args.end or kst_day(utcnow())
                    first = args.start or last
                else:
                    last = kst_day(utcnow())
                    first = (date.fromisoformat(last) - timedelta(days=args.days - 1)).isoformat()
                rep = build_report(await load_rows(db, first, last), min_n=args.min_n, top=args.top)
                print(json.dumps(rep, ensure_ascii=False, indent=2) if args.format == "json" else to_markdown(rep, f"{first} ~ {last}, 한국 시간"))
            elif args.cmd == "prune":
                days, events = await prune(db, args.keep_days)
                print(f"원본 이벤트 {events}건({days}일)을 하루 단위 집계로 바꾸고 지웠어요 (보관 {args.keep_days}일)")
    finally:
        await engine.dispose()
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="liplab_api.tools.usage")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("report")
    r.add_argument("--days", type=int, default=14)
    r.add_argument("--from", dest="start")
    r.add_argument("--to", dest="end")
    r.add_argument("--format", choices=("md", "json"), default="md")
    r.add_argument("--min-n", type=int, default=5, help="문항별 정답률에 넣을 최소 답한 횟수")
    r.add_argument("--top", type=int, default=20)
    p = sub.add_parser("prune")
    p.add_argument("--keep-days", type=int, default=395, help="원본을 남기는 날 수(기본 395일 = 13개월)")
    args = ap.parse_args(argv)
    if args.cmd == "prune" and args.keep_days < 30:
        print("--keep-days 는 30 이상으로 해 주세요", file=sys.stderr)
        return 2
    return asyncio.run(run(args))


if __name__ == "__main__":
    raise SystemExit(main())
