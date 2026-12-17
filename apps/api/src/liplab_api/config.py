"""Settings (pydantic-settings, env prefix ``LIPLAB_``).

Secrets come only from the environment or the gitignored ``apps/api/.env``. ``.env.example`` holds placeholders.
"""
from __future__ import annotations

from datetime import datetime

import base64
import binascii
import multiprocessing
import os
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, BaseModel, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

API_ROOT = Path(__file__).resolve().parents[2]  # apps/api
REPO_ROOT = API_ROOT.parents[1]
DEFAULT_ENV_FILE = API_ROOT / ".env"
PLACEHOLDER_MARKERS = ("change-me", "placeholder", "replace-me")
MAX_BODY_BYTES = 2 * 1024 * 1024  # app-wide, declared or streamed (EdgeMiddleware); some routes cap lower


class RateRule(BaseModel):
    """Token bucket: ``burst`` tokens, refilled at ``per_sec`` tokens per second."""

    burst: float
    per_sec: float


# 05-architecture §6.3 (initial values). Keys are "scope"; the subject (ip / user) is chosen by the caller.
DEFAULT_RATE_RULES: dict[str, RateRule] = {
    "anon.default": RateRule(burst=300, per_sec=5),  # requests without credentials, per IP (EdgeMiddleware)
    # Requests that carry a credential (Bearer token or session cookie), EdgeMiddleware: first per presented credential
    # (one account's flood stops at its own bucket), then a per-IP ceiling that grows with the accounts using that IP.
    "edge.cred": RateRule(burst=300, per_sec=5),
    "edge.ip": RateRule(burst=600, per_sec=10),
    "auth.login": RateRule(burst=10, per_sec=1 / 6),
    "auth.signup": RateRule(burst=5, per_sec=1 / 720),
    "auth.oauth": RateRule(burst=20, per_sec=1 / 3),
    "auth.reset": RateRule(burst=5, per_sec=1 / 720),
    "api.read": RateRule(burst=120, per_sec=2),
    "notices.read": RateRule(burst=60, per_sec=1),
    "api.write": RateRule(burst=60, per_sec=1),
    "speaking.score": RateRule(burst=10, per_sec=1 / 6),
    "speaking.score.day": RateRule(burst=300, per_sec=300 / 86400),
    # IP 기준 그물(작업 SEC): 계정을 여러 개 만들어 계정당 한도를 피하는 것을 막는다. 한 집·한 기관이 IP 하나를 같이 써도
    # 넉넉하게(말하기 채점 분당 약 20회, 대화 생성 분당 6회·하루 60회).
    "speaking.score.ip": RateRule(burst=30, per_sec=1 / 3),
    "gen.ip": RateRule(burst=6, per_sec=6 / 60),
    "gen.ip.day": RateRule(burst=60, per_sec=60 / 86400),
    # 정적 파일(deploy/serve.py): 화면·로고는 넉넉히, 3D 얼굴·음성(큰 파일)은 더 좁게. Cloudflare 캐시가 앞에서 대부분 받는다.
    "static.default": RateRule(burst=600, per_sec=20),
    "static.media": RateRule(burst=300, per_sec=3),
    "privacy.export": RateRule(burst=2, per_sec=2 / 86400),
    # Practice-log sync (decision 0006): requests per user, and sessions per user (cost = batch size) so a cold backlog
    # of ~1,000 sessions goes up at once but a client cannot grow storage faster than ~1,000 sessions a day.
    "practice.sync": RateRule(burst=30, per_sec=1 / 6),
    "practice.sync.sessions": RateRule(burst=1000, per_sec=1000 / 86400),
    # Redeeming a link code (decision 0010): every attempt, right or wrong, per user and per IP (a clinic may share one
    # IP). 8 characters of 31 make guessing hopeless at this pace, and a guessed code only opens a request the learner
    # must approve.
    "share.redeem": RateRule(burst=5, per_sec=1 / 120),
    "share.redeem.ip": RateRule(burst=20, per_sec=1 / 60),
    # Support inquiries: anonymous IP 5/hour, signed-in user 20/day
    "support.create.ip": RateRule(burst=5, per_sec=5 / 3600),
    "support.create.email": RateRule(burst=3, per_sec=3 / 86400),  # 로그인 전 문의(/contact): 같은 주소로 하루 3건
    "support.create.user": RateRule(burst=20, per_sec=20 / 86400),
    "support.upload": RateRule(burst=15, per_sec=15 / 3600),
    "support.lookup": RateRule(burst=20, per_sec=1 / 3),
    # 피드백(modules/feedback): 계정당 하루 30건 보내기, 30건 글 붙이기
    "feedback.create": RateRule(burst=30, per_sec=30 / 86400),
    "feedback.edit": RateRule(burst=30, per_sec=30 / 86400),
    # Claude 문장·대화 생성 (modules/gen): 새로 만들 때만 센다(24시간 캐시에서 나가는 건 공짜). 분당 3회, 하루 30회.
    # 실시간 음성(modules/tts): 새로 만들 때만 센다(캐시는 공짜). 분당 20문장, 하루 400문장.
    "tts.minute": RateRule(burst=20, per_sec=20 / 60),
    "tts.day": RateRule(burst=400, per_sec=400 / 86400),
    "gen.minute": RateRule(burst=3, per_sec=3 / 60),
    "gen.day": RateRule(burst=30, per_sec=30 / 86400),
    "gen.minute.exhibit": RateRule(burst=20, per_sec=20 / 60),
    "gen.day.exhibit": RateRule(burst=500, per_sec=500 / 86400),
    # AI 코치(modules/coach): 계정당 분당 6번·하루 30번, IP당 하루 150번(기관 와이파이는 계정 수만큼 늘어남). 넘으면 200 + 정중한 안내.
    "coach.minute": RateRule(burst=6, per_sec=6 / 60),
    "coach.day": RateRule(burst=30, per_sec=30 / 86400),
    "coach.ip.day": RateRule(burst=150, per_sec=150 / 86400),
    # 전시 모드 자동 데모 로그인(POST /auth/demo): IP당 분당 10회
    "auth.demo": RateRule(burst=10, per_sec=10 / 60),
    # 앱 토큰: 로그인·교환은 IP당, 새로고침은 IP당 넉넉히(앱을 켤 때마다 한 번)
    "auth.token": RateRule(burst=20, per_sec=1 / 3),
    "auth.refresh": RateRule(burst=30, per_sec=1 / 2),
    "app.version": RateRule(burst=60, per_sec=1),
    # 랭킹전(작업 RANK): 한 판은 빨라도 20초쯤, 순위표는 화면 열 때마다 1~2번
    "rank.submit": RateRule(burst=10, per_sec=1 / 20),
    "rank.read": RateRule(burst=40, per_sec=1 / 2),
    "auth.email": RateRule(burst=3, per_sec=3 / 3600),  # 확인 메일 다시 보내기: 계정당 시간당 3통
    "auth.email.confirm": RateRule(burst=20, per_sec=1 / 6),
    # 웹 계정 삭제 화면 보내기: IP당 시간당 5회(로그인한 사람만 지울 수 있음)
    "account.delete_request": RateRule(burst=5, per_sec=1 / 720),
    "account.delete_request.email": RateRule(burst=2, per_sec=2 / 86400),
    # 사용 기록(POST /usage/events): IP당 초당 1회(공용 와이파이 여럿), 기기당 10초에 1회(30초 묶음 + 백그라운드 전송), 기기당 하루 4,000건
    "usage.ingest": RateRule(burst=120, per_sec=1),
    "usage.device": RateRule(burst=10, per_sec=1 / 10),
    "usage.device.day": RateRule(burst=4000, per_sec=4000 / 86400),
    "usage.clear": RateRule(burst=5, per_sec=1 / 60),
}

