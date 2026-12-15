# LIPLAB API (`apps/api`)

FastAPI 서버다. 설계 근거는 `docs/01-strategy/05-architecture.md`(§3 모듈, §4 데이터, §5 적응 엔진, §6 보안), 이용권은 `06-monetization.md`, 학습 규칙은 `02-learning-design.md`를 따른다.
개발은 localhost에서만 한다. 배포 설정은 없다.

## 실행

```powershell
cd apps\api
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install --no-binary sqlalchemy -r requirements.txt   # Smart App Control: SQLAlchemy는 소스 빌드
.\run_dev.ps1            # = .venv\Scripts\python dev.py
```

`dev.py`가 하는 일:
1. `LIPLAB_ENV`가 비었거나 `dev`이고 DB가 로컬 SQLite일 때만 진행한다(아니면 멈춘다). `apps/api/.env`(gitignore)에 개발용 키(`LIPLAB_KEK_V1`, `LIPLAB_BIDX_KEY`, `LIPLAB_IP_HMAC_KEY`)가 없으면 만들고 `LIPLAB_ENV=dev`, `LIPLAB_DEV_KEYS=true`를 적는다. 값은 출력하지 않는다. 앱(`create_app`)은 키를 만들지 않는다.
2. `var/dev.db`(SQLite, gitignore)에 Alembic 마이그레이션을 적용한다.
3. uvicorn을 `127.0.0.1:8000`에 띄운다(`--limit-concurrency 200`, 자동 재시작; 끄려면 `--no-reload`).

- 상태: http://127.0.0.1:8000/api/v1/health
- 문서: http://127.0.0.1:8000/api/v1/docs, 스키마: `/api/v1/openapi.json`(운영에서는 둘 다 닫힘)
- CORS 허용: `http://127.0.0.1:5173`, `http://localhost:5173`(Vite)
- 설정은 모두 `LIPLAB_` 환경변수다. 목록은 `.env.example`(자리표시자만)과 `src/liplab_api/config.py`.
- `LIPLAB_ENV`(dev·test·prod)는 꼭 정해야 한다. 기본값이 없어서 빠지면 시작하지 않는다. 운영 시작 검사는 `Settings.validate_runtime`에 있다(https origin, `*` CORS 거부, dev 키·dev 결제 비밀 거부, 프로세스 1개).

## 시험

```powershell
.venv\Scripts\python -m pytest
```

시험은 매번 임시 SQLite 파일과 일회용 키로 새 앱을 띄운다(개발용 `.env`를 읽지 않음). 다루는 범위:

