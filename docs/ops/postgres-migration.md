# SQLite → PostgreSQL 옮기기와 되돌리기

코드는 두 데이터베이스에서 모두 돌아요(같은 전체 시험을 SQLite와 PostgreSQL로 각각 돌려 통과해요).
운영은 PostgreSQL(관리형)을 쓰고, 개발은 SQLite 그대로여도 돼요.

## 준비
- 드라이버: 운영 `pip install asyncpg`(API), `pip install psycopg2-binary`(옮기기 스크립트·시험). Windows에서 Smart App Control이 막으면 설치 뒤 `python -c "import asyncpg, psycopg2"`로 확인하세요(이 PC에서는 통과했어요).
- 접속 주소: `LIPLAB_DATABASE_URL=postgresql+asyncpg://사용자:비밀번호@호스트:5432/liplab` (환경변수로만, 커밋 금지)
- 로컬 시험용 서버: PostgreSQL 포터블 zip을 풀어 `initdb` → `pg_ctl -o "-c listen_addresses=127.0.0.1 -p 55432" start`. 시험은 `LIPLAB_TEST_PG_URL=postgresql+asyncpg://사용자:비밀번호@127.0.0.1:55432/postgres` 를 주면 시험마다 새 데이터베이스를 만들어 돌려요(`LIPLAB_PG_BIN`을 bin 폴더로 주면 pg_dump 시험도 돌아요).

## 옮기기(점검 시간 몇 분)
1. API를 멈춰요(쓰기 중단).
2. 옮기기 전 SQLite를 백업해요: `dbtool.py backup --dest …` (되돌릴 지점).
3. PostgreSQL에 빈 데이터베이스를 만들고 같은 스키마로 올려요:
   `LIPLAB_DATABASE_URL=postgresql+asyncpg://… alembic upgrade head`
4. 미리 보기: `python scripts/migrate_db.py --source sqlite:///var/dev.db --target postgresql://… --dry-run` (표별 행 수, 스키마 버전 일치 확인)
5. 복사: 같은 명령에서 `--dry-run`을 빼요. 모든 표의 행 수를 비교하고, 하나라도 다르면 종료 코드가 0이 아니에요. 개인 정보는 복호화하지 않고 봉인된 상태 그대로 옮겨요(키 보관 표 포함), 그래서 **같은 KEK·BIDX·IP 키**를 그대로 써야 해요.
6. `LIPLAB_DATABASE_URL`을 PostgreSQL로 바꾸고 API를 켜요. `GET /api/v1/health`가 `"db":"ok"`인지, 계정 하나로 로그인이 되는지 봐요.
7. SQLite 파일은 지우지 말고 보관해요(되돌리기용). 스크립트는 SQLite를 **읽기 전용**으로만 열어요.

대상이 비어 있지 않으면 거부해요. 다시 해야 하면 `--replace`(대상 표를 비우고 다시 채움).

## 되돌리기
- **옮긴 직후(PostgreSQL에 새 기록이 거의 없을 때)**: `LIPLAB_DATABASE_URL`을 원래 SQLite로 되돌리고 API를 다시 켜면 끝이에요(SQLite는 건드리지 않았어요).
- **PostgreSQL에서 이미 하루 이상 쓴 뒤**: 반대 방향으로 복사해요. API를 멈추고
  1. 새 SQLite를 `LIPLAB_DATABASE_URL=sqlite+aiosqlite:///… alembic upgrade head` 로 만들고
  2. `python scripts/migrate_db.py --source postgresql://… --target sqlite:///…`
  3. `LIPLAB_DATABASE_URL`을 SQLite로 돌리고 켜요.
- 시험: `tests/test_dbtool.py::test_sqlite_to_postgres_and_back`가 SQLite → PostgreSQL → SQLite 왕복 뒤에도 같은 계정으로 로그인이 되는지 확인해요.

## 운영 주의
- 지금 서버는 프로세스 하나에서만 돌아요(속도 제한·채점 대기열이 프로세스 메모리에 있음). 운영 설정에서 `LIPLAB_WORKERS`·`WEB_CONCURRENCY`가 1을 넘으면 시작을 거부해요. PostgreSQL로 바꿔도 이 제한은 그대로예요.
- `PostgreSQL` 연결은 `pool_pre_ping`이 켜져 있어요. 연결 수는 서버 한 대 기준 기본값으로 충분해요.
- 이 변경에서 고친 PostgreSQL 비호환: `max(uuid)` 함수(PostgreSQL에는 없음) → 정렬해서 첫 값을 읽는 방식으로 바꿨어요.
