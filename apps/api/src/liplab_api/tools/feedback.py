"""피드백 운영 명령(답이 필요 없는 의견). 관리 화면은 없고, 서버 컴퓨터에서 명령 한 줄로 본다.

  python -m liplab_api.tools.feedback recent [--n 20] [--kind practice|general|problem]
  python -m liplab_api.tools.feedback mood [--days 30]          # 연습 끝 그림 3단계 비율, 연습 종류별
  python -m liplab_api.tools.feedback screens [--days 30]       # 화면별 건수·종류·평균 그림, 문제 알리기 문항 상위 10
  python -m liplab_api.tools.feedback ai [--days 30] [--n 20]   # AI 대화 신고(kind=ai_report)만: 이유별·대화별 건수와 최근 신고(대화 id·신고된 생성 문장·한 줄)
  python -m liplab_api.tools.feedback digest [--out DIR] [--day 2026-12-14]   # 그날(서울 시간) 요약 파일, 기본 어제 (먼저 보관 기간이 지난 것을 지움)
  python -m liplab_api.tools.feedback purge-expired                           # 보관 기간(기본 1년)이 지난 피드백과 그 키를 지움. 처리방침의 '최대 1년 보관'을 지키는 명령

LIPLAB_DATABASE_URL·LIPLAB_KEK_*(서버와 같게, desk: secrets\\api.env)가 필요해요. 글(본문)은 읽을 때만 풀고, 출력에는
시각·종류·화면·글 일부만 나와요(이메일·이름은 저장하지 않아요).
digest 는 DIR/feedback-YYYY-MM-DD.md 로 쓰고(같은 날 다시 돌리면 덮어씀), 화면에는 파일 경로와 건수만 찍어요.
기본 DIR 은 환경변수 LIPLAB_FEEDBACK_DIGEST_DIR, 없으면 apps/api/var/feedback-digest.
하루 한 번은 OS 작업 스케줄러가 돌려요(docs/app/feedback.md).
"""
from __future__ import annotations

import argparse
import asyncio
import os
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from ..config import API_ROOT, Settings
from ..db import make_engine, make_sessionmaker
from ..ids import KST, utcnow
from ..modules.feedback.models import MOOD_LABELS, Feedback
from ..modules.feedback.service import purge_expired_feedback
from ..security.crypto import CryptoError, StaticKeyProvider
from ..security.keyring import OWNER_FEEDBACK, KeyRing

DIGEST_ENV = "LIPLAB_FEEDBACK_DIGEST_DIR"
DEFAULT_DIGEST_DIR = API_ROOT / "var" / "feedback-digest"
MAX_DIGEST_NOTES = 30
UNREADABLE = "(글을 풀 수 없어요)"
KIND_LABELS = {"practice": "연습 끝", "general": "의견", "problem": "문제 알리기", "ai_report": "AI 대화 신고"}
REASON_LABELS = {"sound": "소리", "wrong_answer": "정답", "picture": "그림", "inappropriate": "부적절함", "wrong_content": "틀린 내용", "other": "기타"}


@dataclass(frozen=True)
class Row:
    """What the summaries need from one feedback row (body already opened, or None)."""

    at: datetime
    kind: str
    mood: int | None = None
    reason: str | None = None
    screen: str | None = None
    item_id: str | None = None
    practice_kind: str | None = None
    body: str | None = None
    context: str | None = None  # ai_report: 신고된 생성 문장


# ---- pure summaries (no DB) ----------------------------------------------------------------------------------------
def _pct(n: int, total: int) -> float:
    return round(100 * n / total, 1) if total else 0.0


def mood_summary(rows: list[Row]) -> dict[str, Any]:
    """Share of the three mood buttons after practice (kind=practice with a mood), overall and per practice kind."""
    picked = [r for r in rows if r.kind == "practice" and r.mood in MOOD_LABELS]

    def tally(part: list[Row]) -> dict[str, Any]:
        c = Counter(r.mood for r in part)
        total = len(part)
        return {"total": total, "counts": {m: c.get(m, 0) for m in MOOD_LABELS}, "pct": {m: _pct(c.get(m, 0), total) for m in MOOD_LABELS}}

    by_kind: dict[str, list[Row]] = defaultdict(list)
    for r in picked:
        by_kind[r.practice_kind or "-"].append(r)
    return {**tally(picked), "by_practice_kind": {k: tally(v) for k, v in sorted(by_kind.items())}}