| 파일 | 내용 |
|---|---|
| `test_auth.py` | 가입·로그인·로그아웃, argon2id, 세션 5개 상한, Bearer는 네이티브만, 유휴·절대 만료, 보호자·자녀, 남의 학습자는 404 |
| `test_csrf.py` | Origin·`X-CSRF-Token`·비단순 Content-Type 3중 검사, 로그인 CSRF |
| `test_ratelimit.py` | 토큰 버킷(IP·사용자·경로), 로그인 잠금 (계정, 네트워크)·계정 전체(DB 원자 갱신), 본문 상한(선언·chunked, 인증 전), 채점 세마포어, 로그에 비밀번호·이메일 없음 |
| `test_encryption.py` | DB 파일(+WAL) 원시 바이트에 평문 없음, 위·변조 검출, KEK 회전 후 옛 KEK 제거, 학습자 삭제 = DEK 파기 |
| `test_profile.py` | 청력 프로필, 건강정보 별도 동의(철회 시 건강 필드 삭제), 밴드 = `estimateBand`, 소리 체크 |
| `test_training.py` | 계획, 다음 문항, 서버 채점, 힌트 사다리, 소리만 재확인, 복습 카드, 멱등성, 동시 시작 1개, 마치기·진척 |
| `test_speaking.py` | WAV 검증(RIFF·16 kHz 모노·1 MB·15 s·잘림), 415/413, 사용자 한도, 503 |
| `test_speaking_scorer.py` | 참고 점수: 게이트 안에서 채점기 호출, 문장 없으면 `scorer: null`, 80자 초과 422, 채점기 꺼짐·느림·바쁨·이상한 응답 → 오류 없이 `abstain`, 응답 필드 화이트리스트, 로그에 문장·점수·토큰 없음 |
| `test_entitlements.py` | 베타 전부 열림, '막혔을' 횟수, 베이직 제한, 유료 부여, 베타 종료 유예, 항상 무료 경로에 이용권 의존성 없음 |
| `test_privacy.py` | JSON 내보내기, 재인증 삭제·유예·복구, 정리 작업(키 파기), 감사 로그 해시 사슬 위조 검출 |
| `test_practice_log.py` | 연습 기록 동기화(결정 0006): 왕복, created·duplicate·conflict, 422 필드 경로(값 미노출) 40여 경우, 경계값, 커서 페이지, 남의 학습자 404·보호자, 요청·세션 수 한도, 본문 상한(선언·스트림), CSRF, 저장 암호화·감사 로그(개수만), 내보내기·삭제, 서버 숙달 = 웹 벡터(독화 세션 제외) |
| `test_engine_vectors.py` · `test_engine_anchors.py` · `test_engine_simulation.py` | 공유 벡터 재현, 손계산 값, 가상 청취자(확인 시드 1) |
| `test_usage.py` | 사용 기록(`docs/ops/usage-log.md`): 체험 사용자(기기 id)·로그인 학습자 연결(CSRF가 안 맞아도 체험으로), 닫힌 목록(모르는 이벤트·키·긴 값·따옴표·`@` 거절, 오류 문장 정리), '오류만' 수준, 오래된·미래 시각, 크기·개수·기기별·하루 한도, 내 기록 지우기, 내보내기, 계정 삭제 때 같은 기기 체험 이벤트까지 삭제, 집계 도구·13개월 정리 |
| `test_practice_digest.py` | 연습 기록 다이제스트: 어떤 도착 순서로든 전체 계산과 같음, 1,000세션에서 읽기 복호화가 상수, 옛 기록·늦은 세션 재구성 1회, 봉인·삭제 |
| `test_security_review.py` | 보안 검토(2026-12-09) 회귀: 보는 사람 내보내기, 동시 요청에도 지켜지는 하루 채점·프로필 한도, `comm_mode` 봉인, IPv6 /64·LRU 한도, 감사 사슬 두 writer |
| `test_migrations.py` · `test_openapi.py` · `test_headers.py` · `test_devkeys.py` | 마이그레이션 = 모델, openapi.json 최신, 보안 헤더·CORS·운영 문서 닫힘·운영 키 거부·`LIPLAB_ENV` 필수·운영 https·프로세스 1개, 개발 키 생성 |

## 스크립트

| 명령 | 하는 일 |
|---|---|
| `.venv\Scripts\python scripts\export_openapi.py` | `openapi.json` 재생성(시험이 최신인지 검사) |
| `.venv\Scripts\python scripts\gen_engine_vectors.py` | `packages/content/engine-vectors/*.json` 재생성(엔진 동작을 일부러 바꿀 때만, `ENGINE_VERSION`도 올림) |
| `node _tools/sync/gen-practice-vectors.mjs` (저장소 루트, `_tools/`는 gitignore라 로컬 전용) | `tests/fixtures/practice_mastery_vectors.json` 재생성: 웹 `practice.ts`의 `phonemeMastery`를 직접 실행한 결과(웹 숙달 규칙을 일부러 바꿀 때만) |
| `node _tools/sync/e2e-sync.mjs` (저장소 루트) | Vite(5173, `/api` 프록시)와 이 API를 띄운 상태에서 가입 → 자동 백업 → 새 브라우저 로그인 → 복원 확인 |
| `.venv\Scripts\python scripts\rotate_kek.py` | `LIPLAB_KEK_V2` 추가 + `LIPLAB_KEK_ACTIVE=v2` 뒤 실행: DEK만 다시 감쌈, 감사 로그 기록 |
| `$env:PYTHONPATH="src"; .venv\Scripts\python -m liplab_api.jobs` | 때가 된 작업 실행(유예 끝난 계정 정리) |

## 모듈 지도

