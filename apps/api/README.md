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
1. `apps/api/.env`(gitignore)에 개발용 키(`LIPLAB_KEK_V1`, `LIPLAB_BIDX_KEY`, `LIPLAB_IP_HMAC_KEY`)가 없으면 만든다. 값은 출력하지 않는다.
2. `var/dev.db`(SQLite, gitignore)에 Alembic 마이그레이션을 적용한다.
3. uvicorn을 `127.0.0.1:8000`에 띄운다(`--limit-concurrency 200`, 자동 재시작; 끄려면 `--no-reload`).

- 상태: http://127.0.0.1:8000/api/v1/health
- 문서: http://127.0.0.1:8000/api/v1/docs, 스키마: `/api/v1/openapi.json`(운영에서는 둘 다 닫힘)
- CORS 허용: `http://127.0.0.1:5173`, `http://localhost:5173`(Vite)
- 설정은 모두 `LIPLAB_` 환경변수다. 목록은 `.env.example`(자리표시자만)과 `src/liplab_api/config.py`.

## 시험

```powershell
.venv\Scripts\python -m pytest
```

시험은 매번 임시 SQLite 파일과 일회용 키로 새 앱을 띄운다(개발용 `.env`를 읽지 않음). 다루는 범위:

| 파일 | 내용 |
|---|---|
| `test_auth.py` | 가입·로그인·로그아웃, argon2id, 세션 5개 상한, Bearer는 네이티브만, 유휴·절대 만료, 보호자·자녀, 남의 학습자는 404 |
| `test_csrf.py` | Origin·`X-CSRF-Token`·비단순 Content-Type 3중 검사, 로그인 CSRF |
| `test_ratelimit.py` | 토큰 버킷(IP·사용자·경로), 계정 잠금(DB 원자 갱신), 본문 상한, 채점 세마포어, 로그에 비밀번호·이메일 없음 |
| `test_encryption.py` | DB 파일(+WAL) 원시 바이트에 평문 없음, 위·변조 검출, KEK 회전 후 옛 KEK 제거, 학습자 삭제 = DEK 파기 |
| `test_profile.py` | 청력 프로필, 건강정보 별도 동의(철회 시 건강 필드 삭제), 밴드 = `estimateBand`, 소리 체크 |
| `test_training.py` | 계획, 다음 문항, 서버 채점, 힌트 사다리, 소리만 재확인, 복습 카드, 멱등성, 동시 시작 1개, 마치기·진척 |
| `test_speaking.py` | WAV 검증(RIFF·16 kHz 모노·1 MB·15 s·잘림), 415/413, 사용자 한도, 503 |
| `test_entitlements.py` | 베타 전부 열림, '막혔을' 횟수, 베이직 제한, 유료 부여, 베타 종료 유예, 항상 무료 경로에 이용권 의존성 없음 |
| `test_privacy.py` | JSON 내보내기, 재인증 삭제·유예·복구, 정리 작업(키 파기), 감사 로그 해시 사슬 위조 검출 |
| `test_engine_vectors.py` · `test_engine_anchors.py` · `test_engine_simulation.py` | 공유 벡터 재현, 손계산 값, 가상 청취자(확인 시드 1) |
| `test_migrations.py` · `test_openapi.py` · `test_headers.py` · `test_devkeys.py` | 마이그레이션 = 모델, openapi.json 최신, 보안 헤더·CORS·운영 문서 닫힘·운영 키 거부, 개발 키 생성 |

## 스크립트

| 명령 | 하는 일 |
|---|---|
| `.venv\Scripts\python scripts\export_openapi.py` | `openapi.json` 재생성(시험이 최신인지 검사) |
| `.venv\Scripts\python scripts\gen_engine_vectors.py` | `packages/content/engine-vectors/*.json` 재생성(엔진 동작을 일부러 바꿀 때만, `ENGINE_VERSION`도 올림) |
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
                    ratelimit(토큰 버킷), concurrency(채점 세마포어), audit(해시 사슬), edge(헤더·본문 상한·IP 한도), logging(가림)
  modules/
    auth            가입·로그인·복구, 세션 목록·폐기, 계정 잠금
    learners        학습자(본인·자녀), require_learner
    hearing         청력 프로필(암호화·버전), 소리 체크, 밴드
    content         콘텐츠 팩 적재·검증·DB 반영
    training        세션 계획·다음 문항·시도(서버 채점)·마치기·진척
    adaptive        engine/(elo, select, staircase, ladder, mastery, fatigue, bands, review) + 저장(능력·계단·혼동)
    review          FSRS 카드·복습
    speaking        녹음 검증·수준 측정(채점기는 M7)
    entitlements    키·플랜, beta_all_free, require_entitlement, 막혔을 횟수, 베타 종료
    privacy         동의, 내보내기, 삭제·정리
  jobs/             작업 테이블, 실행기(account.purge)
