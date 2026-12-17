# 집 서버(desk) 운영 안내

데모 기간 동안 서버·DB·채점기를 집의 컴퓨터 한 대(desk)에서 돌려요. 공개 주소는 **https://liplab.app** (Cloudflare Tunnel). 외부에서 desk로 들어오는 포트는 열지 않았어요.
만든 날 2026-12-14. 스크립트는 `deploy/home/`, 설치 위치는 `C:\liplab-server\`.

## 구성

```
인터넷 ─ Cloudflare ─(desk가 먼저 연결한 터널)─ cloudflared ─ 127.0.0.1:8000  API+화면+자료 ─ 127.0.0.1:5432 PostgreSQL 16
                                                                      └──────── 127.0.0.1:8100 채점기(일꾼 1)
테일넷(사장님 기기) ─ 100.64.107.71:8080 ─(netsh portproxy)─ 127.0.0.1:8000
```

| 무엇 | 어떻게 돌아요 | 죽으면 |
|---|---|---|
| PostgreSQL 16(포터블) | 윈도 서비스 `liplab-pg`, 부팅 때 자동, 127.0.0.1만 | 감시 작업이 1분 안에 다시 켬(실측 5초~1분) |
| 채점기 | 작업 `LIPLAB-scorer`(부팅 후 15초), 메모리 3.5GB 넘으면 스스로 재시작 | 실측 13초 만에 다시 켜져 준비 완료 |
| API·화면·자료 | 작업 `LIPLAB-api`(부팅 후 30초). 켤 때마다 `alembic upgrade head` | 실측 15초 |
| 터널 | 작업 `LIPLAB-tunnel`(부팅 후 45초) | 같음 |
| 감시 | 작업 `LIPLAB-watchdog`(1분마다, SYSTEM) | — |
| 백업 | 작업 `LIPLAB-backup`(매일 03:30) | — |

작업은 로그인 없이 부팅만 해도 시작돼요(사용자 `korea`, 일반 권한, 비밀번호 저장 없음). 윈도 재시작 뒤에도 같아요.

폴더: `bin\`(cloudflared) · `pg\`(PostgreSQL) · `pgdata\`(DB 파일) · `app\`(코드·화면·3D 얼굴·음성·채점 모델) · `venv-api\` · `venv-scorer\` · `config\home.env`(비밀 아닌 설정) · `secrets\`(비밀) · `cloudflared.yml` · `backup\daily\` · `logs\` · `scripts\`.

## 매일 쓰는 명령 (main-desk에서)

```bash
ssh desk "powershell -NoProfile -File C:\liplab-server\scripts\status.ps1"          # 한 화면 점검
bash deploy/home/push-home.sh                                                        # 스크립트만 보내기
WITH_DATA=0 bash deploy/home/stage-home.sh && bash deploy/home/push-home.sh --code   # 코드·화면 새로 빌드해 보내기
ssh desk "powershell -NoProfile -Command \"Stop-ScheduledTask LIPLAB-api; Start-ScheduledTask LIPLAB-api\""   # API 다시 켜기(코드 반영)
```

긴 명령은 .ps1 파일로 보내 실행해요(원격 PowerShell 인용 문제). 설치 같은 오래 걸리는 일은 `ssh` 안에서 `Start-Process`로 띄우면 연결이 끊길 때 같이 죽으니 작업 스케줄러 작업으로 돌려요.

## 앱 화면 묶음 업데이트(OTA)

`https://liplab.app/app-update/`가 설치된 앱에 새 화면 묶음을 내줘요(서명된 `latest.json` + zip, 이전 3개 보관). 올리기는 `push-home.sh --code`가 자동으로, 되돌리기는 `rollback-ota.ps1` 한 줄. 서명 개인키는 `secrets\ota-private.pem`(desk 에만). 자세히: `docs/app/ota.md`.

## 설정과 비밀