def screen_summary(rows: list[Row], top_items: int = 10) -> dict[str, Any]:
    """Per screen: count, count per kind, average mood. Plus problem reports counted per item id (top N)."""
    groups: dict[str, list[Row]] = defaultdict(list)
    for r in rows:
        groups[r.screen or "-"].append(r)
    screens = []
    for screen, part in groups.items():
        moods = [r.mood for r in part if r.mood in MOOD_LABELS]
        screens.append({
            "screen": screen,
            "n": len(part),
            "by_kind": dict(sorted(Counter(r.kind for r in part).items())),
            "avg_mood": round(sum(moods) / len(moods), 2) if moods else None,
        })
    screens.sort(key=lambda s: (-s["n"], s["screen"]))
    items = Counter(r.item_id for r in rows if r.kind == "problem" and r.item_id)
    top = sorted(items.items(), key=lambda kv: (-kv[1], kv[0]))[:top_items]
    return {"screens": screens, "problem_items": [{"item_id": i, "n": n} for i, n in top]}


def ai_summary(rows: list[Row], top_items: int = 10) -> dict[str, Any]:
    """AI 대화 신고만(kind=ai_report): 이유별, 대화(item id)별 건수 상위."""
    rep = [r for r in rows if r.kind == "ai_report"]
    reasons = Counter(r.reason or "-" for r in rep)
    items = sorted(Counter(r.item_id for r in rep if r.item_id).items(), key=lambda kv: (-kv[1], kv[0]))[:top_items]
    return {"total": len(rep), "reasons": dict(sorted(reasons.items())), "items": [{"item_id": i, "n": n} for i, n in items]}


def kst_day_bounds(day: date) -> tuple[datetime, datetime]:
    """[start, end) of a Seoul calendar day as UTC instants."""
    start = datetime(day.year, day.month, day.day, tzinfo=KST)
    return start.astimezone(UTC), (start + timedelta(days=1)).astimezone(UTC)


def default_day(now: datetime | None = None) -> date:
    """Yesterday in Seoul."""
    return ((now or utcnow()).astimezone(KST) - timedelta(days=1)).date()


def _kst(t: datetime) -> str:
    return t.astimezone(KST).strftime("%Y-%m-%d %H:%M")


def _mood_text(m: int | None) -> str:
    return MOOD_LABELS.get(m, "-") if m is not None else "-"


def _one_line(text: str | None, n: int) -> str:
    flat = " ".join((text or "").split())
    return flat if len(flat) <= n else flat[: n - 1] + "…"


def recent_line(r: Row) -> str:
    kind = KIND_LABELS.get(r.kind, r.kind)
    if r.kind in ("problem", "ai_report") and r.reason:
        kind += f"·{REASON_LABELS.get(r.reason, r.reason)}"
    parts = [_kst(r.at), kind, _mood_text(r.mood), r.screen or "-", r.item_id or "-", _one_line(r.body, 80)]
    if r.kind == "ai_report":
        parts.append("생성 문장: " + _one_line(r.context, 80))
    return "  ".join(parts).rstrip()


def _mood_lines(m: dict[str, Any]) -> list[str]:
    if not m["total"]:
        return ["연습 끝 그림이 아직 없어요."]
    out = [f"{MOOD_LABELS[k]} {m['counts'][k]}건 ({m['pct'][k]}%)" for k in MOOD_LABELS]
    return [f"전체 {m['total']}건: " + " · ".join(out)]


def render_mood(summary: dict[str, Any]) -> str:
    lines = _mood_lines(summary)
    for kind, part in summary["by_practice_kind"].items():
        lines.append(f"  {kind}: " + _mood_lines(part)[0])
    return "\n".join(lines)


def render_screens(summary: dict[str, Any]) -> str:
    lines = []
    for s in summary["screens"]:
        kinds = ", ".join(f"{KIND_LABELS.get(k, k)} {n}" for k, n in s["by_kind"].items())
        avg = "-" if s["avg_mood"] is None else f"{s['avg_mood']} (1 어려움 ~ 3 쉬움)"
        lines.append(f"{s['screen']}  {s['n']}건  [{kinds}]  평균 그림 {avg}")
    if summary["problem_items"]:
        lines.append("")
        lines.append("문제 알리기 문항 상위")
        lines += [f"  {p['item_id']}  {p['n']}건" for p in summary["problem_items"]]
    return "\n".join(lines) or "아직 피드백이 없어요."