```
src/liplab_api/
  main.py           앱 팩토리(미들웨어 순서: CORS → Edge → 라우터), /api/v1, lifespan(콘텐츠 적재·플래그 시드)
  config.py         Settings(LIPLAB_*), 비밀값 검사, 요청 한도 기본값
  db.py ids.py      async 엔진(SQLite 개발 / Postgres 호환), UTC 시각형, UUIDv7, KST 날짜
  errors.py         RFC 9457 problem+json, 오류 코드
  deps.py           세션 해석(쿠키=웹, Bearer=네이티브), CSRF, 사용자 한도, Ctx
  devkeys.py health.py
  security/         crypto(AES-256-GCM, 봉투), keyring(DEK·파기·KEK 회전), passwords(argon2id), csrf,
                    ratelimit(토큰 버킷, IPv6 /64, LRU), concurrency(채점 세마포어), audit(해시 사슬, prev_hash UNIQUE),
                    edge(헤더·본문 상한(선언·스트림)·IP 한도, read_capped), logging(가림)
  modules/
    auth            가입·로그인·복구, 세션 목록·폐기, 계정 잠금
    learners        학습자(본인·자녀), require_learner
    hearing         청력 프로필(암호화·버전), 소리 체크, 밴드
    content         콘텐츠 팩 적재·검증·DB 반영
    training        세션 계획·다음 문항·시도(서버 채점)·마치기·진척
    practice        기기 연습 기록 백업(추가 전용·멱등, 시행 묶음 암호화), 복원 페이지, 받은 시행으로 숙달 재계산(derive.py = 웹 practice.ts),
                    학습자별 다이제스트(digest.py: 진도·공유 보기·숙제 진척을 복호화 1번으로)
    adaptive        engine/(elo, select, staircase, ladder, mastery, fatigue, bands, review) + 저장(능력·계단·혼동)
    review          FSRS 카드·복습
    speaking        녹음 검증·수준 측정, 참고 점수(로컬 채점기 apps/scorer 호출, scorer_client.py, 결정 0008)
    entitlements    키·플랜, beta_all_free, require_entitlement, 막혔을 횟수, 베타 종료
    privacy         동의, 내보내기, 삭제·정리
  jobs/             작업 테이블, 실행기(account.purge)
alembic/            마이그레이션(0001 초기 스키마, 0002 연습 기록 동기화, 0003 사용 횟수, 0004 결제 이벤트, 0005 연결, 0006 숙제,
                    0007 보안 검토: 연습 기록 다이제스트·감사 prev_hash UNIQUE·comm_mode 봉인·self 학습자 1개)
```

콘텐츠: `packages/content/items/listening-core.v0.json`(ㅅ/ㅈ/ㅊ, ㅅ/ㅆ/ㅉ, 모음 3묶음, 문항 47개, 음소·밴드 태그). 엔진 벡터: `packages/content/engine-vectors/`.

## 엔드포인트 (`/api/v1` 아래)

| 모듈 | 메서드 | 경로 | operationId |
|---|---|---|---|
| system | GET | `/health` | `system_health` |
| auth | POST | `/auth/signup` | `auth_signup` |
| auth | POST | `/auth/login` | `auth_login` |
| auth | POST | `/auth/restore` | `auth_restore` |
| auth | GET | `/auth/session` | `auth_current` |
| auth | POST | `/auth/logout` | `auth_logout` |
| auth | POST | `/auth/logout-all` | `auth_logout_all` |
| auth | GET | `/auth/sessions` | `auth_sessions` |
| auth | DELETE | `/auth/sessions/{session_id}` | `auth_revoke_session` |
| auth | POST | `/auth/password` (지금 비밀번호 확인 → 바꾸고 다른 기기 모두 로그아웃, 웹은 새 쿠키) | `auth_change_password` |
| auth | POST | `/auth/password-reset/check` · `/auth/password-reset/confirm` (운영자가 보낸 한 번 쓰는 링크) | `auth_password_reset_check` · `auth_password_reset_confirm` |
| learners | GET · POST | `/learners` | `learners_list` · `learners_create` |
| learners | GET · PATCH · DELETE | `/learners/{learner_id}` | `learners_get` · `learners_update` · `learners_delete` |
| hearing | GET · PUT | `/learners/{learner_id}/hearing-profile` | `hearing_get_profile` · `hearing_put_profile` |
| hearing | GET · POST | `/learners/{learner_id}/sound-checks` | `hearing_list_checks` · `hearing_record_check` |
| content | GET | `/content/pack` | `content_get_pack` |
| training | GET · POST | `/learners/{learner_id}/sessions` | `training_sessions_list` · `training_sessions_start` |
| training | GET | `/learners/{learner_id}/sessions/active` | `training_sessions_active` |
| training | GET | `/learners/{learner_id}/sessions/{session_id}` | `training_sessions_get` |
| training | GET | `/learners/{learner_id}/sessions/{session_id}/next` | `training_sessions_next` |
| training | POST | `/learners/{learner_id}/sessions/{session_id}/attempts` | `training_sessions_attempt` |
| training | POST | `/learners/{learner_id}/sessions/{session_id}/finish` | `training_sessions_finish` |
| training | GET | `/learners/{learner_id}/progress` | `training_learner_progress` |
| practice | GET · POST | `/learners/{learner_id}/practice-log` | `practice_log_list` · `practice_log_upload` |
| review | GET | `/learners/{learner_id}/review/due` | `review_due` |
| review | POST | `/learners/{learner_id}/review/answer` | `review_answer` |
| speaking | POST | `/learners/{learner_id}/speaking/check` (`audio/wav`, `?text=` 읽은 문장) | `speaking_check` |
| speaking | POST | `/learners/{learner_id}/speaking/heard` (`audio/wav`, 문장 없음) | `speaking_heard` |
| entitlements | GET | `/me/entitlements` | `entitlements_get` |
| privacy | GET · POST | `/consents` | `privacy_consents_list` · `privacy_consents_record` |
| privacy | POST | `/me/export` | `privacy_export` |
| privacy | DELETE | `/me` | `privacy_delete_account` |