# Per-IP limits that grow with the people behind one address (a school, a welfare centre, an office on one Wi-Fi):
# effective = base x institution factor + n x share, where n = distinct accounts seen authenticated from that IP in the
# last ``ip_activity_window_s`` (an account younger than ``ip_new_account_age_s`` counts ``ip_new_account_weight``, so
# a burst of fresh sign-ups cannot buy a bigger limit), capped at ``ip_share_max_accounts``. Scopes not listed stay fixed.
DEFAULT_IP_SHARES: dict[str, RateRule] = {
    "anon.default": RateRule(burst=30, per_sec=0.5),
    "edge.ip": RateRule(burst=60, per_sec=1),
    "static.default": RateRule(burst=60, per_sec=2),
    "static.media": RateRule(burst=30, per_sec=0.3),
    "speaking.score.ip": RateRule(burst=10, per_sec=1 / 6),
    "gen.ip": RateRule(burst=3, per_sec=3 / 60),
    "gen.ip.day": RateRule(burst=30, per_sec=30 / 86400),
    "coach.ip.day": RateRule(burst=30, per_sec=30 / 86400),
    "auth.login": RateRule(burst=2, per_sec=1 / 30),
    "auth.token": RateRule(burst=2, per_sec=1 / 30),
    "auth.refresh": RateRule(burst=3, per_sec=1 / 20),
    "auth.oauth": RateRule(burst=2, per_sec=1 / 30),
    "auth.signup": RateRule(burst=0.5, per_sec=1 / 3600),
    "auth.reset": RateRule(burst=0.5, per_sec=1 / 3600),
    "share.redeem.ip": RateRule(burst=1, per_sec=1 / 300),
    "support.create.ip": RateRule(burst=1, per_sec=1 / 3600),
    "support.lookup": RateRule(burst=2, per_sec=1 / 30),
    "notices.read": RateRule(burst=6, per_sec=0.1),
    "app.version": RateRule(burst=6, per_sec=0.1),
}


