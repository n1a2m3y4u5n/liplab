"""보안 카운터 하루 요약(작업 SECLOG, docs/ops/security-counters.md).

  python -m liplab_api.tools.seclog digest [--day 2026-12-16]   # 그날(서울 시간)의 줄 하나 + 기준선을 넘은 시간마다 ALERT 줄, 기본 어제

출력은 ASCII 뿐이다(desk 스크립트가 Write-Log 로 logs\\security-digest.log 에 그대로 붙인다. Windows PowerShell 5.1 의
Add-Content 는 한글을 깨뜨린다). IP 는 감사 기록의 ip_hmac 앞 6자만 나온다. 알림 전송(슬랙 등)은 하지 않는다.

  2026-12-16 rate_limited=12 csrf=0 origin=1 big=0 probe=34 notfound=5 ips_max_hour=17 top=a1b2c3(9)
  ALERT 2026-12-16 14h-KST rate_limited=612>=500 ips=240>=200 top=a1b2c3(300)

ips_max_hour 는 시간별 '서로 다른 IP' 중 가장 큰 값이다(하루 전체의 서로 다른 IP 수는 표에 넣지 않았다: 시간별 상위 5개만 남긴다).
top 은 그날 시간별 상위 5개를 합친 뒤 가장 많이 막힌 ip_hmac 의 앞 6자와 건수(상위 5개 밖의 IP 는 합에 못 든다).
"""
from __future__ import annotations

import argparse
import asyncio
import sys
from collections import Counter, defaultdict
from collections.abc import Iterable, Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from ..config import Settings
from ..db import make_engine, make_sessionmaker
from ..ids import KST, utcnow
from ..security.seclog import ALL_KIND, KINDS, SecurityCounter

Row = tuple[datetime, str, str, int, int, list[dict[str, Any]]]  # hour_start, kind, path_group, count, ip_count, ip_top


def default_day(now: datetime | None = None) -> date:
    return ((now or utcnow()).astimezone(KST) - timedelta(days=1)).date()


def day_bounds(day: date) -> tuple[datetime, datetime]:
    start = datetime(day.year, day.month, day.day, tzinfo=KST).astimezone(UTC)
    return start, start + timedelta(hours=24)


async def load_rows(maker: async_sessionmaker[AsyncSession], day: date) -> list[Row]:
    lo, hi = day_bounds(day)
    async with maker() as db:
        res = await db.execute(
            select(
                SecurityCounter.hour_start, SecurityCounter.kind, SecurityCounter.path_group,
                SecurityCounter.count, SecurityCounter.ip_count, SecurityCounter.ip_top,
            ).where(SecurityCounter.hour_start >= lo, SecurityCounter.hour_start < hi)
        )
        return [(h, k, g, n, ic, list(top or [])) for h, k, g, n, ic, top in res.all()]


def _short(counter: Counter[str]) -> str:
    if not counter:
        return "-"
    ip, n = counter.most_common(1)[0]
    return f"{ip[:6]}({n})"


def summarize(rows: Iterable[Row], day: date, settings: Settings) -> list[str]:
    """그날의 줄들(요약 한 줄 + ALERT 줄들). 순수 함수: DB 없이 시험한다."""
    totals: Counter[str] = Counter()
    day_ips: Counter[str] = Counter()
    hour_kind: dict[datetime, Counter[str]] = defaultdict(Counter)
    hour_ips: Counter[datetime] = Counter()
    hour_top: dict[datetime, Counter[str]] = defaultdict(Counter)
    for hour, kind, _group, count, ip_count, ip_top in rows:
        if kind == ALL_KIND:
            hour_ips[hour] += ip_count
            for e in ip_top:
                day_ips[str(e["ip"])] += int(e["n"])
                hour_top[hour][str(e["ip"])] += int(e["n"])
        else:
            totals[kind] += count
            hour_kind[hour][kind] += count
    parts = [f"{k}={totals[k]}" for k in KINDS]
    lines = [f"{day.isoformat()} " + " ".join(parts) + f" ips_max_hour={max(hour_ips.values(), default=0)} top={_short(day_ips)}"]
    limits = (
        ("rate_limited", settings.seclog_alert_rate_limited_per_hour),
        ("probe", settings.seclog_alert_probe_per_hour),
    )
    for hour in sorted({*hour_kind, *hour_ips}):
        over = [f"{k}={hour_kind[hour][k]}>={lim}" for k, lim in limits if lim and hour_kind[hour][k] >= lim]
        if settings.seclog_alert_ips_per_hour and hour_ips[hour] >= settings.seclog_alert_ips_per_hour:
            over.append(f"ips={hour_ips[hour]}>={settings.seclog_alert_ips_per_hour}")
        if over:
            h = hour.astimezone(KST).hour
            lines.append(f"ALERT {day.isoformat()} {h:02d}h-KST " + " ".join(over) + f" top={_short(hour_top[hour])}")
    return lines


async def run(args: argparse.Namespace, settings: Settings | None = None) -> int:
    settings = settings or Settings()
    settings.validate_runtime()
    engine = make_engine(settings.database_url, pool_size=2, max_overflow=0)
    maker = make_sessionmaker(engine)
    try:
        if args.cmd == "digest":
            day = date.fromisoformat(args.day) if args.day else default_day()
            print("\n".join(summarize(await load_rows(maker, day), day, settings)))
    finally:
        await engine.dispose()
    return 0


def main(argv: Sequence[str] | None = None, settings: Settings | None = None) -> int:
    ap = argparse.ArgumentParser(prog="liplab_api.tools.seclog")
    sub = ap.add_subparsers(dest="cmd", required=True)
    d = sub.add_parser("digest")
    d.add_argument("--day", help="YYYY-MM-DD (Seoul), default yesterday")
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    except (AttributeError, ValueError):
        pass
    return asyncio.run(run(ap.parse_args(argv), settings))


if __name__ == "__main__":
    raise SystemExit(main())