전체 스키마는 `openapi.json`.

## 발화 참고 점수 (speaking)

`POST /learners/{learner_id}/speaking/check?text=<읽은 문장>` 본문은 16 kHz 모노 16-bit WAV. 녹음 검증(§6.6)을 한 뒤, 같은 바이트를 **전역 채점 게이트 슬롯 안에서** 로컬 채점기(`apps/scorer`, 127.0.0.1:8100)에 보낸다. 오디오는 메모리에서만 쓰고 버린다.

- 응답 `scorer`: 문장이 없으면 `null`. 있으면 `{"status":"scored","band":"low|mid|high","therapist":{raw,display,mdc95,calibrated:false,…}}` 또는 `{"status":"abstain","abstain":<이유>}`. 채점기가 꺼졌거나 느리거나(기본 5초) 이상한 답을 주면 `unavailable`, 꽉 찼으면 `busy`. 이 기능 때문에 요청이 실패하는 일은 없다.
- `scorer.heard`(모델까지 간 응답에 들어감, 보류 포함): 모델이 목표 없이 읽은 글 `{text, syllables, dropped, confidence, form:"pronounced"}`. 소리 나는 대로 적힌 글(밥을 → 바블)이며 아직 정확도가 낮다(`docs/03-ml/speaking-heard-2026-12-14.md`).
- `POST /learners/{learner_id}/speaking/heard`(문장 없이 같은 WAV·같은 게이트·같은 호출 한도): `{durationMs, peakDbfs, …, recognition:{status:"heard"|"abstain", heard, abstain, quality}}`. 채점기가 꺼졌거나 옛 판(404)이면 `abstain:"unavailable"`, 오류가 아니다. 정밀 점수 횟수에는 세지 않는다. 글은 학습자 말에서 나온 값이라 응답에만 싣고 로그·저장하지 않는다.
- 학습자 화면은 `band`만 쓴다. 숫자·백분율은 보여 주지 않는다(07 §2). `therapist`는 치료사 보기용이며 소리별 값(`phones`)은 검증 전이라 `validated: false`.
- 문장은 쿼리로 온다. 접근 로그 필터가 요청 대상(쿼리 포함)을 지우므로 로그에 남지 않는다. 로그에는 결과 종류와 지연(ms)만 남는다.
- 설정: `LIPLAB_SCORER_URL`(기본 `http://127.0.0.1:8100`), `LIPLAB_SCORER_TOKEN`(운영 필수), `LIPLAB_SCORER_TOKEN_FILE`(개발: 채점기가 처음 켜질 때 만드는 `apps/scorer/var/scorer.token`을 읽음), `LIPLAB_SCORER_TIMEOUT_S`(기본 5).
- 런타임에 `httpx`(이미 requirements.txt에 있음)를 쓴다. `pyproject.toml`의 경고 필터 주석("the app does not use httpx at runtime")은 이제 사실이 아니다. 내 담당 밖 파일이라 고치지 않았다.
- 이용권 `speaking.precise_scores_per_day`(베이직 5회)는 `usage_counts`에 센다. 채점 전에 원자적 UPDATE로 1회를 예약하고, 점수가 나오지 않으면(abstain·오류) 돌려준다(동시 요청으로 한도를 넘지 못함). 요청 한도는 `speaking.score`(10회, 6초에 1회)·`speaking.score.day`(300회)다.

## 05-architecture와 다른 점 (이유)