alembic/            마이그레이션(0001 초기 스키마)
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
| review | GET | `/learners/{learner_id}/review/due` | `review_due` |
| review | POST | `/learners/{learner_id}/review/answer` | `review_answer` |
| speaking | POST | `/learners/{learner_id}/speaking/check` (`audio/wav`) | `speaking_check` |
| entitlements | GET | `/me/entitlements` | `entitlements_get` |
| privacy | GET · POST | `/consents` | `privacy_consents_list` · `privacy_consents_record` |
| privacy | POST | `/me/export` | `privacy_export` |
| privacy | DELETE | `/me` | `privacy_delete_account` |

전체 스키마는 `openapi.json`.

## 05-architecture와 다른 점 (이유)

- **밴드**: §5.6의 A–D 대신 0–4를 쓴다. 웹(`profile.ts`)과 02 문서가 0–4이고, 시작점 표는 4·3→A, 2→B, 1→C, 0→D로 대응했다.
- **멱등성**: 일반 `Idempotency-Key`·`events:batch` 대신 시도마다 `clientAttemptId`(학습자 단위 유일)로 멱등 처리한다. 지금 쓰기 중 재시도가 위험한 곳이 시도·복습뿐이다.
- **내보내기**: 작업 + ZIP + 24시간 링크 대신 즉시 JSON 응답(사용자당 하루 2회). 서버에 남는 파일이 없어 따로 암호화할 사본도 없다.
- **이용권 저장**: 06 문서의 `entitlement_grants` + `feature_flags` + `entitlement_would_block` 구조를 그대로 쓴다.
- **엔진 벡터 위치**: `packages/engine/spec` 대신 `packages/content/engine-vectors`(작업 지시).
- **FSRS**: 퍼징을 껐다(같은 입력 → 같은 일정, 벡터 재현).
- **잠금**: 세션 시작·시도는 프로세스 안 `asyncio.Lock`으로 직렬화하고 DB 부분 유일 인덱스가 최종 방어선이다. 다중 인스턴스에서는 행 잠금(`FOR UPDATE`)·Redis 한도로 바꾼다(§6.3과 같음).
- **뒤로 미룬 것**: 비밀번호 재설정·메일(→ 가입 시 이메일 열거 방지도 메일 확인이 생길 때 완성, 지금은 가입 IP 한도 5회/12분), 문항 신고, care(보호자·치료사 연결, 숙제, 공유 카드), 녹음 저장, scorer 연결(M7).
- **Postgres**: 스키마·마이그레이션은 Postgres 호환으로 썼지만 이 PC에 Postgres가 없어 SQLite로만 시험했다.

## 알려진 문제 (다음에 할 일)

- **숙달 판정의 거짓 숙달이 높다.** §5.4 규칙(EWMA ≥ 85, 8문항, 화자 2명)을 그대로 옮겼는데, 탐색 시뮬레이션(시드 0, 2,000명, 60문항, 매 문항 판정)에서
  참 정답률 0.70인 학습자의 59%, 0.60의 20%가 숙달로 판정됐다(§5.8 기준 7% 이하). 신뢰 하한(예: 최근 N문항 Wilson 하한 ≥ 0.85)이나 연속 k회 유지 같은
  대안을 사전등록 시뮬레이션으로 비교해 정해야 한다.
- **가중 up-down 수렴**: 시작점이 SNR80 + 2 dB면 11–30번째 시행 평균 정답 확률이 0.81–0.82로 기준(0.80 ± 0.03) 안이다(`test_engine_simulation.py`, 시드 1).
  첫 세션처럼 10 dB 쉬운 곳에서 시작하면 30시행 안에 0.83–0.85라 기준을 넘는다. 첫 세션은 큰 걸음을 더 오래 쓰는 방안을 검토한다.