- 비밀이 아닌 설정은 `config\home.env`(저장소의 `deploy/home/home.env`가 원본). 운영 모드(`LIPLAB_ENV=prod`), 공개 주소는 `set-public-origin.ps1 -HostName liplab.app -RedirectFrom app.liplab.app`가 맞춰요(공개 주소·CORS·같은 출처·접속 IP 머리글 `cf-connecting-ip`).
- 비밀은 `secrets\`에만 있어요: `api.env`(암호화 키 `LIPLAB_KEK_V1`, `LIPLAB_BIDX_KEY`, `LIPLAB_IP_HMAC_KEY`, DB 주소), `scorer.env`(채점기 토큰), `pg-admin.pw`, `pg-app.pw`, 백업 전용 SSH 키 `id_backup`, 터널 자격 파일. 이 폴더는 `korea`·SYSTEM·Administrators만 읽어요. 저장소·로그·보고에 값이 없어요.
- **`secrets\api.env`를 따로 안전하게 보관하세요(사장님 할 일).** 키를 잃으면 DB 백업이 있어도 암호화된 칸(이메일 등)을 못 읽어요. 백업 파일과 다른 곳에 두세요.

## 백업·복구

- 매일 03:30 `pg_dump`(압축 형식) → 검증 → 최근 7개만 보관 → lab-black(`cnsai@100.87.95.61`, `liplab-home-backup\`)으로 복사. 복사는 desk 전용 백업 키(lab-black 쪽에서 `restrict`, desk의 테일넷 IP에서만 허용)로 해요. 실패하면 `logs\backup-FAILED.txt` 또는 `logs\backup-copy-FAILED.txt`가 생기고 `status.ps1`이 경고해요.
- 공지 사진(`notice-img\`, DB 밖)도 같은 작업에서 `backup\daily\notice-img-<시각>.zip`(+ `.sha256`, 최근 7개)으로 묶어 덤프와 함께 lab-black으로 복사해요. 사진이 없으면 묶지 않아요. 사진 묶기가 실패해도 DB 백업은 성공으로 치고 `logs\backup-photos-FAILED.txt`만 남겨요. 복구: `Expand-Archive <zip> C:\liplab-server\notice-img`.
- 복구 연습: `restore-drill.ps1`이 최신 덤프를 **새 DB**(`liplab_restore_test`)에 복구 → 다른 포트(8010)에서 API를 켜 건강 확인·로그인 확인 → 시험 DB 삭제. 2026-12-14 연습: 복구 3초, 전체 8초, 복구본에서 로그인 성공.
- 실제 복구 순서는 `backup-restore.md`와 같고, 새 DB에 먼저 복구한 뒤 `config`/`secrets\api.env`의 DB 주소를 바꿔 API를 켜요.

## 데이터 이전 기록

`liplab-dev` 백업(SQLite, 스키마 0009)을 같은 스키마(0012)로 올린 뒤 `migrate_db.py`로 PostgreSQL에 옮겼어요: 39개 표 401행, 행 수 모두 일치.
**주의: 그 DB의 암호화 키는 Fly의 `liplab-dev` 비밀값이라 desk에는 없어요.** desk는 새 키를 쓰므로 옛 계정(사용자 1명)은 행은 있지만 로그인·개인정보 열람은 안 돼요. 옛 계정이 꼭 필요하면 `liplab-dev`의 같은 키(`fly secrets`로는 읽을 수 없으니 발급 당시 기록)가 있어야 해요. 새 계정은 처음부터 정상이에요.

## 보안 점검표

| 항목 | 상태 |
|---|---|
| 외부에서 desk로 들어오는 포트 | 열지 않음. 공유기 포트포워딩 없음. `tailscale funnel` 안 씀 |
| 공개 경로 | Cloudflare Tunnel 하나(`liplab.app` → 127.0.0.1:8000, 나머지는 404) |
| desk에서 대기 중인 서버 포트 | API 127.0.0.1:8000, 채점기 127.0.0.1:8100, PostgreSQL 127.0.0.1:5432, 테일넷 입구 100.64.107.71:8080(방화벽도 테일넷 대역 100.64.0.0/10만 허용). 집 LAN 주소로는 안 열림 |
| 기기 암호화 | 이미 켜져 있음: C 드라이브 BitLocker 완전 암호화·보호 켜짐(XTS-AES 128), TPM 있음. 복구 키는 사장님 Microsoft 계정에 있는지 한 번 확인하세요 |
| 백신 | Microsoft Defender 실시간 보호 켜짐, 서명 최신 |
| 관리자 계정 | `Administrator`, `korea`. 서버 작업은 `korea`의 일반 권한(Limited)으로만 돌고, 감시 작업만 SYSTEM |
| 원격 접속 | SSH(방화벽 규칙 "OpenSSH Server (Tailscale only)")와 Chrome Remote Desktop은 desk에 원래 있던 것이고 이 작업에서 건드리지 않았어요. SSH 열쇠가 든 기기가 곧 desk 관리자예요 |
| 개발·시험 전용 기능 | 전시 자동 로그인(`/auth/demo`, `/auth/token/demo`) 404, 개발용 키·개발 로그인 공급자 없음(운영 모드가 거부), API 문서·관리 경로 없음(404), 개발용 결제 웹훅 없음 |
| 요청 한도 | 켜짐(로그인 실패 5회 뒤 429를 확인) |
| 로그 | API는 접속 기록(`--no-access-log`)을 끄고 경고만, PostgreSQL은 문장·값을 남기지 않게(`log_statement=none`, `log_min_error_statement=panic`), 채점기는 결과 종류·지연만, 메일은 `console`(밖으로 안 나가고 prod에서는 "버려짐"만 기록). 로그 파일은 프로그램이 다시 켜질 때 5MB를 넘었으면 `.1`로 한 번 돌려요(`logs\`) |
| 메일 | 아직 실제 발송 없음(`LIPLAB_MAIL_BACKEND=console`). 발송을 켜면 가입 확인·계정 삭제 확인 메일이 나가요 |
| 윈도 업데이트 | 활성 시간 08:00~02:00(Home에서 설정할 수 있는 최대 18시간) → 재시작은 02:00~08:00 사이. 새벽 4시를 딱 고를 수는 없어요 |
| 절전 | 절전·최대 절전·빠른 시작 끔 |

## 정전·인터넷이 끊기면

- **정전**: 전원이 돌아오면 BIOS가 자동 켜짐을 허용해야 desk가 스스로 켜져요(BIOS의 "AC 전원 복구 시 켜짐" 설정은 사장님이 확인). 켜지면 로그인 없이 서비스가 순서대로 올라와요(약 1분). 쓰던 중에 끊긴 기록은 PostgreSQL이 복구해요.
- **desk의 인터넷만 끊김**: 터널이 끊겨 `liplab.app`이 안 열려요. 앱 쪽 오프라인 동작(기기에 저장한 연습 기록을 나중에 올리기)은 앱 설계에 있지만 이번 서버 작업에서 끊어 보며 확인하지는 않았어요. 터널은 인터넷이 돌아오면 스스로 다시 연결해요.
- **테일넷 끊김**: 공개 주소에는 영향 없고, 관리 접속만 안 돼요.

## 메모리·성능

서버 전체 목표 6GB 안팎(16GB 중). 실측(2026-12-14, 채점 1회 뒤): 채점기 약 1.07GB(3.5GB 넘으면 재시작), API 약 125MB, PostgreSQL 약 110MB, cloudflared 약 40MB — 합계 1.4GB 안팎, 여유 메모리 약 10GB. `status.ps1`가 현재 값을 보여 줘요. 채점기 일꾼 1개·대기 4. 말하기 채점 한 문장(1.2초 녹음) 0.56초(CPU, desk의 RTX 3060은 안 씀).

## 공개 주소를 바꾸거나 끄기

- 주소 바꾸기: `set-public-origin.ps1 -HostName <새 주소>`와 `cloudflared.yml`의 `hostname`, 앱 빌드(`apps/app/vite.config.mjs`의 `home`)를 같이 바꿔요.
- **공개만 끄기(즉시)**: `Stop-ScheduledTask LIPLAB-tunnel; Disable-ScheduledTask LIPLAB-tunnel`. 테일넷 안에서는 그대로 써요.
- **서버 전체 끄기**: `Disable-ScheduledTask LIPLAB-watchdog,LIPLAB-api,LIPLAB-scorer,LIPLAB-tunnel,LIPLAB-backup` → `Stop-ScheduledTask`(각각) → `Stop-Service liplab-pg`. 감시 작업을 **먼저** 꺼야 다시 켜지지 않아요.
- **되돌리기(완전 삭제)**: 위 작업을 `Unregister-ScheduledTask`, `pg_ctl unregister -N liplab-pg`, `netsh interface portproxy delete v4tov4 listenaddress=100.64.107.71 listenport=8080`, `Remove-NetFirewallRule -DisplayName "LIPLAB tailnet web"`, 그 뒤 `C:\liplab-server\` 폴더를 지우면 돼요(`pgdata`에 DB가 있으니 지우기 전에 백업 확인). 전원·윈도 업데이트 설정은 `powercfg /hibernate on` 등으로 되돌려요.
- Cloudflare 쪽: 터널 `liplab-desk`와 DNS `liplab.app`은 Cloudflare 대시보드에서 지워요.

## 알려진 한계

- 한 대에 모든 게 있어서 desk가 꺼지면 서비스가 멈춰요(데모용). 지속 운영 때는 관리형 DB·서버로 옮기고 이 문서의 백업·복구 절차를 그대로 써요.
- 윈도 재시작·업데이트 때 1~2분 끊겨요.
- 터널 주소는 Cloudflare를 거치므로 접속 IP는 `cf-connecting-ip`로만 믿어요(`LIPLAB_TRUSTED_IP_HEADER`). 테일넷으로 직접 들어오는 요청에는 이 머리글을 직접 붙일 수 있으니, 테일넷은 사장님 기기만 있는 망이라는 가정이에요.