- **밴드**: §5.6의 A–D 대신 0–4를 쓴다. 웹(`profile.ts`)과 02 문서가 0–4이고, 시작점 표는 4·3→A, 2→B, 1→C, 0→D로 대응했다.
- **멱등성**: 일반 `Idempotency-Key`·`events:batch` 대신 시도마다 `clientAttemptId`(학습자 단위 유일)로 멱등 처리한다. 지금 쓰기 중 재시도가 위험한 곳이 시도·복습뿐이다.
- **연습 기록**: 웹 세션은 기기에서 문항을 내고 채점한다. 서버 채점 경로는 그대로 두고, 끝난 세션의 원시 시행을 `practice-log`로 백업한다. 멱등 키는 기기의 세션 id이고, 같은 id에 다른 내용이 오면 `conflict`로 알리고 서버 사본을 지킨다. `progress.phonemes`는 받은 시행으로 서버가 다시 계산한다(결정 0006).
  한도: `practice.sync` 사용자 30회 / 6초에 1회, `practice.sync.sessions` 하루 1000세션(요청마다 세션 수만큼 차감), 그 위에 `api.write`.
- **내보내기**: 작업 + ZIP + 24시간 링크 대신 즉시 JSON 응답(사용자당 하루 2회). 서버에 남는 파일이 없어 따로 암호화할 사본도 없다.
- **이용권 저장**: 06 문서의 `entitlement_grants` + `feature_flags` + `entitlement_would_block` 구조를 그대로 쓴다.
- **엔진 벡터 위치**: `packages/engine/spec` 대신 `packages/content/engine-vectors`(작업 지시).
- **FSRS**: 퍼징을 껐다(같은 입력 → 같은 일정, 벡터 재현).
- **잠금**: 세션 시작·시도는 프로세스 안 `asyncio.Lock`으로 직렬화하고 DB 부분 유일 인덱스가 최종 방어선이다. 다중 인스턴스에서는 행 잠금(`FOR UPDATE`)·Redis 한도로 바꾼다(§6.3과 같음).
- **뒤로 미룬 것**: 비밀번호 재설정·메일(→ 가입 시 이메일 열거 방지도 메일 확인이 생길 때 완성, 지금은 가입 IP 한도 5회/12분), 문항 신고, care(보호자·치료사 연결, 숙제, 공유 카드), 녹음 저장.
- **Postgres**: 스키마·마이그레이션은 Postgres 호환으로 썼지만 이 PC에 Postgres가 없어 SQLite로만 시험했다.

## 알려진 문제 (다음에 할 일)

- **프로세스 1개 전제**: 요청 한도, 채점 게이트, argon2 세마포어, 학습자·계정별 잠금이 프로세스 메모리에 있다. 운영은 프로세스가 둘 이상이면 시작을 거부하지만, 인스턴스(기계) 여러 대는 알아채지 못한다. 늘리려면 Redis 한도와 행 잠금이 먼저다.
- **늦게 온 옛 연습 세션**: 다이제스트의 숙달은 시작 순서로 접기 때문에, 이미 접힌 세션보다 앞선 듣기 세션이 오면 그 업로드에서 기록 전체를 다시 접는다(작업 스레드, 업로드 한도 안). 체크포인트를 두면 줄일 수 있다.
- **연습 기록 커서**: UUIDv7 행 id를 받은 순서 커서로 쓴다. 단일 프로세스와 학습자별 잠금 덕분에 순서가 지켜진다. 여러 인스턴스로 늘리면 수신 순번 열이나 DB 시퀀스로 바꿔야 한다.
- **숙달 판정의 거짓 숙달이 높다.** §5.4 규칙(EWMA ≥ 85, 8문항, 화자 2명)을 그대로 옮겼는데, 탐색 시뮬레이션(시드 0, 2,000명, 60문항, 매 문항 판정)에서
  참 정답률 0.70인 학습자의 59%, 0.60의 20%가 숙달로 판정됐다(§5.8 기준 7% 이하). 신뢰 하한(예: 최근 N문항 Wilson 하한 ≥ 0.85)이나 연속 k회 유지 같은
  대안을 사전등록 시뮬레이션으로 비교해 정해야 한다.
- **가중 up-down 수렴**: 시작점이 SNR80 + 2 dB면 11–30번째 시행 평균 정답 확률이 0.81–0.82로 기준(0.80 ± 0.03) 안이다(`test_engine_simulation.py`, 시드 1).
  첫 세션처럼 10 dB 쉬운 곳에서 시작하면 30시행 안에 0.83–0.85라 기준을 넘는다. 첫 세션은 큰 걸음을 더 오래 쓰는 방안을 검토한다.