def render_ai(summary: dict[str, Any], rows: list[Row] | None = None, n: int = 20) -> str:
    if not summary["total"]:
        return "AI 대화 신고가 아직 없어요."
    lines = [f"AI 대화 신고 {summary['total']}건: " + " · ".join(f"{REASON_LABELS.get(k, k)} {v}건" for k, v in summary["reasons"].items())]
    if summary["items"]:
        lines += ["", "신고가 많은 대화"] + [f"  {p['item_id']}  {p['n']}건" for p in summary["items"]]
    recent = sorted((r for r in rows or [] if r.kind == "ai_report"), key=lambda r: r.at, reverse=True)[:n]
    if recent:
        lines += ["", "최근 신고"] + [f"  {recent_line(r)}" for r in recent]
    return "\n".join(lines)


def render_digest(day: date, rows: list[Row]) -> str:
    """The day's markdown: counts, mood shares, per-screen, top problem items, then up to 30 notes with words."""
    mood = mood_summary(rows)
    scr = screen_summary(rows)
    kinds = Counter(r.kind for r in rows)
    out = [f"# 피드백 요약 {day.isoformat()} (서울 시간)", "", f"- 건수 {len(rows)}건: " + (", ".join(f"{KIND_LABELS[k]} {kinds[k]}" for k in KIND_LABELS if kinds[k]) or "없음"), ""]
    ai = ai_summary(rows)
    out += ["## 연습 끝 그림", ""] + [f"- {ln}" for ln in render_mood(mood).splitlines()] + [""]
    out += ["## 화면별", ""]
    out += [f"- {ln}" for ln in render_screens({"screens": scr["screens"], "problem_items": []}).splitlines()] if scr["screens"] else ["- 없음"]
    out += ["", "## 문제 알리기 상위 문항", ""]
    out += [f"- {p['item_id']}: {p['n']}건" for p in scr["problem_items"]] or ["- 없음"]
    out += ["", "## AI 대화 신고", ""]
    if ai["total"]:
        out += [f"- {ai['total']}건: " + " · ".join(f"{REASON_LABELS.get(k, k)} {v}건" for k, v in ai["reasons"].items())]
        for r in sorted((r for r in rows if r.kind == "ai_report"), key=lambda r: r.at)[:MAX_DIGEST_NOTES]:
            out += ["", f"### {_kst(r.at)} · {REASON_LABELS.get(r.reason or '', r.reason or '-')} · {r.item_id or '-'}", "", *("> " + ln for ln in (r.context or "(생성 문장 없음)").splitlines() or [""])]
            if r.body:
                out += ["", f"한 줄: {r.body}"]
    else:
        out.append("- 없음")
    noted = sorted((r for r in rows if r.body and r.kind != "ai_report"), key=lambda r: r.at)
    out += ["", f"## 글이 있는 것 ({min(len(noted), MAX_DIGEST_NOTES)}/{len(noted)}건)", ""]
    for r in noted[:MAX_DIGEST_NOTES]:
        head = f"{_kst(r.at)} · {KIND_LABELS.get(r.kind, r.kind)} · {r.screen or '-'}"
        out += [f"### {head}", "", *("> " + ln for ln in (r.body or "").splitlines() or [""]), ""]
    if not noted:
        out.append("- 없음")
    return "\n".join(out).rstrip() + "\n"


