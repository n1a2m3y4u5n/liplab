"""App factory. Run with ``uvicorn liplab_api.main:create_app --factory`` (see dev.py)."""
from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute

from . import __version__
from .config import Settings
from .db import make_engine, make_sessionmaker
from .errors import install_handlers
from .appinfo import router as app_router
from .health import router as health_router
from .modules.attempts.router import router as attempts_router
from .modules.auth.router import router as auth_router
from .modules.content.loader import load_pack, sync_to_db
from .modules.content.router import router as content_router
from .modules.billing.router import router as billing_router
from .modules.entitlements.router import router as entitlements_router
from .modules.entitlements.service import seed_flags
from .modules.feedback.router import router as feedback_router
from .modules.gen.router import router as gen_router
from .modules.coach.router import router as coach_router
from .modules.tts.router import router as tts_router
from .modules.hearing.router import router as hearing_router
from .modules.learners.router import router as learners_router
from .modules.notices.router import router as notices_router
from .modules.practice.router import router as practice_router
from .modules.rank.router import router as rank_router
from .modules.reviewstate.router import router as reviewstate_router
from .modules.privacy.router import router as privacy_router
from .modules.privacy.web_delete import page_router as account_delete_page
from .modules.review.router import router as review_router
from .modules.homework.router import router as homework_router
from .modules.sharing.router import router as sharing_router
from .modules.support.router import router as support_router
from .modules.speaking.router import analyze
from .modules.speaking.router import router as speaking_router
from .modules.training.router import router as training_router
from .modules.training.service import KeyedLocks
from .modules.usage.router import router as usage_router
from .observability import init_error_reporting
from .modules.legal.contact import router as contact_page
from .modules.legal.pages import router as legal_pages
from .webpages import router as web_pages
from .security import logging as security_logging
from .security.audit import AuditWriter
from .security.concurrency import ScoringGate
from .security.crypto import StaticKeyProvider
from .security.edge import CorsCredentialsTidy, EdgeMiddleware
from .security.passwords import Passwords
from .security.seclog import SecurityCounters
from .security.ratelimit import Institutions, IpActivity, TokenBucketLimiter

API_PREFIX = "/api/v1"


def _operation_id(route: APIRoute) -> str:
    """operationId = module_action (05 §3.2)."""
    tag = route.tags[0] if route.tags else "api"
    return route.name if route.name.startswith(f"{tag}_") else f"{tag}_{route.name}"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with app.state.sessionmaker() as db:
        await sync_to_db(db, app.state.content)
        await seed_flags(db, app.state.settings.beta_all_free)
    flusher = asyncio.create_task(app.state.seclog.run(app.state.sessionmaker, app.state.settings.seclog_flush_s))
    yield
    flusher.cancel()
    try:  # 보안 카운터: 끝난 시간뿐 아니라 지금 시간 몫까지 마지막으로 DB 에 쓴다(실패해도 종료를 막지 않는다)
        await app.state.seclog.flush(app.state.sessionmaker, final=True)
    except Exception:  # noqa: BLE001
        pass
    await app.state.engine.dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    # The app never makes or writes keys itself (security review M2): dev.py does that for local development only.
    settings = settings or Settings()
    settings.validate_runtime()
    security_logging.install()
    init_error_reporting(settings)

    docs = settings.env in ("dev", "test")  # API docs are closed in production (05 §6.7)
    app = FastAPI(
        title="LIPLAB API",
        version=__version__,
        openapi_url=f"{API_PREFIX}/openapi.json" if docs else None,
        docs_url=f"{API_PREFIX}/docs" if docs else None,
        redoc_url=None,
        lifespan=lifespan,
        generate_unique_id_function=_operation_id,
    )
    engine = make_engine(settings.database_url, settings.db_pool_size, settings.db_max_overflow, settings.db_pool_timeout_s)
    sessionmaker = make_sessionmaker(engine)
    app.state.settings = settings
    app.state.engine = engine
    app.state.sessionmaker = sessionmaker
    app.state.key_provider = StaticKeyProvider(settings.keks, settings.kek_active)
    app.state.limiter = TokenBucketLimiter(settings.rate_limits)
    app.state.ip_activity = IpActivity(settings.ip_activity_window_s, settings.ip_new_account_age_s, settings.ip_new_account_weight)
    app.state.institutions = Institutions(settings.institution_ips_file, settings.institution_factor)
    app.state.passwords = Passwords(
        settings.argon2_time_cost, settings.argon2_memory_kib, settings.argon2_parallelism, settings.hash_concurrency
    )
    app.state.scoring_gate = ScoringGate(settings.scorer_workers, settings.scorer_queue)
    app.state.audit = AuditWriter(sessionmaker, settings.ip_hmac_key_bytes)
    app.state.seclog = SecurityCounters(settings.ip_hmac_key_bytes)  # 막힌·이상 요청 카운터, 한 시간에 한 번 DB 로
    app.state.session_locks = KeyedLocks()
    app.state.practice_locks = KeyedLocks()  # one practice-log batch at a time per learner
    app.state.user_locks = KeyedLocks()  # count-then-insert per account: learner profiles, therapist seats
    app.state.speaking_analyzer = analyze
    app.state.dev_oauth_codes = {}
    app.state.oauth_exchanger = None
    app.state.content = load_pack(settings.content_dir)

    install_handlers(app)
    app.add_middleware(EdgeMiddleware, docs_prefix=f"{API_PREFIX}/docs")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[*settings.cors_origins, *settings.app_origins],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Authorization", "Idempotency-Key", "X-Liplab-Device", "X-Liplab-Platform-Version"],
        expose_headers=["Retry-After", "X-Request-ID", "Content-Disposition"],
        max_age=600,
    )
    # Outermost: tidy away a lone Access-Control-Allow-Credentials when CORS rejected the origin (no ACAO).
    app.add_middleware(CorsCredentialsTidy)

    api = APIRouter(prefix=API_PREFIX)
    for router in (
        health_router, app_router, auth_router, learners_router, hearing_router, content_router, training_router, review_router,
        speaking_router, entitlements_router, billing_router, privacy_router, practice_router, sharing_router,
        homework_router, support_router, feedback_router, gen_router, coach_router, tts_router, notices_router, reviewstate_router, attempts_router, usage_router, rank_router,
    ):
        api.include_router(router)
    app.include_router(api)
    for pages in (account_delete_page, web_pages, legal_pages, contact_page):  # public pages outside /api/v1
        app.include_router(pages)
    return app
