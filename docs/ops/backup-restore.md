# 백업과 복구 연습

도구는 `apps/api/scripts/dbtool.py` 하나예요. SQLite(지금)와 PostgreSQL(운영) 모두 같은 명령으로 해요.
접속 주소는 `--url` 또는 환경변수 `LIPLAB_DATABASE_URL`에서 읽고, 화면에는 호스트와 데이터베이스 이름만 나와요(비밀번호는 안 나와요).

## 백업

```
cd apps/api
.venv/Scripts/python scripts/dbtool.py backup --dest D:/backups/liplab --keep 14
```

- 날짜·시각이 들어간 파일(`liplab-20261214-030000-123456.sqlite3` 또는 `.dump`)과 `.sha256` 확인 파일이 생겨요.
- `--keep N`: 같은 종류 최신 N개만 두고 나머지는 지워요(기본 14).
- SQLite는 사용 중에도 안전한 온라인 복사를 써요(서버를 끌 필요 없음). PostgreSQL은 `pg_dump -Fc`를 써요.
  `pg_dump`가 PATH에 없으면 `--pg-bin <PostgreSQL bin 폴더>`를 주세요.
- 파일을 쓴 뒤 곧바로 검사해요(SQLite `integrity_check`, PostgreSQL `pg_restore --list`). 검사에 실패하면 종료 코드가 0이 아니에요.
- 매일 돌리려면: 윈도우 작업 스케줄러 또는 서버의 cron에 위 명령을 넣고, 종료 코드가 0이 아닐 때 알림을 받게 하세요.
  운영(Fly·관리형 PostgreSQL)에서는 관리형 DB의 자동 백업을 켜 두고, 이 스크립트로 하루 한 번 별도 보관소(다른 계정·다른 지역)에 `.dump`를 하나 더 두는 것을 권해요.
- 백업 파일에는 **암호화된 상태의 개인 정보와 키 보관 표(key_ring)**가 들어 있어요. 암호 해제용 마스터 키(`LIPLAB_KEK_V*`, `LIPLAB_BIDX_KEY`, `LIPLAB_IP_HMAC_KEY`)는 백업에 들어 있지 않아요. 키는 따로, 백업과 다른 곳에 보관하세요. 키가 없으면 백업을 복구해도 내용을 읽을 수 없어요.

## 확인(복구하지 않고 검사만)

```
.venv/Scripts/python scripts/dbtool.py verify D:/backups/liplab/liplab-….sqlite3
```

확인 파일과 해시가 같은지, 데이터베이스가 온전한지 봐요. 파일이 바뀌었으면 종료 코드 3.

## 복구 연습 절차 (분기마다 한 번, 처음엔 지금 한 번)

연습은 **운영 DB가 아닌 새 이름**으로 해요.

SQLite
1. `dbtool.py verify <백업>` → `ok`
2. `dbtool.py restore <백업> --url sqlite+aiosqlite:///D:/tmp/restore-test.db` (이미 있으면 `--force`, 기존 파일은 `.before-restore`로 남아요)
3. `LIPLAB_DATABASE_URL`을 그 파일로 하고 API를 다른 포트(예: 8010)에서 띄워요: `.venv/Scripts/python -m uvicorn liplab_api.main:create_app --factory --host 127.0.0.1 --port 8010`
4. `GET http://127.0.0.1:8010/api/v1/health` 가 `"db":"ok"`, 기존 계정으로 로그인이 되는지 확인
5. 걸린 시간과 막힌 곳을 아래 기록표에 적어요.

PostgreSQL
1. `dbtool.py verify <덤프> --pg-bin <bin>`
2. `dbtool.py restore <덤프> --url postgresql://사용자:비밀번호@127.0.0.1:5432/liplab_restore_test --create --pg-bin <bin>`
3. 같은 방식으로 API를 다른 포트에서 띄워 건강 확인과 로그인 확인
4. 연습이 끝나면 `liplab_restore_test` 데이터베이스를 지워요

## 사고가 났을 때(운영 복구)
1. 서버를 멈추거나 읽기 전용 안내를 띄워요.
2. 가장 최근의 `verify`가 `ok`인 백업을 골라요(어제 것이 깨졌으면 그 전 것).
3. 위 복구 명령으로 **새 데이터베이스**에 먼저 복구하고, 확인한 뒤 `LIPLAB_DATABASE_URL`을 바꿔 서버를 다시 켜요. 망가진 DB는 지우지 말고 조사용으로 남겨요.
4. 백업 이후에 쓴 기록(연습 기록은 기기에도 남아 다음 동기화 때 다시 올라와요)은 그 사이에 쌓인 것만 유실돼요.

## 기록표
| 날짜 | 종류 | 파일 | 걸린 시간 | 결과 | 한 사람 |
|---|---|---|---|---|---|
| 2026-12-14 | SQLite·PostgreSQL 자동 시험(`tests/test_dbtool.py`) | 시험용 | 몇 초 | 통과 | 자동 |