# ---- DB ------------------------------------------------------------------------------------------------------------
async def load_rows(
    maker: async_sessionmaker[AsyncSession],
    provider: StaticKeyProvider,
    *,
    since: datetime | None = None,
    until: datetime | None = None,
    kind: str | None = None,
    limit: int | None = None,
    newest_first: bool = False,
    with_body: bool = False,
) -> list[Row]:
    async with maker() as db:
        q = select(Feedback)
        if since is not None:
            q = q.where(Feedback.created_at >= since)
        if until is not None:
            q = q.where(Feedback.created_at < until)
        if kind:
            q = q.where(Feedback.kind == kind)
        q = q.order_by(Feedback.created_at.desc(), Feedback.id.desc()) if newest_first else q.order_by(Feedback.created_at, Feedback.id)
        if limit:
            q = q.limit(limit)
        found = (await db.execute(q)).scalars().all()
        keys = KeyRing(db, provider)
        out = []
        for f in found:
            body = context = None
            if with_body and f.body_enc is not None:
                try:
                    body = await keys.open(OWNER_FEEDBACK, f.id, "feedback", "body_enc", f.id, f.body_enc)
                except CryptoError:
                    body = UNREADABLE
            if with_body and f.context_enc is not None:
                try:
                    context = await keys.open(OWNER_FEEDBACK, f.id, "feedback", "context_enc", f.id, f.context_enc)
                except CryptoError:
                    context = UNREADABLE
            out.append(Row(f.created_at, f.kind, f.mood, f.reason, f.screen, f.item_id, f.practice_kind, body, context))
        return out


async def write_digest(
    maker: async_sessionmaker[AsyncSession], provider: StaticKeyProvider, day: date, out_dir: Path
) -> tuple[Path, int]:
    start, end = kst_day_bounds(day)
    rows = await load_rows(maker, provider, since=start, until=end, with_body=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"feedback-{day.isoformat()}.md"
    path.write_text(render_digest(day, rows), encoding="utf-8", newline="\n")
    return path, len(rows)


async def purge_expired(maker: async_sessionmaker[AsyncSession], provider: StaticKeyProvider) -> int:
    """보관 기간이 지난 피드백 삭제(처리방침 '최대 1년'). 하루 요약(digest)이 매일 부르므로 스케줄러 한 줄로 같이 지켜진다."""
    async with maker() as db:
        n = await purge_expired_feedback(db, KeyRing(db, provider))
        await db.commit()
    return n


async def run(args: argparse.Namespace, settings: Settings | None = None) -> int:
    settings = settings or Settings()
    settings.validate_runtime()
    engine = make_engine(settings.database_url, pool_size=2, max_overflow=0)
    maker = make_sessionmaker(engine)
    provider = StaticKeyProvider(settings.keks, settings.kek_active)
    try:
        if args.cmd == "recent":
            rows = await load_rows(maker, provider, kind=args.kind, limit=args.n, newest_first=True, with_body=True)
            print("\n".join(recent_line(r) for r in rows) or "아직 피드백이 없어요.")
        elif args.cmd in ("mood", "screens"):
            rows = await load_rows(maker, provider, since=utcnow() - timedelta(days=args.days))
            print(render_mood(mood_summary(rows)) if args.cmd == "mood" else render_screens(screen_summary(rows)))
        elif args.cmd == "ai":
            rows = await load_rows(maker, provider, since=utcnow() - timedelta(days=args.days), kind="ai_report", with_body=True)
            print(render_ai(ai_summary(rows), rows, args.n))
        elif args.cmd == "purge-expired":
            print(f"지운 피드백 {await purge_expired(maker, provider)}건")
        elif args.cmd == "digest":
            gone = await purge_expired(maker, provider)
            day = date.fromisoformat(args.day) if args.day else default_day()
            out_dir = Path(args.out or os.environ.get(DIGEST_ENV) or DEFAULT_DIGEST_DIR)
            path, n = await write_digest(maker, provider, day, out_dir)
            print(f"{path}  {n}건")
            if gone:
                print(f"보관 기간이 지나 지운 피드백 {gone}건")
    finally:
        await engine.dispose()
    return 0


def main(argv: list[str] | None = None, settings: Settings | None = None) -> int:
    ap = argparse.ArgumentParser(prog="liplab_api.tools.feedback")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("recent")
    r.add_argument("--n", type=int, default=20)
    r.add_argument("--kind", choices=("practice", "general", "problem", "ai_report"))
    for name in ("mood", "screens"):
        sub.add_parser(name).add_argument("--days", type=int, default=30)
    a = sub.add_parser("ai")
    a.add_argument("--days", type=int, default=30)
    a.add_argument("--n", type=int, default=20)
    sub.add_parser("purge-expired")
    d = sub.add_parser("digest")
    d.add_argument("--out")
    d.add_argument("--day", help="YYYY-MM-DD (Seoul), default yesterday")
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    except (AttributeError, ValueError):
        pass
    return asyncio.run(run(ap.parse_args(argv), settings))


if __name__ == "__main__":
    raise SystemExit(main())
