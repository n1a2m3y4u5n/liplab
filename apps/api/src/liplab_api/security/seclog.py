"""가벼운 보안 카운터(작업 SECLOG, 2026-12-17): 막힌 요청·이상 요청을 메모리에서 세고 한 시간에 한 번 DB 표에 모은다.

세는 것(kind):
  rate_limited  429 RATE_LIMITED (엣지의 IP·자격 증명 한도, 라우트의 세부 한도)
  csrf          403 CSRF_FAILED 중 토큰·내용 형식이 틀린 것
  origin        403 CSRF_FAILED 중 Origin 이 허용 목록 밖인 것, 교차 사이트 로그인 시도
  big           413 PAYLOAD_TOO_LARGE (엣지·라우트에서 큰 요청 거절)
  probe         없는 경로(404) 중 /.env·/wp-·/phpmyadmin·/.git·/admin 같은 알려진 탐색 패턴
  notfound      그 밖의 없는 경로(404). 경로 묶음은 'other' 하나로만 센다(탐색이 아닌 잡음)

요청 처리를 느리게 하지 않는다: ``record`` 는 await 도 락도 없는 짧은 동기 함수라(asyncio 한 스레드에서 딕셔너리 몇 번)
끊기지 않고 끝난다. 호출은 거절·오류 응답을 만들 때만 일어나고, 정상 요청에서는 아무것도 하지 않는다.

IP 는 감사 기록(audit_log)과 같은 방식(``keyed_hash(ip_hmac_key, ip)``)으로 곧바로 HMAC 해서 메모리에 둔다.
원래 IP 는 어디에도(메모리 포함) 남기지 않고, 표의 ip_top 에는 감사 기록의 ip_hmac 과 맞춰 볼 수 있는 값만 들어간다.

메모리는 분 단위 버킷 ``{분: {(kind, 경로 묶음): 칸}}`` 이다. 칸이 겹쳐 쌓이는 양에는 위가 있다(경로 묶음 종류, 분당 서로 다른 IP).
``flush`` 는 5분마다(설정 seclog_flush_s) DB 로 보낸다. 시간·종류·경로 묶음마다 한 줄 + 그 시간 전체를 합친 'all' 한 줄이고,
지금 시간 몫도 곧바로 쓴다(강제 종료로 잃는 양이 5분 안쪽). 같은 줄에 '더해' 쓰되 중복이 없게, 이 프로세스가 이미 더한 몫(``_written``)을
기억해 두었다가 다음에는 그 뒤에 늘어난 만큼만 더한다. 시간이 끝나면 메모리에서 지운다.
DB 에 못 쓰면 메모리를 그대로 두었다가 다음에 다시 보낸다(최대 ``KEEP_MINUTES`` 분, 그 뒤는 버림).
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import Index, Integer, String, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base, IdMixin, JSONType, UTCDateTime
from ..ids import utcnow
from .crypto import keyed_hash

log = logging.getLogger("liplab.seclog")

KINDS = ("rate_limited", "csrf", "origin", "big", "probe", "notfound")
ALL_KIND = "all"  # 한 시간 전체 합계 줄(건수=모든 kind 합, ip_count=서로 다른 IP 수)
ALL_GROUP = "*"
OTHER_GROUP = "other"

MAX_GROUPS_PER_MINUTE = 60  # 분당 서로 다른 (kind, 경로 묶음) 수. 넘치면 'other' 로 모은다.
MAX_IPS_PER_MINUTE = 2000  # 분당 추적하는 서로 다른 (칸, IP) 수. 넘치면 건수만 올리고 IP 는 더 적지 않는다.
KEEP_MINUTES = 48 * 60  # DB 쓰기가 계속 실패해도 메모리에 쌓아 두는 최대 시간(그 뒤는 버림)
TOP_IPS = 5
MAX_GROUP_LEN = 80

# 없는 경로 탐색 패턴(404 일 때만 본다). (묶음 이름, 정규식) — 경로는 소문자로 바꾼 뒤 search.
PROBE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (label, re.compile(rx))
    for label, rx in (
        ("/.env", r"/\.env"),
        ("/.git", r"/\.(git|svn|hg|aws|ssh|ds_store)\b"),
        ("/wp-*", r"/wp-|/wordpress|/xmlrpc\.php"),
        ("/phpmyadmin", r"/phpmyadmin|/pma\b|/myadmin|/mysql(admin)?\b|/adminer"),
        ("/admin", r"/admin|/manager/html|/console\b|/dashboard\.php"),
        ("/cgi-bin", r"/cgi-bin|/boaform|/hnap1|/vendor/phpunit"),
        ("/actuator", r"/actuator|/server-status|/server-info|/phpinfo|/solr|/jenkins|/hudson"),
        ("*.php", r"\.(php\d?|asp|aspx|jsp|cgi)$"),
        ("config/backup", r"/(config|configuration|settings|secrets?|credentials?)\.(json|ya?ml|php|ini|xml|txt|bak)$|\.(bak|old|sql|zip|tar|gz|rar|7z|swp)$|/backup"),
        ("traversal", r"\.\./|%2e%2e|/etc/passwd|/proc/self|/windows/win\.ini"),
    )
)

_ID_SEGMENT = re.compile(r"^(?:\d+|[0-9a-f]{8,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$", re.I)


def probe_label(path: str) -> str | None:
    """알려진 탐색 패턴이면 그 묶음 이름, 아니면 None."""
    low = path.lower()
    for label, rx in PROBE_PATTERNS:
        if rx.search(low):
            return label
    return None


def miss_kind(path: str) -> str:
    """없는 경로(404) 한 건의 kind: 알려진 탐색 패턴이면 probe, 아니면 notfound. API 오류 처리기와 serve.py(정적 쪽 404)가 같이 쓴다."""
    return "probe" if probe_label(path) else "notfound"


def path_group(path: str) -> str:
    """경로를 센 표의 묶음 이름으로: 앞 5칸만, id 처럼 생긴 칸은 {id}. 쿼리 문자열은 없다."""
    parts = [("{id}" if _ID_SEGMENT.match(s) else s[:24]) for s in path.split("/") if s][:5]
    return ("/" + "/".join(parts))[:MAX_GROUP_LEN] if parts else "/"


class SecurityCounter(Base, IdMixin):
    """한 시간(UTC 정각) × kind × 경로 묶음 한 줄. kind='all' 줄은 그 시간 전체 합계(서로 다른 IP 수 포함)."""

    __tablename__ = "security_counters"
    __table_args__ = (Index(None, "hour_start", "kind"),)

    hour_start: Mapped[datetime] = mapped_column(UTCDateTime())
    kind: Mapped[str] = mapped_column(String(16))
    path_group: Mapped[str] = mapped_column(String(MAX_GROUP_LEN))
    count: Mapped[int] = mapped_column(Integer)
    ip_count: Mapped[int] = mapped_column(Integer, default=0)  # 이 줄에서 서로 다른 IP 수(추적 한도 안에서)
    ip_top: Mapped[list[dict[str, int | str]]] = mapped_column(JSONType, default=list)  # [{"ip": ip_hmac, "n": 건수}] 많은 순 5개
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


@dataclass
class _Cell:
    n: int = 0
    ips: Counter[str] = field(default_factory=Counter)


@dataclass
class HourRow:
    hour_start: datetime
    kind: str
    path_group: str
    count: int
    ip_count: int
    ip_top: list[dict[str, int | str]]


class SecurityCounters:
    def __init__(self, ip_key: bytes, clock: Callable[[], float] = time.time) -> None:
        self._key = ip_key
        self._clock = clock
        self._minutes: dict[int, dict[tuple[str, str], _Cell]] = {}
        self._ip_entries: dict[int, int] = {}  # 분마다 추적 중인 (칸, IP) 수
        self._written: dict[tuple[datetime, str, str], HourRow] = {}  # 이 프로세스가 이미 표에 더한 몫(시간·kind·묶음별)
        self._flush_lock = asyncio.Lock()  # 5분 작업과 종료 때 마지막 쓰기가 겹쳐 같은 몫을 두 번 더하지 않게
        self.dropped = 0  # 한도를 넘어 IP 를 적지 못한 건수(참고)

    # -- 세기 ---------------------------------------------------------------------------------------------------
    def record(self, kind: str, path: str, ip: str | None) -> None:
        """한 건. await·락 없음. 어떤 오류도 요청을 막지 않게 바깥에서 잡는다."""
        try:
            minute = int(self._clock() // 60)
            cells = self._minutes.get(minute)
            if cells is None:
                cells = self._minutes[minute] = {}
                self._ip_entries[minute] = 0
                self._trim(minute)
            group = probe_label(path) if kind == "probe" else (OTHER_GROUP if kind == "notfound" else path_group(path))
            key = (kind, group or OTHER_GROUP)
            cell = cells.get(key)
            if cell is None:
                if len(cells) >= MAX_GROUPS_PER_MINUTE:
                    key = (kind, OTHER_GROUP)
                cell = cells.setdefault(key, _Cell())
            cell.n += 1
            if ip:
                h = keyed_hash(self._key, ip)
                if h in cell.ips or self._ip_entries[minute] < MAX_IPS_PER_MINUTE:
                    if h not in cell.ips:
                        self._ip_entries[minute] += 1
                    cell.ips[h] += 1
                else:
                    self.dropped += 1
        except Exception:  # noqa: BLE001 - 세기가 요청을 깨뜨리면 안 된다
            log.warning("seclog record failed")

    def _trim(self, now_minute: int) -> None:
        for m in [m for m in self._minutes if m < now_minute - KEEP_MINUTES]:
            self._minutes.pop(m, None)
            self._ip_entries.pop(m, None)

    # -- 모으기 -------------------------------------------------------------------------------------------------
    def drain(self, final: bool = False) -> dict[int, dict[tuple[str, str], _Cell]]:
        """끝난 시간(final 이면 지금 시간까지)의 분 버킷을 떼어 낸다. 동기라 그 사이 record 가 끼어들지 않는다."""
        now_hour = int(self._clock() // 3600)
        taken: dict[int, dict[tuple[str, str], _Cell]] = {}
        for m in sorted(self._minutes):
            if final or m // 60 < now_hour:
                taken[m] = self._minutes.pop(m)
                self._ip_entries.pop(m, None)
        return taken

    @staticmethod
    def rows_for(taken: dict[int, dict[tuple[str, str], _Cell]]) -> list[HourRow]:
        """분 버킷을 시간 × kind × 경로 묶음으로 합친다(+ 시간마다 'all' 한 줄)."""
        per_hour: dict[int, dict[tuple[str, str], _Cell]] = {}
        for m, cells in taken.items():
            hour = per_hour.setdefault(m // 60, {})
            for key, cell in cells.items():
                acc = hour.setdefault(key, _Cell())
                acc.n += cell.n
                acc.ips.update(cell.ips)
        rows: list[HourRow] = []
        for hour, cells in sorted(per_hour.items()):
            start = datetime.fromtimestamp(hour * 3600, UTC)
            total = _Cell()
            for (kind, group), cell in sorted(cells.items()):
                total.n += cell.n
                total.ips.update(cell.ips)
                rows.append(HourRow(start, kind, group, cell.n, len(cell.ips), _top(cell.ips)))
            rows.append(HourRow(start, ALL_KIND, ALL_GROUP, total.n, len(total.ips), _top(total.ips)))
        return rows

    async def flush(self, sessionmaker: async_sessionmaker[AsyncSession], final: bool = False) -> int:
        """지금까지 센 것 중 아직 표에 안 더한 몫을 더해 쓴다(지금 시간 포함). 건드린 줄 수를 돌려준다.

        같은 (시간, kind, 묶음) 줄이 이미 있으면 그 줄에서 '내가 전에 더한 몫'을 빼고 지금까지의 합을 더한다(건수는 늘어난 만큼, 서로 다른
        IP 수·상위 IP 는 내 몫을 갈아 끼움). 그래서 몇 번을 불러도 같은 건을 두 번 세지 않고, 재시작 전 프로세스가 쓴 몫도 지워지지 않는다.
        실패하면 아무것도 바뀌지 않아 다음에 다시 한다(예외를 올린다). 끝난 시간(final 이면 전부)은 쓴 뒤 메모리에서 지운다."""
        async with self._flush_lock:
            now_hour = int(self._clock() // 3600)
            todo: list[tuple[HourRow, HourRow | None]] = []
            for row in self.rows_for(self._minutes):  # 동기: 그 사이 record 가 끼어들지 않는다
                prev = self._written.get(_wkey(row))
                if prev is None or row.count > prev.count:
                    todo.append((row, prev))
            if todo:
                async with sessionmaker() as db:
                    found = await db.execute(
                        select(SecurityCounter)
                        .where(SecurityCounter.hour_start.in_(sorted({r.hour_start for r, _ in todo})))
                        .order_by(SecurityCounter.created_at)
                    )
                    existing: dict[tuple[datetime, str, str], SecurityCounter] = {}
                    for line in found.scalars():
                        existing.setdefault((line.hour_start, line.kind, line.path_group), line)
                    for row, prev in todo:
                        line = existing.get(_wkey(row))
                        if line is None:
                            db.add(SecurityCounter(
                                hour_start=row.hour_start, kind=row.kind, path_group=row.path_group, count=row.count,
                                ip_count=row.ip_count, ip_top=row.ip_top,
                            ))
                        else:
                            line.count = line.count + row.count - (prev.count if prev else 0)
                            line.ip_count = max(0, line.ip_count - (prev.ip_count if prev else 0) + row.ip_count)
                            line.ip_top = _merge_top(line.ip_top, prev.ip_top if prev else [], row.ip_top)
                    await db.commit()
                    for row, _ in todo:  # 커밋이 된 바로 뒤(await 없이)에만 '더했다'고 적는다: 종료 때 취소돼도 두 번 더하지 않는다
                        self._written[_wkey(row)] = row
            self.drain(final)  # 끝난 시간(final 이면 전부)은 이미 썼으니 메모리에서 비운다
            keep = {k: v for k, v in self._written.items() if not final and int(k[0].timestamp() // 3600) >= now_hour}
            self._written = keep
            return len(todo)

    async def run(self, sessionmaker: async_sessionmaker[AsyncSession], interval_s: float = 300.0) -> None:
        """서버가 떠 있는 동안: interval_s(기본 5분) 간격의 경계(+5초)마다 지금까지 센 것을 DB 로. 실패해도 멈추지 않고 다음에 다시."""
        while True:
            now = self._clock()
            await asyncio.sleep(max(5.0, interval_s - (now % interval_s) + 5.0))
            try:
                await self.flush(sessionmaker)
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                log.warning("seclog flush failed: %s", type(exc).__name__)


def _wkey(row: HourRow) -> tuple[datetime, str, str]:
    return (row.hour_start, row.kind, row.path_group)


def _merge_top(existing: list[dict[str, int | str]] | None, mine_before: list[dict[str, int | str]], mine_now: list[dict[str, int | str]]):
    """표에 있는 상위 IP 에서 내가 전에 더한 몫을 빼고(0 밑으로는 안 내려감) 지금까지의 내 몫을 더해 상위 5개."""
    total: Counter[str] = Counter()
    for e in existing or []:
        total[str(e["ip"])] += int(e["n"])
    for e in mine_before:
        total[str(e["ip"])] = max(0, total[str(e["ip"])] - int(e["n"]))
    for e in mine_now:
        total[str(e["ip"])] += int(e["n"])
    return [{"ip": ip, "n": n} for ip, n in total.most_common() if n > 0][:TOP_IPS]


def _top(ips: Counter[str]) -> list[dict[str, int | str]]:
    return [{"ip": ip, "n": n} for ip, n in ips.most_common(TOP_IPS)]


# -- 거절·오류 응답에서 부르는 도우미 -----------------------------------------------------------------------------
def counters_of(scope_or_app: object) -> SecurityCounters | None:
    state = getattr(scope_or_app, "state", None)
    return getattr(state, "seclog", None)


def kind_for_error(status: int, code: str, reason: str | None, sec_kind: str | None) -> str | None:
    """AppError 한 건이 어느 kind 인지(세지 않을 것이면 None). RATE_LIMITED 만 센다(로그인 잠금·순위 일일 한도는 앱 규칙)."""
    if sec_kind:
        return sec_kind
    if status == 429 and code == "RATE_LIMITED":
        return "rate_limited"
    if code == "CSRF_FAILED":
        return "origin" if reason == "origin" else "csrf"
    if status == 413:
        return "big"
    return None


def record_request(request, kind: str | None) -> None:  # noqa: ANN001 - starlette Request
    """``request`` 에서 앱·경로·IP 를 읽어 한 건 센다. IP 는 EdgeMiddleware 가 request.state.client_ip 에 둔다."""
    if kind is None:
        return
    counters = counters_of(request.app)
    if counters is None:
        return
    state = request.scope.get("state") or {}
    ip = state.get("client_ip") or (request.client.host if request.client else None)
    counters.record(kind, request.url.path, ip)