def _default_db_url() -> str:
    return f"sqlite+aiosqlite:///{(API_ROOT / 'var' / 'dev.db').as_posix()}"


def resolve_api_path(p: str) -> Path:
    """Absolute paths as given; relative ones are taken from apps/api (not the current folder)."""
    path = Path(p)
    return path if path.is_absolute() else API_ROOT / path


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="LIPLAB_",
        env_file=DEFAULT_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # No default (security review M2): a deploy that forgets LIPLAB_ENV must not quietly run as dev. validate_runtime
    # refuses to start without it; dev tooling (dev.py) writes LIPLAB_ENV=dev into the gitignored .env.
    env: Literal["dev", "test", "prod"] | None = None
    database_url: str = Field(default_factory=_default_db_url)

    # Field encryption (§6.4). KEKs are 32 bytes, base64url. Up to four versions can be loaded at once for rotation.
    kek_active: str = "v1"
    kek_v1: SecretStr | None = None
    kek_v2: SecretStr | None = None
    kek_v3: SecretStr | None = None
    kek_v4: SecretStr | None = None
    bidx_key: SecretStr | None = None  # HMAC key for the email blind index
    ip_hmac_key: SecretStr | None = None  # HMAC key for audit-log IPs
    dev_keys: bool = False  # set by dev tooling when it generated the keys; allowed only with LIPLAB_ENV=dev

    # HTTP
    cors_origins: list[str] = ["http://127.0.0.1:5173", "http://localhost:5173"]
    same_origins: list[str] = ["http://127.0.0.1:8000", "http://localhost:8000"]
    trusted_ip_header: str | None = None  # e.g. "fly-client-ip" behind a trusted proxy; never X-Forwarded-For
    max_body_bytes: int = MAX_BODY_BYTES
    # 느린 요청(slowloris) 방어(작업 SEC): 본문 조각 사이가 body_idle_s 넘게 비거나, 본문 전체가 body_total_s 안에 다 오지
    # 않으면 408. 큰 업로드(문의 그림 5MB)를 느린 폰 회선으로 올려도 되는 값.
    body_idle_s: float = 15.0
    body_total_s: float = 60.0
    # API 동시 처리 상한(프로세스 1개 기준): 넘으면 기다리게 두지 않고 503 SERVER_BUSY + Retry-After. 0이면 끔.
    max_inflight: int = 128
    # 사용 기록 기기 소유 증명(RED 2026-12-15, U1): 기기 키가 없는 옛 앱의 '내 기록 지우기'(기기 id만)는 이 시각까지만
    # 받고 그 뒤 거부한다(그때쯤 앱이 업데이트됨). None이면 유예 무기한(배포 때 '지금+7일'로 설정). 키가 등록된 기기는 항상 키 일치 필요.
    usage_keyless_clear_until: datetime | None = None

    # Sessions (§6.1)
    cookie_secure: bool = True
    session_idle_days: int = 7
    session_absolute_days: int = 30
    max_sessions_per_user: int = 5
    login_lock_attempts: int = 5  # per account and network (IPv4 address or IPv6 /64)
    login_lock_account_attempts: int = 50  # per account from anywhere: the backstop against spread-out guessing
    login_lock_window_s: int = 900

    # argon2id (§6.1: m=19MiB, t=2, p=1, four hashes at once)
    argon2_time_cost: int = 2
    argon2_memory_kib: int = 19456
    argon2_parallelism: int = 1
    hash_concurrency: int = 4

    # Limits (§6.3)
    rate_limits: dict[str, RateRule] = Field(default_factory=lambda: dict(DEFAULT_RATE_RULES))
    # Elastic per-IP limits (DEFAULT_IP_SHARES above) and the institution list (docs/ops/institution-ips.md).
    ip_shares: dict[str, RateRule] = Field(default_factory=lambda: dict(DEFAULT_IP_SHARES))
    ip_activity_window_s: float = 900.0
    ip_share_max_accounts: int = 300
    ip_new_account_age_s: float = 86400.0
    ip_new_account_weight: float = 0.2
    # A text file of "CIDR [factor] [# name]" lines (the owner keeps it; reloaded when it changes, no restart).
    # Listed networks get every per-IP base limit multiplied by the factor (default ``institution_factor``).
    institution_ips_file: str | None = None
    institution_factor: float = 20.0
    scorer_workers: int = 2
    scorer_queue: int = 8
    # How many API processes this deployment runs (uvicorn/gunicorn workers). Limits, the scoring gate, the argon2
    # semaphore and per-learner locks live in process memory, so production refuses more than one (security review M3)
    # until a shared backend exists. WEB_CONCURRENCY (what uvicorn and gunicorn read) counts too.
    workers: int = 1

    # 문장·대화 생성(Claude). 키는 환경변수 ANTHROPIC_API_KEY(또는 apps/api/.env)에서만 읽고 어디에도 쓰지 않는다.
    anthropic_api_key: SecretStr | None = Field(
        default=None, validation_alias=AliasChoices("anthropic_api_key", "ANTHROPIC_API_KEY")
    )
    gen_model: str = "claude-sonnet-5-5"
    gen_fallback_model: str = "claude-haiku-5-5"
    gen_timeout_s: float = 20.0  # 전체 한도(대체 모델 시도까지 합쳐서)
    gen_cache_ttl_s: int = 24 * 3600

    # 대화 생성(Claude). 키는 환경변수 ANTHROPIC_API_KEY(또는 apps/api/.env)에서만 읽고 어디에도 쓰지 않는다.
    anthropic_api_key: SecretStr | None = Field(
        default=None, validation_alias=AliasChoices("anthropic_api_key", "ANTHROPIC_API_KEY")
    )
    gen_model: str = "claude-sonnet-5-5"
    gen_fallback_model: str = "claude-haiku-5-5"
    gen_timeout_s: float = 20.0  # 대체 모델 시도까지 합친 전체 한도
    gen_cache_ttl_s: int = 24 * 3600

    # AI 코치(modules/coach). 비용 우선: 가장 싼 최신 Haiku, 생각 깊이 low. 같은 ANTHROPIC_API_KEY 를 쓴다(없으면 규칙 추천으로 대체).
    coach_model: str = "claude-haiku-5-5"
    coach_effort: str = "low"
    coach_max_tokens: int = 1500
    coach_timeout_s: float = 15.0  # 다시 묻기까지 합친 전체 한도
    coach_concurrency: int = 4  # 전체 동시 호출 상한(넘으면 '잠시 뒤에')

    # 앱(Capacitor) 로그인: 짧은 접근 토큰 + 돌려 쓰는 새로고침 토큰. 웹은 쿠키 그대로.
    access_token_ttl_s: int = 15 * 60
    refresh_idle_days: int = 30  # 새로고침 토큰이 안 쓰이고 버틸 수 있는 날수(쓸 때마다 새로 받는다)
    app_session_days: int = 90  # 앱 기기 로그인의 절대 만료(그 뒤엔 다시 로그인)
    app_origins: list[str] = ["capacitor://localhost", "https://localhost"]  # CORS: 앱 화면 주소
    app_deeplink: str = "kr.liplab.app://auth/callback"  # 소셜 로그인이 앱으로 돌아오는 주소(고정, 클라이언트가 못 바꿈)

    # 앱 버전 확인(GET /app/version): 이 아래 버전은 "업데이트해 주세요"
    app_min_version: str = "0.0.0"
    app_latest_version: str = "0.0.0"
    app_store_url_ios: str = ""
    app_store_url_android: str = ""

    # 오류 수집(Sentry 호환 DSN). 비어 있으면 아무것도 보내지 않는다. 내용·사용자 정보는 걸러 보낸다.
    error_dsn: SecretStr | None = None
    error_sample_rate: float = 1.0

    # PostgreSQL 연결 풀(요청이 연결을 못 얻으면 pool_timeout_s 뒤 503). 합(풀+넘침)은 DB가 내줄 수 있는 연결보다
    # 작게: 집 서버 max_connections 40 - 예약 3 = 37, 그중 이주·도구·백업 몫 7을 남겨 30(보안 점검 #22).
    db_pool_size: int = 15
    db_max_overflow: int = 15
    db_pool_timeout_s: float = 10.0

    # 메일: console(기본, 밖으로 안 나감) | smtp | ses | resend. 키가 없으면 console로 동작한다.
    mail_backend: Literal["console", "smtp", "ses", "resend"] = "console"
    mail_from: str = "립랩 <noreply@liplab.invalid>"
    mail_reply_to: str | None = None
    mail_timeout_s: float = 8.0
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: SecretStr | None = None
    smtp_starttls: bool = True
    ses_region: str = "ap-northeast-2"  # SES는 SMTP 인터페이스로 보낸다(user/password는 SES SMTP 자격)
    resend_api_key: SecretStr | None = None
    public_base_url: str = "http://127.0.0.1:8000"  # 메일 속 링크의 서버 주소(운영은 https)
    email_token_ttl_h: int = 24

    # 채점기 분리·대기: 채점기가 다른 기계에 있으면 LIPLAB_SCORER_URL을 그쪽으로(scorer_client). 여기는 API 쪽 대기 한도.
    scorer_ready_wait_s: float = 4.0  # 채점기가 읽는 중이면 이만큼만 기다렸다가 "참고 점수 없음"으로 답한다
    scoring_wait_s: float = 6.0  # 채점 자리(동시 채점 수 제한)를 기다리는 최대 시간, 넘으면 503 + Retry-After

    # 실시간 음성(작업 TTSFIX): 집 서버의 Ming TTS 서버 주소(LIPLAB_TTS_URL, 127.0.0.1). 없으면 POST /tts 는 503.
    tts_url: str | None = None
    tts_cache_dir: str = "var/tts-cache"
    tts_cache_max_mb: int = 512
    tts_timeout_s: float = 30.0
    tts_wait_s: float = 8.0  # 앞사람 생성이 끝나길 기다리는 최대 시간

    # 공지 사진 폴더(작업 NOTICE): 운영자 도구가 넣고 serve.py 가 /notice-img/ 로 내준다. 상대 경로는 apps/api 기준.
    # desk 는 home.env 의 LIPLAB_NOTICE_IMAGES_DIR(C:\liplab-server\notice-img).
    notice_images_dir: str = "var/notice-img"

    # 전시 모드(작업 EXH): true일 때만 POST /auth/demo가 열린다(꺼져 있으면 404). 배포 설정 LIPLAB_EXHIBIT_DEMO.
    exhibit_demo: bool = False
    # 데모 사용자만의 문장 생성(gen) 하루 한도. gen 모듈에서 읽어 쓴다(보고서 참고).
    exhibit_gen_daily_limit: int = 500

    # Product
    # Dev/test payment provider (HMAC-signed JSON webhooks). Only with env dev/test; prod refuses to start with it.
    billing_dev_secret: SecretStr | None = None
    # OAuth 2.0 social login providers (secrets from env only; never printed or committed)
    oauth_kakao_client_id: str | None = None
    oauth_kakao_client_secret: SecretStr | None = None
    # Kakao consent items. Default asks for the nickname only: an app that is not a Kakao Biz app has no account_email
    # consent. Add it ("profile_nickname account_email") with LIPLAB_OAUTH_KAKAO_SCOPE once the app has the permission.
    oauth_kakao_scope: str = "profile_nickname"
    oauth_naver_client_id: str | None = None
    oauth_naver_client_secret: SecretStr | None = None
    oauth_google_client_id: str | None = None
    oauth_google_client_secret: SecretStr | None = None
    oauth_apple_client_id: str | None = None
    oauth_apple_client_secret: SecretStr | None = None
    oauth_dev_provider: bool = False  # allowed only with LIPLAB_ENV=dev; refused in prod/test
    oauth_state_ttl_s: int = 600  # 10 minutes
    oauth_app_base: str = "/design-lab/round5/web/"
    beta_all_free: bool = True  # seeds the DB feature flag on first start (06-monetization §6.2)
    content_dir: Path = REPO_ROOT / "packages" / "content"
    deletion_grace_days: int = 7
    support_retention_days: int = 365 * 3  # 3 years default retention for support tickets
    support_email: str = "namyunsu1001@naver.com"  # 운영자가 직접 회신하는 지원 메일(서버는 메일을 보내지 않아요). 운영 명령·/contact 안내에 써요. LIPLAB_SUPPORT_EMAIL
    # Retention the privacy policy promises (jobs/retention.py, run hourly by the desk task LIPLAB-maintenance).
    audit_retention_days: int = 365  # security audit log
    deletion_request_retention_days: int = 365  # web "delete my account" requests
    usage_keep_days: int = 395  # usage events (LOG): 13 months raw, then day totals without ids
    job_retention_days: int = 90  # finished background jobs
    # 보안 카운터(security/seclog.py): 막힌·이상 요청 시간별 표. 하루 요약(tools/seclog.py)이 기준선을 넘으면 ALERT 줄을 남긴다.
    seclog_retention_days: int = 90  # security_counters 보관
    seclog_flush_s: float = 300.0  # 메모리 카운터를 DB 표에 더해 쓰는 간격(5분 단위 경계에 맞춤, 강제 종료로 잃는 몫의 위)
    seclog_alert_rate_limited_per_hour: int = 500  # 한 시간에 429 가 이만큼이면 ALERT
    seclog_alert_ips_per_hour: int = 200  # 한 시간에 막힌·이상 요청을 낸 서로 다른 IP 가 이만큼이면 ALERT
    seclog_alert_probe_per_hour: int = 200  # 한 시간에 없는 경로 탐색이 이만큼이면 ALERT
    support_token_days: int = 30  # anonymous lookup link TTL
    feedback_retention_days: int = 365  # 피드백(답이 필요 없는 의견) 보관 기간
    stale_session_hours: int = 2
    review_daily_cap: int = 20

    # ---- derived -------------------------------------------------------------------------------------------
    @property
    def keks(self) -> dict[str, bytes]:
        out: dict[str, bytes] = {}
        for version in ("v1", "v2", "v3", "v4"):
            secret = getattr(self, f"kek_{version}")
            if secret is not None and secret.get_secret_value():
                out[version] = decode_key(secret.get_secret_value())
        return out

    @property
    def bidx_key_bytes(self) -> bytes:
        return decode_key(_required(self.bidx_key, "LIPLAB_BIDX_KEY"))

    @property
    def ip_hmac_key_bytes(self) -> bytes:
        return decode_key(_required(self.ip_hmac_key, "LIPLAB_IP_HMAC_KEY"))

    @property
    def cookie_name(self) -> str:
        # __Host- requires Secure, Path=/ and no Domain. Plain-http dev without Secure falls back to lp_sid.
        return "__Host-lp_sid" if self.cookie_secure else "lp_sid"

    def missing_secrets(self) -> list[str]:
        """Names of secrets that are missing or malformed. Values are never included."""
        problems: list[str] = []
        try:
            keks = self.keks
        except ValueError:
            keks = {}
            problems.append("LIPLAB_KEK_V* (malformed)")
        if self.kek_active not in keks:
            problems.append(f"LIPLAB_KEK_{self.kek_active.upper()}")
        for name, secret in (("LIPLAB_BIDX_KEY", self.bidx_key), ("LIPLAB_IP_HMAC_KEY", self.ip_hmac_key)):
            if secret is None or not secret.get_secret_value():
                problems.append(name)
                continue
            try:
                decode_key(secret.get_secret_value())
            except ValueError:
                problems.append(f"{name} (malformed)")
        return problems

    def process_count(self) -> int:
        """The larger of LIPLAB_WORKERS and WEB_CONCURRENCY; 2 when this already is a multiprocessing worker."""
        declared = [self.workers]
        raw = os.environ.get("WEB_CONCURRENCY", "").strip()
        if raw.isdigit():
            declared.append(int(raw))
        if multiprocessing.parent_process() is not None:  # uvicorn --workers N (N > 1) or --reload spawns children
            declared.append(2)
        return max(declared)

    def validate_runtime(self) -> None:
        """Refuse to start on settings that would quietly weaken the defences (§6.5, security review M2/M3).

        Every env: keys present and well-formed; LIPLAB_ENV set explicitly; no ``*`` CORS origin (with credentials
        Starlette would reflect any origin); dev keys only with LIPLAB_ENV=dev.
        prod: no placeholder keys, Secure cookies, https origins only, no dev payment provider, one process."""
        problems = self.missing_secrets()
        if self.env is None:
            problems.append("LIPLAB_ENV must be set to dev, test or prod")
        if self.dev_keys and self.env != "dev":
            problems.append("LIPLAB_DEV_KEYS is only allowed with LIPLAB_ENV=dev")
        if self.oauth_dev_provider and self.env != "dev":
            problems.append("LIPLAB_OAUTH_DEV_PROVIDER is only allowed with LIPLAB_ENV=dev")
        if any(o.strip() == "*" for o in (*self.cors_origins, *self.app_origins)):
            problems.append("LIPLAB_CORS_ORIGINS and LIPLAB_APP_ORIGINS must list origins, not '*'")
        if self.mail_backend == "smtp" and not self.smtp_host:
            problems.append("LIPLAB_SMTP_HOST is required when LIPLAB_MAIL_BACKEND=smtp")
        if self.mail_backend == "ses" and not (self.smtp_user and self.smtp_password):
            problems.append("LIPLAB_SMTP_USER and LIPLAB_SMTP_PASSWORD (SES SMTP credentials) are required for ses")
        if self.mail_backend == "resend" and not (self.resend_api_key and self.resend_api_key.get_secret_value()):
            problems.append("LIPLAB_RESEND_API_KEY is required when LIPLAB_MAIL_BACKEND=resend")
        if self.env == "prod" and not self.public_base_url.lower().startswith("https://"):
            problems.append("LIPLAB_PUBLIC_BASE_URL must be https:// in prod (mail links)")
        if not self.app_deeplink.endswith("://auth/callback") or "://" not in self.app_deeplink:
            problems.append("LIPLAB_APP_DEEPLINK must look like kr.liplab.app://auth/callback")
        if self.env == "prod":
            for name in (
                "kek_v1", "kek_v2", "kek_v3", "kek_v4", "bidx_key", "ip_hmac_key",
                "oauth_kakao_client_secret", "oauth_naver_client_secret",
                "oauth_google_client_secret", "oauth_apple_client_secret",
            ):
                secret = getattr(self, name)
                if secret is not None and any(m in secret.get_secret_value().lower() for m in PLACEHOLDER_MARKERS):
                    problems.append(f"LIPLAB_{name.upper()} is a placeholder")
            if not self.cookie_secure:
                problems.append("LIPLAB_COOKIE_SECURE must be true in prod")
            insecure = [o for o in (*self.cors_origins, *self.same_origins) if not o.strip().lower().startswith("https://")]
            if insecure:
                problems.append("LIPLAB_CORS_ORIGINS and LIPLAB_SAME_ORIGINS must be https:// origins in prod")
            if self.billing_dev_secret is not None and self.billing_dev_secret.get_secret_value():
                problems.append("LIPLAB_BILLING_DEV_SECRET must not be set in prod")
            if self.process_count() > 1:
                problems.append(
                    "LIPLAB_WORKERS / WEB_CONCURRENCY must be 1 in prod: rate limits, locks and the scoring gate are "
                    "in process memory (run one process per instance, and one instance, until a shared backend exists)"
                )
        if problems:
            raise RuntimeError("LIPLAB API cannot start; fix these settings: " + ", ".join(problems))


def _required(secret: SecretStr | None, name: str) -> str:
    if secret is None or not secret.get_secret_value():
        raise RuntimeError(f"{name} is not set")
    return secret.get_secret_value()


def decode_key(value: str) -> bytes:
    """Decode a 32-byte base64url key (padding optional)."""
    raw = value.strip()
    try:
        key = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))
    except (binascii.Error, ValueError) as exc:  # pragma: no cover - message only
        raise ValueError("key is not base64url") from exc
    if len(key) != 32:
        raise ValueError("key must be 32 bytes")
    return key


def encode_key(key: bytes) -> str:
    return base64.urlsafe_b64encode(key).decode().rstrip("=")
